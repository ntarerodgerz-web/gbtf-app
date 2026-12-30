import { Router } from "express";
import { z } from "zod";
import { optionalAuth, requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { notifyUser } from "../lib/notify.js";
import { prisma } from "../lib/prisma.js";
import { canSeeVisibility, publishedAppConfig } from "../lib/cms.js";
import { defaultHomeSections } from "../lib/languages.js";
import { enabledLanguages, ensureLanguages, normalizeLanguage } from "../lib/languages.js";
import { queueEntityTranslations, translateField, translateLongText } from "../lib/translate.js";
import { AppError } from "../lib/errors.js";

export const publicRouter = Router();

function canSee(visibility: string, req: AuthedRequest) {
  return canSeeVisibility(visibility, req.auth ?? null);
}

function postImageIds(post: { featuredImageId: string | null; mediaJson: unknown }) {
  const media = post.mediaJson && typeof post.mediaJson === "object" ? (post.mediaJson as { imageIds?: unknown }) : null;
  const ids = Array.isArray(media?.imageIds) ? media.imageIds.filter((item): item is string => typeof item === "string") : [];
  if (post.featuredImageId && !ids.includes(post.featuredImageId)) ids.unshift(post.featuredImageId);
  return ids;
}

function homeSectionFor(contentType: string) {
  if (contentType === "NEWS") return "news";
  if (contentType === "POST") return "daily";
  if (contentType === "ARTICLE") return "articles";
  if (contentType === "VIDEO") return "videos";
  if (contentType === "MESSAGE") return "messages";
  if (contentType === "LIVESTREAM") return "livestreams";
  return "announcements";
}

async function localize(entityType: string, entityId: string, field: string, text: string | null | undefined, sourceLang: string, targetLang: string) {
  if (!text) return { text: text ?? "", original: text ?? "", status: "ORIGINAL" };
  if (normalizeLanguage(sourceLang) === normalizeLanguage(targetLang)) {
    return { text, original: text, status: "ORIGINAL" };
  }
  return translateField({ entityType, entityId, field, text, sourceLang, targetLang }, false);
}

publicRouter.post("/translate", async (req, res, next) => {
  try {
    const body = z
      .object({
        text: z.string().trim().min(1).max(20000),
        sourceLang: z.string().trim().min(2).max(8).default("en"),
        targetLang: z.string().trim().min(2).max(8),
        documentId: z.string().trim().max(80).optional(),
      })
      .parse(req.body);
    const sourceLang = normalizeLanguage(body.sourceLang);
    const targetLang = normalizeLanguage(body.targetLang);
    if (sourceLang === targetLang) {
      res.json({ text: body.text, original: body.text, status: "ORIGINAL" });
      return;
    }
    if (body.documentId) {
      const cached = await translateField({
        entityType: "OfficialDocument",
        entityId: body.documentId,
        field: "body",
        text: body.text,
        sourceLang,
        targetLang,
      });
      res.json(cached);
      return;
    }
    try {
      const text = await translateLongText(body.text, sourceLang, targetLang);
      res.json({ text, original: body.text, status: "COMPLETE" });
    } catch {
      res.json({ text: body.text, original: body.text, status: "FAILED" });
    }
  } catch (error) {
    next(error);
  }
});

publicRouter.get("/languages", async (_req, res, next) => {
  try {
    const languages = await enabledLanguages();
    const settings = await prisma.systemSetting.findUnique({ where: { key: "app.translation" } });
    res.json({ languages, settings: settings?.value ?? { fallback: "en", adminLanguage: "en" } });
  } catch (error) {
    next(error);
  }
});

publicRouter.get("/home", optionalAuth, async (req: AuthedRequest, res, next) => {
  try {
    await ensureLanguages();
    const lang = normalizeLanguage(String(req.query.lang ?? "en"));
    const [config, home, posts, files, conversations, resources] = await Promise.all([
      publishedAppConfig(req.auth ?? null),
      prisma.systemSetting.findUnique({ where: { key: "app.home" } }),
      prisma.announcement.findMany({
        where: { published: true, archivedAt: null, status: "PUBLISHED" },
        orderBy: [{ pinned: "desc" }, { publishedAt: "desc" }],
        take: 40,
      }),
      prisma.uploadedFile.findMany({
        where: { archivedAt: null, visibility: { in: req.auth ? ["PUBLIC", "REGISTERED"] : ["PUBLIC"] }, mimeType: { not: "application/json" } },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.conversation.findMany({
        where: { status: "PUBLISHED", visibility: req.auth ? { in: ["PUBLIC", "REGISTERED"] } : "PUBLIC" },
        orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
        take: 12,
        include: { posts: { orderBy: { createdAt: "desc" }, take: 3 } },
      }),
      prisma.resource.findMany({ include: { category: true }, orderBy: { updatedAt: "desc" }, take: 20 }),
    ]);
    const visiblePosts = posts.filter((item) => canSee(item.visibility, req));
    const localizedPosts = await Promise.all(
      visiblePosts.map(async (item) => {
        const title = await localize("Announcement", item.id, "title", item.title, item.originalLanguage, lang);
        const body = await localize("Announcement", item.id, "body", item.body, item.originalLanguage, lang);
        const category = item.category
          ? await localize("Announcement", item.id, "category", item.category, item.originalLanguage, lang)
          : { text: item.category };
        return {
          id: item.id,
          contentType: item.contentType,
          homeSection: item.homeSection,
          pinned: item.pinned,
          featuredImageId: item.featuredImageId,
          featuredImages: postImageIds(item),
          mediaJson: item.mediaJson,
          publishedAt: item.publishedAt,
          originalLanguage: item.originalLanguage,
          category: category.text,
          originalCategory: item.category,
          authorName: item.authorName,
          priority: item.priority,
          isDemo: item.isDemo,
          title: title.text,
          body: body.text,
          originalTitle: item.title,
          originalBody: item.body,
          translationStatus: title.status === "FAILED" || body.status === "FAILED" ? "FAILED" : title.status,
        };
      }),
    );
    const homeValue = (home?.value ?? {}) as { sections?: unknown; website?: string; social?: unknown };
    res.json({
      theme: config.theme,
      menus: config.menus,
      pages: config.pages.filter((page) => page.kind !== "NATIVE" || true),
      sections: await Promise.all(
        ((homeValue.sections as { code: string; title: string; visible: boolean; sortOrder: number }[] | undefined) ?? defaultHomeSections).map(
          async (section) => ({
            ...section,
            title: (await localize("HomeSection", section.code, "title", section.title, "en", lang)).text,
            originalTitle: section.title,
          }),
        ),
      ),
      website: homeValue.website ?? "https://gbtfinafrica.com",
      social: homeValue.social ?? [],
      posts: localizedPosts,
      media: await Promise.all(
        files.map(async (file) => ({
          id: file.id,
          title: file.title ? (await localize("UploadedFile", file.id, "title", file.title, "en", lang)).text : file.originalName,
          originalTitle: file.title || file.originalName,
          caption: file.caption ? (await localize("UploadedFile", file.id, "caption", file.caption, "en", lang)).text : file.caption,
          originalCaption: file.caption,
          mimeType: file.mimeType,
          category: file.category,
          visibility: file.visibility,
          publishedAt: file.publishedAt ?? file.createdAt,
          thumbnailId: file.thumbnailKey ? file.id : file.id,
          isDemo: file.isDemo,
        })),
      ),
      conversations: await Promise.all(
        conversations.map(async (item) => ({
          id: item.id,
          title: (await localize("Conversation", item.id, "title", item.title, item.originalLanguage, lang)).text,
          originalTitle: item.title,
          originalLanguage: item.originalLanguage,
          body: item.body ? (await localize("Conversation", item.id, "body", item.body, item.originalLanguage, lang)).text : "",
          posts: item.posts,
        })),
      ),
      links: await Promise.all(
        resources.map(async (item) => ({
          id: item.id,
          title: (await localize("Resource", item.id, "title", item.title, "en", lang)).text,
          originalTitle: item.title,
          url: item.url,
          description: item.description ? (await localize("Resource", item.id, "description", item.description, "en", lang)).text : item.description,
          originalDescription: item.description,
          category: item.category?.name ?? "",
          isDemo: item.isDemo,
        })),
      ),
      forms: config.forms,
    });
  } catch (error) {
    next(error);
  }
});

publicRouter.get("/posts/mine", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const posts = await prisma.announcement.findMany({
      where: { createdById: req.auth!.sub, archivedAt: null },
      orderBy: { updatedAt: "desc" },
      take: 40,
    });
    res.json({
      posts: posts.map((post) => ({
        id: post.id,
        title: post.title,
        body: post.body,
        contentType: post.contentType,
        status: post.status,
        reviewNote: post.reviewNote,
        featuredImages: postImageIds(post),
        createdAt: post.createdAt,
      })),
    });
  } catch (error) {
    next(error);
  }
});

publicRouter.post("/posts", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().trim().min(3).max(180),
        body: z.string().trim().min(10).max(8000),
        contentType: z.enum(["ANNOUNCEMENT", "NEWS", "POST", "ARTICLE", "VIDEO", "MESSAGE", "LIVESTREAM"]),
        category: z.string().trim().max(80).optional(),
        imageIds: z.array(z.string().uuid()).min(1).max(8),
      })
      .parse(req.body);
    const author = await prisma.user.findUnique({ where: { id: req.auth!.sub }, include: { profile: true } });
    const post = await prisma.announcement.create({
      data: {
        title: body.title,
        body: body.body,
        contentType: body.contentType,
        category: body.category,
        authorName: author?.profile ? `${author.profile.firstName} ${author.profile.lastName}` : author?.email,
        featuredImageId: body.imageIds[0],
        mediaJson: { imageIds: body.imageIds },
        homeSection: homeSectionFor(body.contentType),
        createdById: req.auth!.sub,
        status: "PENDING_REVIEW",
        published: false,
        visibility: "PUBLIC",
        originalLanguage: "en",
      },
    });
    await prisma.uploadedFile.updateMany({
      where: { id: { in: body.imageIds }, uploadedById: req.auth!.sub },
      data: { visibility: "REGISTERED", category: "Post images" },
    });
    const reviewers = await prisma.user.findMany({
      where: {
        deletedAt: null,
        status: "ACTIVE",
        OR: [
          { roles: { some: { role: { code: "super_administrator" } } } },
          { permissions: { some: { permission: { code: "posts.approve" } } } },
          { roles: { some: { role: { permissions: { some: { permission: { code: "posts.approve" } } } } } } },
        ],
      },
    });
    await Promise.all(
      reviewers.map((user) =>
        notifyUser({
          userId: user.id,
          category: "posts",
          copyKey: "post.submitted",
          vars: { title: post.title },
          entityType: "Announcement",
          entityId: post.id,
        }),
      ),
    );
    res.status(201).json({ post });
  } catch (error) {
    next(error);
  }
});

