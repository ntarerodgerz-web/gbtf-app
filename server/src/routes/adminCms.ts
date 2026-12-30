import { Router } from "express";
import { z } from "zod";
import multer from "multer";
import { Prisma } from "@prisma/client";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { requireAdminModule } from "../middleware/admin.js";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { defaultTheme, ensureCmsDefaults, publishDueContent } from "../lib/cms.js";
import { writeAudit } from "../lib/audit.js";
import { queueEntityTranslations } from "../lib/translate.js";
import { saveUploadedFile } from "../lib/files.js";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

export const adminCmsRouter = Router();
adminCmsRouter.use(requireAuth, async (req: AuthedRequest, res, next) => {
  if (!req.auth) {
    next(new AppError(401, "UNAUTHENTICATED", "Sign in is required."));
    return;
  }
  if (req.auth.roles.includes("super_administrator") || req.auth.permissions.includes("platform.manage") || req.auth.permissions.includes("admin.modify")) {
    next();
    return;
  }
  const granted = await prisma.userPermission.findFirst({
    where: { userId: req.auth.sub, permission: { code: "posts.approve" } },
  });
  if ((req.auth.permissions.includes("posts.approve") || granted) && req.path.includes("/posts")) {
    next();
    return;
  }
  next(new AppError(403, "FORBIDDEN", "You do not have permission to open this module."));
});

const blockSchema = z.array(z.record(z.string(), z.unknown()));