publicRouter.get("/posts/:id", optionalAuth, async (req: AuthedRequest, res, next) => {
  try {
    const lang = normalizeLanguage(String(req.query.lang ?? "en"));
    const post = await prisma.announcement.findUnique({ where: { id: String(req.params.id) } });
    if (!post || post.archivedAt || post.status !== "PUBLISHED" || !canSee(post.visibility, req)) {
      throw new AppError(404, "NOT_FOUND", "This published page is not available.");
    }
    const title = await localize("Announcement", post.id, "title", post.title, post.originalLanguage, lang);
    const body = await localize("Announcement", post.id, "body", post.body, post.originalLanguage, lang);
    res.json({
      post: {
        id: post.id,
        title: title.text,
        body: body.text,
        originalTitle: post.title,
        originalBody: post.body,
        contentType: post.contentType,
        category: post.category,
        authorName: post.authorName,
        priority: post.priority,
        publishedAt: post.publishedAt,
        featuredImageId: post.featuredImageId,
        featuredImages: postImageIds(post),
        mediaJson: post.mediaJson,
        homeSection: post.homeSection,
        isDemo: post.isDemo,
      },
    });
  } catch (error) {
    next(error);
  }
});

publicRouter.get("/conversations/:id", optionalAuth, async (req: AuthedRequest, res, next) => {
  try {
    const lang = normalizeLanguage(String(req.query.lang ?? "en"));
    const conversation = await prisma.conversation.findUnique({
      where: { id: String(req.params.id) },
      include: { posts: { orderBy: { createdAt: "asc" } } },
    });
    if (!conversation || !canSee(conversation.visibility, req)) throw new AppError(404, "NOT_FOUND", "Conversation not found.");
    res.json({
      conversation: {
        ...conversation,
        title: (await localize("Conversation", conversation.id, "title", conversation.title, conversation.originalLanguage, lang)).text,
        originalTitle: conversation.title,
        posts: await Promise.all(
          conversation.posts.filter((post) => canSee(post.visibility, req)).map(async (post) => ({
            ...post,
            body: (await localize("ConversationPost", post.id, "body", post.body, post.originalLanguage, lang)).text,
            originalBody: post.body,
          })),
        ),
      },
    });
  } catch (error) {
    next(error);
  }
});