adminCmsRouter.get("/overview", async (_req, res, next) => {
  try {
    await ensureCmsDefaults();
    await publishDueContent();
    const [pages, drafts, scheduled, announcements, forms, theme, recentPages, recentPosts] = await Promise.all([
      prisma.appPage.count({ where: { archivedAt: null } }),
      prisma.appPage.count({ where: { status: "DRAFT", archivedAt: null } }),
      prisma.appPage.count({ where: { status: "SCHEDULED", archivedAt: null } }),
      prisma.announcement.count({ where: { archivedAt: null } }),
      prisma.formDefinition.count({ where: { archivedAt: null } }),
      prisma.systemSetting.findUnique({ where: { key: "app.theme" } }),
      prisma.appPage.findMany({ where: { archivedAt: null }, orderBy: { updatedAt: "desc" }, take: 8 }),
      prisma.announcement.findMany({ where: { archivedAt: null }, orderBy: { updatedAt: "desc" }, take: 8 }),
    ]);
    const themeValue = (theme?.value ?? {}) as { draft?: unknown; published?: unknown };
    res.json({
      pages,
      drafts,
      scheduled,
      announcements,
      forms,
      themeDraft: themeValue.draft ?? defaultTheme,
      themePublished: themeValue.published ?? defaultTheme,
      recent: [
        ...recentPages.map((item) => ({ id: item.id, title: item.title, module: "Page", status: item.status, updatedAt: item.updatedAt })),
        ...recentPosts.map((item) => ({ id: item.id, title: item.title, module: "Post", status: item.status, updatedAt: item.updatedAt })),
      ]
        .sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt))
        .slice(0, 10),
    });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.get("/pages", async (_req, res, next) => {
  try {
    await ensureCmsDefaults();
    const pages = await prisma.appPage.findMany({ where: { archivedAt: null }, orderBy: { sortOrder: "asc" } });
    res.json({ pages });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.post("/pages", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        slug: z.string().trim().min(2).regex(/^[a-z0-9-]+$/),
        title: z.string().trim().min(1),
        summary: z.string().trim().optional(),
        kind: z.enum(["CONTENT", "NATIVE", "EXTERNAL", "FORM"]).optional(),
        nativeRoute: z.string().trim().optional(),
      })
      .parse(req.body);
    const page = await prisma.appPage.create({
      data: {
        slug: body.slug,
        title: body.title,
        summary: body.summary,
        kind: body.kind ?? "CONTENT",
        nativeRoute: body.nativeRoute ?? `/content/${body.slug}`,
        draftBlocks: [],
        status: "DRAFT",
      },
    });
    await writeAudit({ userId: req.auth!.sub, action: "cms.page.create", entity: "AppPage", entityId: page.id });
    res.status(201).json({ page });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.put("/pages/:id", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().trim().min(1).optional(),
        summary: z.string().trim().optional(),
        visible: z.boolean().optional(),
        nativeRoute: z.string().trim().optional(),
        draftBlocks: blockSchema.optional(),
        sortOrder: z.number().int().optional(),
      })
      .parse(req.body);
    const page = await prisma.appPage.update({
      where: { id: String(req.params.id) },
      data: {
        title: body.title,
        summary: body.summary,
        visible: body.visible,
        nativeRoute: body.nativeRoute,
        draftBlocks: body.draftBlocks as Prisma.InputJsonValue | undefined,
        sortOrder: body.sortOrder,
      },
    });
    await writeAudit({ userId: req.auth!.sub, action: "cms.page.update", entity: "AppPage", entityId: page.id });
    res.json({ page });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.post("/pages/:id/publish", async (req: AuthedRequest, res, next) => {
  try {
    const page = await prisma.appPage.findUnique({ where: { id: String(req.params.id) } });
    if (!page) throw new AppError(404, "NOT_FOUND", "Page not found.");
    const version = (await prisma.appPageVersion.count({ where: { pageId: page.id } })) + 1;
    await prisma.appPageVersion.create({
      data: {
        pageId: page.id,
        version,
        title: page.title,
        summary: page.summary,
        blocks: (page.publishedBlocks ?? page.draftBlocks) as Prisma.InputJsonValue,
        createdById: req.auth!.sub,
      },
    });
    const published = await prisma.appPage.update({
      where: { id: page.id },
      data: {
        status: "PUBLISHED",
        publishedBlocks: page.draftBlocks as Prisma.InputJsonValue,
        publishedAt: new Date(),
        scheduledAt: null,
      },
    });
    await prisma.publicationEvent.create({
      data: { entityType: "AppPage", entityId: page.id, action: "publish", actorId: req.auth!.sub, snapshot: published.publishedBlocks as Prisma.InputJsonValue },
    });
    queueEntityTranslations(
      "AppPage",
      published.id,
      { title: published.title, summary: published.summary ?? "" },
      published.originalLanguage,
    ).catch(() => undefined);
    await writeAudit({ userId: req.auth!.sub, action: "cms.page.publish", entity: "AppPage", entityId: page.id });
    res.json({ page: published });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.post("/pages/:id/unpublish", async (req: AuthedRequest, res, next) => {
  try {
    const page = await prisma.appPage.update({
      where: { id: String(req.params.id) },
      data: { status: "UNPUBLISHED", visible: false },
    });
    await writeAudit({ userId: req.auth!.sub, action: "cms.page.unpublish", entity: "AppPage", entityId: page.id });
    res.json({ page });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.post("/pages/:id/schedule", async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ scheduledAt: z.string().datetime() }).parse(req.body);
    const page = await prisma.appPage.update({
      where: { id: String(req.params.id) },
      data: { status: "SCHEDULED", scheduledAt: new Date(body.scheduledAt) },
    });
    await writeAudit({ userId: req.auth!.sub, action: "cms.page.schedule", entity: "AppPage", entityId: page.id });
    res.json({ page });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.get("/pages/:id/versions", async (req, res, next) => {
  try {
    const versions = await prisma.appPageVersion.findMany({
      where: { pageId: String(req.params.id) },
      orderBy: { version: "desc" },
    });
    res.json({ versions });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.post("/pages/:id/restore/:versionId", async (req: AuthedRequest, res, next) => {
  try {
    const version = await prisma.appPageVersion.findUnique({ where: { id: String(req.params.versionId) } });
    if (!version || version.pageId !== String(req.params.id)) throw new AppError(404, "NOT_FOUND", "Version not found.");
    const page = await prisma.appPage.update({
      where: { id: version.pageId },
      data: { title: version.title, summary: version.summary, draftBlocks: version.blocks as Prisma.InputJsonValue, status: "DRAFT" },
    });
    await writeAudit({ userId: req.auth!.sub, action: "cms.page.restore", entity: "AppPage", entityId: page.id });
    res.json({ page });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.get("/theme", async (_req, res, next) => {
  try {
    await ensureCmsDefaults();
    const theme = await prisma.systemSetting.findUnique({ where: { key: "app.theme" } });
    res.json(theme?.value ?? { draft: defaultTheme, published: defaultTheme });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.put("/theme", async (req: AuthedRequest, res, next) => {
  try {
    const current = await prisma.systemSetting.findUnique({ where: { key: "app.theme" } });
    const value = (current?.value ?? { draft: defaultTheme, published: defaultTheme }) as Record<string, unknown>;
    const saved = await prisma.systemSetting.upsert({
      where: { key: "app.theme" },
      update: { value: { ...value, draft: req.body } },
      create: { key: "app.theme", value: { draft: req.body, published: defaultTheme } },
    });
    await writeAudit({ userId: req.auth!.sub, action: "cms.theme.update", entity: "SystemSetting", entityId: "app.theme" });
    res.json(saved.value);
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.post("/theme/publish", async (req: AuthedRequest, res, next) => {
  try {
    const current = await prisma.systemSetting.findUnique({ where: { key: "app.theme" } });
    const value = (current?.value ?? { draft: defaultTheme, published: defaultTheme }) as { draft?: unknown; published?: unknown };
    const saved = await prisma.systemSetting.upsert({
      where: { key: "app.theme" },
      update: { value: { draft: value.draft ?? defaultTheme, published: value.draft ?? defaultTheme } },
      create: { key: "app.theme", value: { draft: defaultTheme, published: defaultTheme } },
    });
    await prisma.publicationEvent.create({
      data: { entityType: "Theme", entityId: "app.theme", action: "publish", actorId: req.auth!.sub },
    });
    await writeAudit({ userId: req.auth!.sub, action: "cms.theme.publish", entity: "SystemSetting", entityId: "app.theme" });
    res.json(saved.value);
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.get("/menus", async (_req, res, next) => {
  try {
    await ensureCmsDefaults();
    const menus = await prisma.appMenu.findMany({ include: { items: { orderBy: { sortOrder: "asc" } } } });
    res.json({ menus });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.put("/menus/:code", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        items: z.array(
          z.object({
            id: z.string().optional(),
            parentId: z.string().nullable().optional(),
            label: z.string().trim().min(1),
            icon: z.string().trim().optional(),
            href: z.string().trim().min(1),
            visible: z.boolean().optional(),
          }),
        ),
      })
      .parse(req.body);
    const menu = await prisma.appMenu.findUnique({ where: { code: String(req.params.code) } });
    if (!menu) throw new AppError(404, "NOT_FOUND", "Menu not found.");
    await prisma.appMenuItem.deleteMany({ where: { menuId: menu.id } });
    await prisma.appMenuItem.createMany({
      data: body.items.map((item, index) => ({
        menuId: menu.id,
        parentId: item.parentId ?? null,
        label: item.label,
        icon: item.icon,
        href: item.href,
        sortOrder: index,
        visible: item.visible ?? true,
      })),
    });
    await writeAudit({ userId: req.auth!.sub, action: "cms.menu.update", entity: "AppMenu", entityId: menu.id });
    const saved = await prisma.appMenu.findUnique({ where: { id: menu.id }, include: { items: { orderBy: { sortOrder: "asc" } } } });
    res.json({ menu: saved });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.get("/forms", async (_req, res, next) => {
  try {
    const [forms, contracts, faith] = await Promise.all([
      prisma.formDefinition.findMany({ where: { archivedAt: null }, orderBy: { updatedAt: "desc" } }),
      prisma.contractTemplate.findMany({ include: { versions: { orderBy: { createdAt: "desc" }, take: 1 } }, orderBy: { title: "asc" } }),
      prisma.statementOfFaithVersion.findMany({ orderBy: { createdAt: "desc" }, take: 1 }),
    ]);
    res.json({
      forms,
      contracts: contracts.map((item) => ({ id: item.id, kind: item.kind, title: item.title, body: item.versions[0]?.body ?? "" })),
      faith: faith[0] ?? null,
    });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.post("/forms", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        slug: z.string().trim().min(2).regex(/^[a-z0-9-]+$/),
        title: z.string().trim().min(1),
        description: z.string().trim().optional(),
        fields: z.array(z.record(z.string(), z.unknown())).default([]),
      })
      .parse(req.body);
    const form = await prisma.formDefinition.create({
      data: { slug: body.slug, title: body.title, description: body.description, fields: body.fields as Prisma.InputJsonValue },
    });
    await writeAudit({ userId: req.auth!.sub, action: "cms.form.create", entity: "FormDefinition", entityId: form.id });
    res.status(201).json({ form });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.put("/forms/:id", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().trim().min(1).optional(),
        description: z.string().trim().optional(),
        fields: z.array(z.record(z.string(), z.unknown())).optional(),
        visible: z.boolean().optional(),
        status: z.enum(["DRAFT", "PUBLISHED", "UNPUBLISHED"]).optional(),
        visibility: z.enum(["PUBLIC", "REGISTERED", "ADMIN", "RESTRICTED"]).optional(),
        publicSubmit: z.boolean().optional(),
      })
      .parse(req.body);
    const form = await prisma.formDefinition.update({
      where: { id: String(req.params.id) },
      data: {
        title: body.title,
        description: body.description,
        fields: body.fields as Prisma.InputJsonValue | undefined,
        visible: body.visible,
        status: body.status,
        visibility: body.visibility,
        publicSubmit: body.publicSubmit,
        publishedAt: body.status === "PUBLISHED" ? new Date() : undefined,
      },
    });
    if (form.status === "PUBLISHED") {
      queueEntityTranslations("FormDefinition", form.id, { title: form.title, description: form.description ?? "" }, form.originalLanguage).catch(
        () => undefined,
      );
    }
    await writeAudit({ userId: req.auth!.sub, action: "cms.form.update", entity: "FormDefinition", entityId: form.id });
    res.json({ form });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.get("/posts", async (_req, res, next) => {
  try {
    const posts = await prisma.announcement.findMany({ where: { archivedAt: null }, orderBy: { updatedAt: "desc" } });
    res.json({ posts });
  } catch (error) {
    next(error);
  }
});

async function publishPostImages(post: { featuredImageId: string | null; mediaJson: unknown }) {
  const media = post.mediaJson && typeof post.mediaJson === "object" ? (post.mediaJson as { imageIds?: unknown }) : null;
  const ids = Array.isArray(media?.imageIds) ? media.imageIds.filter((item): item is string => typeof item === "string") : [];
  if (post.featuredImageId) ids.push(post.featuredImageId);
  if (!ids.length) return;
  await prisma.uploadedFile.updateMany({
    where: { id: { in: [...new Set(ids)] } },
    data: { visibility: "PUBLIC", publishedAt: new Date() },
  });
}

adminCmsRouter.post("/posts/:id/approve", async (req: AuthedRequest, res, next) => {
  try {
    const post = await prisma.announcement.update({
      where: { id: String(req.params.id) },
      data: { status: "PUBLISHED", published: true, publishedAt: new Date(), reviewNote: null },
    });
    await publishPostImages(post);
    queueEntityTranslations("Announcement", post.id, { title: post.title, body: post.body }, post.originalLanguage).catch(() => undefined);
    if (post.createdById) {
      const { notifyUser } = await import("../lib/notify.js");
      await notifyUser({
        userId: post.createdById,
        category: "posts",
        copyKey: "post.approved",
        vars: { title: post.title },
        entityType: "Announcement",
        entityId: post.id,
      });
    }
    await writeAudit({ userId: req.auth!.sub, action: "cms.post.approve", entity: "Announcement", entityId: post.id });
    res.json({ post });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.post("/posts/:id/reject", async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ reviewNote: z.string().trim().max(500).optional() }).parse(req.body ?? {});
    const post = await prisma.announcement.update({
      where: { id: String(req.params.id) },
      data: { status: "REJECTED", published: false, reviewNote: body.reviewNote || "This submission was not approved." },
    });
    if (post.createdById) {
      const { notifyUser } = await import("../lib/notify.js");
      await notifyUser({
        userId: post.createdById,
        category: "posts",
        copyKey: "post.rejected",
        vars: { title: post.title },
        entityType: "Announcement",
        entityId: post.id,
      });
    }
    await writeAudit({ userId: req.auth!.sub, action: "cms.post.reject", entity: "Announcement", entityId: post.id });
    res.json({ post });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.post("/posts", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().trim().min(1),
        body: z.string().trim().min(1),
        contentType: z.enum(["ANNOUNCEMENT", "NEWS", "POST", "ARTICLE", "VIDEO", "MESSAGE", "LIVESTREAM"]).optional(),
        featuredImageId: z.string().optional(),
        mediaJson: z.unknown().optional(),
        homeSection: z.string().optional(),
        category: z.string().trim().optional(),
        authorName: z.string().trim().optional(),
        priority: z.enum(["HIGH", "NORMAL"]).optional(),
        isDemo: z.boolean().optional(),
      })
      .parse(req.body);
    const post = await prisma.announcement.create({
      data: {
        title: body.title,
        body: body.body,
        contentType: body.contentType ?? "ANNOUNCEMENT",
        featuredImageId: body.featuredImageId,
        mediaJson: body.mediaJson as Prisma.InputJsonValue | undefined,
        category: body.category,
        authorName: body.authorName,
        priority: body.priority ?? "NORMAL",
        isDemo: body.isDemo ?? false,
        createdById: req.auth!.sub,
        status: "DRAFT",
        visibility: "PUBLIC",
        originalLanguage: "en",
        homeSection:
          body.homeSection ||
          (body.contentType === "NEWS"
            ? "news"
            : body.contentType === "POST"
              ? "daily"
              : body.contentType === "ARTICLE"
                ? "articles"
                : body.contentType === "VIDEO"
                  ? "videos"
                  : body.contentType === "MESSAGE"
                    ? "messages"
                    : body.contentType === "LIVESTREAM"
                      ? "livestreams"
                      : "announcements"),
      },
    });
    await writeAudit({ userId: req.auth!.sub, action: "cms.post.create", entity: "Announcement", entityId: post.id });
    res.status(201).json({ post });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.put("/posts/:id", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().trim().min(1).optional(),
        body: z.string().trim().min(1).optional(),
        contentType: z.string().optional(),
        featuredImageId: z.string().nullable().optional(),
        mediaJson: z.unknown().optional(),
        status: z.enum(["DRAFT", "PENDING_REVIEW", "PUBLISHED", "UNPUBLISHED", "SCHEDULED", "ARCHIVED", "REJECTED"]).optional(),
        scheduledAt: z.string().datetime().nullable().optional(),
        visibility: z.enum(["PUBLIC", "REGISTERED", "ADMIN", "RESTRICTED"]).optional(),
        pinned: z.boolean().optional(),
        homeSection: z.string().optional(),
        category: z.string().trim().nullable().optional(),
        authorName: z.string().trim().nullable().optional(),
        priority: z.enum(["HIGH", "NORMAL"]).optional(),
        isDemo: z.boolean().optional(),
      })
      .parse(req.body);
    const post = await prisma.announcement.update({
      where: { id: String(req.params.id) },
      data: {
        title: body.title,
        body: body.body,
        contentType: body.contentType,
        featuredImageId: body.featuredImageId ?? undefined,
        mediaJson: body.mediaJson as Prisma.InputJsonValue | undefined,
        status: body.status,
        published: body.status === "PUBLISHED" ? true : body.status ? false : undefined,
        publishedAt: body.status === "PUBLISHED" ? new Date() : undefined,
        scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : body.scheduledAt === null ? null : undefined,
        archivedAt: body.status === "ARCHIVED" ? new Date() : undefined,
        visibility: body.visibility,
        pinned: body.pinned,
        homeSection: body.homeSection,
        category: body.category,
        authorName: body.authorName,
        priority: body.priority,
        isDemo: body.isDemo,
      },
    });
    if (post.status === "PUBLISHED") {
      await publishPostImages(post);
      queueEntityTranslations("Announcement", post.id, { title: post.title, body: post.body }, post.originalLanguage).catch(() => undefined);
    }
    await writeAudit({ userId: req.auth!.sub, action: "cms.post.update", entity: "Announcement", entityId: post.id });
    res.json({ post });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.get("/media", async (_req, res, next) => {
  try {
    const files = await prisma.uploadedFile.findMany({
      where: { archivedAt: null, mimeType: { not: "application/json" } },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    const links = await prisma.resource.findMany({ include: { category: true }, orderBy: { updatedAt: "desc" } });
    const categories = await prisma.resourceCategory.findMany({ orderBy: { name: "asc" } });
    res.json({ files, links, categories });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.post("/media", upload.single("file"), async (req: AuthedRequest, res, next) => {
  try {
    if (!req.file) throw new AppError(400, "VALIDATION_ERROR", "Choose a file to upload.");
    const saved = await saveUploadedFile(req.file);
    const file = await prisma.uploadedFile.update({
      where: { id: saved.id },
      data: {
        title: String(req.body?.title || req.file.originalname),
        caption: req.body?.caption ? String(req.body.caption) : undefined,
        category: String(req.body?.category || "Media"),
        uploadedById: req.auth!.sub,
        visibility: String(req.body?.visibility || "PUBLIC"),
        publishedAt: new Date(),
        isDemo: String(req.body?.isDemo || "") === "true",
      },
    });
    await writeAudit({ userId: req.auth!.sub, action: "cms.media.upload", entity: "UploadedFile", entityId: file.id });
    res.status(201).json({ file });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.post("/media/links", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().trim().min(1),
        url: z.string().trim().url().optional().or(z.literal("")),
        description: z.string().trim().optional(),
        category: z.string().trim().optional(),
        isDemo: z.boolean().optional(),
      })
      .parse(req.body);
    const category = body.category
      ? await prisma.resourceCategory.upsert({ where: { name: body.category }, update: {}, create: { name: body.category } })
      : null;
    const link = await prisma.resource.create({
      data: { title: body.title, url: body.url || null, description: body.description, categoryId: category?.id, isDemo: body.isDemo ?? false },
    });
    await writeAudit({ userId: req.auth!.sub, action: "cms.media.link", entity: "Resource", entityId: link.id });
    res.status(201).json({ link });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.post("/categories", async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ name: z.string().trim().min(1) }).parse(req.body);
    const category = await prisma.resourceCategory.upsert({ where: { name: body.name }, update: {}, create: { name: body.name } });
    res.status(201).json({ category });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.put("/media/:id", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().trim().min(1).optional(),
        caption: z.string().trim().nullable().optional(),
        category: z.string().trim().nullable().optional(),
        visibility: z.enum(["PUBLIC", "REGISTERED", "ADMIN", "RESTRICTED"]).optional(),
        isDemo: z.boolean().optional(),
      })
      .parse(req.body);
    const file = await prisma.uploadedFile.update({
      where: { id: String(req.params.id) },
      data: body,
    });
    await writeAudit({ userId: req.auth!.sub, action: "cms.media.update", entity: "UploadedFile", entityId: file.id });
    res.json({ file });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.put("/media/links/:id", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().trim().min(1).optional(),
        url: z.string().trim().url().nullable().optional().or(z.literal("")),
        description: z.string().trim().nullable().optional(),
        isDemo: z.boolean().optional(),
      })
      .parse(req.body);
    const link = await prisma.resource.update({
      where: { id: String(req.params.id) },
      data: {
        title: body.title,
        url: body.url === "" ? null : body.url,
        description: body.description,
        isDemo: body.isDemo,
      },
    });
    await writeAudit({ userId: req.auth!.sub, action: "cms.media.link.update", entity: "Resource", entityId: link.id });
    res.json({ link });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.post("/demo/clear", async (req: AuthedRequest, res, next) => {
  try {
    const now = new Date();
    const [posts, files] = await Promise.all([
      prisma.announcement.updateMany({ where: { isDemo: true, archivedAt: null }, data: { status: "ARCHIVED", published: false, archivedAt: now } }),
      prisma.uploadedFile.updateMany({ where: { isDemo: true, archivedAt: null }, data: { archivedAt: now } }),
    ]);
    const links = await prisma.resource.deleteMany({ where: { isDemo: true } });
    await writeAudit({ userId: req.auth!.sub, action: "cms.demo.clear", entity: "Announcement", details: { posts: posts.count, files: files.count, links: links.count } });
    res.json({ posts: posts.count, files: files.count, links: links.count });
  } catch (error) {
    next(error);
  }
});

adminCmsRouter.get("/publishing", async (_req, res, next) => {
  try {
    await publishDueContent();
    const [pages, posts, forms, events] = await Promise.all([
      prisma.appPage.findMany({ where: { archivedAt: null }, orderBy: { updatedAt: "desc" } }),
      prisma.announcement.findMany({ where: { archivedAt: null }, orderBy: { updatedAt: "desc" } }),
      prisma.formDefinition.findMany({ where: { archivedAt: null }, orderBy: { updatedAt: "desc" } }),
      prisma.publicationEvent.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
    ]);
    res.json({ pages, posts, forms, events });
  } catch (error) {
    next(error);
  }
});