publicRouter.get("/events", optionalAuth, async (req: AuthedRequest, res, next) => {
  try {
    const lang = normalizeLanguage(String(req.query.lang ?? "en"));
    const events = await prisma.event.findMany({
      where: { deletedAt: null, published: true },
      orderBy: [{ startsAt: "asc" }, { createdAt: "desc" }],
      take: 40,
    });
    res.json({
      events: await Promise.all(
        events.map(async (event) => {
          const location = event.locationJson && typeof event.locationJson === "object" ? (event.locationJson as { location?: string; city?: string; country?: string }) : {};
          return {
            id: event.id,
            title: event.title ? (await localize("Event", event.id, "title", event.title, "en", lang)).text : event.eventType || "GBTF event",
            originalTitle: event.title,
            eventType: event.eventType,
            startsAt: event.startsAt,
            endsAt: event.endsAt,
            location: [location.location, location.city, location.country].filter(Boolean).join(", "),
            note: event.note ? (await localize("Event", event.id, "note", event.note, "en", lang)).text : event.note,
            originalNote: event.note,
            imageFileId: event.imageFileId,
          };
        }),
      ),
    });
  } catch (error) {
    next(error);
  }
});

publicRouter.post("/conversations/:id/posts", optionalAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ body: z.string().trim().min(1), authorName: z.string().trim().optional(), language: z.string().optional() }).parse(req.body);
    const conversation = await prisma.conversation.findUnique({ where: { id: String(req.params.id) } });
    if (!conversation || !canSee(conversation.visibility, req)) throw new AppError(404, "NOT_FOUND", "Conversation not found.");
    if (!req.auth && conversation.visibility !== "PUBLIC") throw new AppError(401, "UNAUTHENTICATED", "Sign in is required.");
    const post = await prisma.conversationPost.create({
      data: {
        conversationId: conversation.id,
        userId: req.auth?.sub,
        authorName: body.authorName || req.auth?.email || "Visitor",
        body: body.body,
        originalLanguage: normalizeLanguage(body.language),
      },
    });
    queueEntityTranslations("ConversationPost", post.id, { body: post.body }, post.originalLanguage).catch(() => undefined);
    res.status(201).json({ post });
  } catch (error) {
    next(error);
  }
});
