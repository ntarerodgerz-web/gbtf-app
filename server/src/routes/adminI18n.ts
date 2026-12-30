import { Router } from "express";
import { z } from "zod";
import type { AuthedRequest } from "../middleware/auth.js";
import { requireAuth } from "../middleware/auth.js";
import { requireAdminModule } from "../middleware/admin.js";
import { appLinks, cleanPlayStoreUrl } from "../lib/appLinks.js";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { defaultHomeSections, ensureLanguages } from "../lib/languages.js";
import { detectLanguageSoon, forgetTranslationSettings, queueEntityTranslations, rememberTranslation, retryTranslation, translationStats, unreviewedTypes } from "../lib/translate.js";
import { scheduleTranslationSweep, sweepState } from "../lib/translationSweep.js";
import { slideshowSettings } from "../lib/cms.js";
import { writeAudit } from "../lib/audit.js";

export const adminI18nRouter = Router();
adminI18nRouter.use(requireAuth, requireAdminModule("modify"));
adminI18nRouter.use((req, res, next) => {
  if (req.method !== "GET" && !req.path.startsWith("/translations")) res.on("finish", () => res.statusCode < 400 && scheduleTranslationSweep());
  next();
});

adminI18nRouter.post("/translations/prepare", (_req, res) => {
  scheduleTranslationSweep(0);
  res.status(202).json({ sweep: { ...sweepState(), running: true } });
});

adminI18nRouter.get("/languages", async (_req, res, next) => {
  try {
    await ensureLanguages();
    const languages = await prisma.appLanguage.findMany({ orderBy: { sortOrder: "asc" } });
    const settings = await prisma.systemSetting.findUnique({ where: { key: "app.translation" } });
    res.json({ languages, settings: settings?.value ?? {} });
  } catch (error) {
    next(error);
  }
});

adminI18nRouter.post("/languages", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        code: z.string().trim().min(2).max(8),
        name: z.string().trim().min(1),
        nativeName: z.string().trim().min(1),
        rtl: z.boolean().optional(),
        enabled: z.boolean().optional(),
      })
      .parse(req.body);
    const language = await prisma.appLanguage.upsert({
      where: { code: body.code.toLowerCase() },
      update: { name: body.name, nativeName: body.nativeName, rtl: body.rtl ?? false, enabled: body.enabled ?? true },
      create: {
        code: body.code.toLowerCase(),
        name: body.name,
        nativeName: body.nativeName,
        rtl: body.rtl ?? false,
        enabled: body.enabled ?? true,
        sortOrder: 50,
      },
    });
    await writeAudit({ userId: req.auth!.sub, action: "cms.language.save", entity: "AppLanguage", entityId: language.id });
    res.json({ language });
  } catch (error) {
    next(error);
  }
});

adminI18nRouter.put("/languages/:code", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        enabled: z.boolean().optional(),
        isDefault: z.boolean().optional(),
        name: z.string().optional(),
        nativeName: z.string().optional(),
        rtl: z.boolean().optional(),
      })
      .parse(req.body);
    if (body.isDefault) {
      await prisma.appLanguage.updateMany({ data: { isDefault: false } });
    }
    const language = await prisma.appLanguage.update({
      where: { code: String(req.params.code) },
      data: body,
    });
    res.json({ language });
  } catch (error) {
    next(error);
  }
});

adminI18nRouter.put("/settings", async (req: AuthedRequest, res, next) => {
  try {
    const saved = await prisma.systemSetting.upsert({
      where: { key: "app.translation" },
      update: { value: req.body },
      create: { key: "app.translation", value: req.body },
    });
    forgetTranslationSettings();
    res.json(saved.value);
  } catch (error) {
    next(error);
  }
});

adminI18nRouter.get("/home", async (_req, res, next) => {
  try {
    await ensureLanguages();
    const home = await prisma.systemSetting.findUnique({ where: { key: "app.home" } });
    const value = (home?.value ?? { sections: defaultHomeSections, website: "https://gbtfinafrica.com", social: [] }) as object;
    res.json({ ...value, slideshow: slideshowSettings(value), links: await appLinks() });
  } catch (error) {
    next(error);
  }
});

adminI18nRouter.put("/home", async (req: AuthedRequest, res, next) => {
  try {
    const current = ((await prisma.systemSetting.findUnique({ where: { key: "app.home" } }))?.value ?? {}) as Record<string, unknown>;
    const changes = z.record(z.string(), z.unknown()).parse(req.body);
    if ("playStoreUrl" in changes) {
      const link = cleanPlayStoreUrl(changes.playStoreUrl);
      if (changes.playStoreUrl && !link) throw new AppError(400, "VALIDATION_ERROR", "Enter a Google Play link that starts with https://play.google.com/");
      changes.playStoreUrl = link;
    }
    const merged = { ...current, ...changes };
    const value = JSON.parse(JSON.stringify({ ...merged, slideshow: slideshowSettings(merged) }));
    const saved = await prisma.systemSetting.upsert({
      where: { key: "app.home" },
      update: { value },
      create: { key: "app.home", value },
    });
    await writeAudit({ userId: req.auth!.sub, action: "cms.home.update", entity: "SystemSetting", entityId: "app.home" });
    res.json(saved.value);
  } catch (error) {
    next(error);
  }
});

adminI18nRouter.get("/translations", async (req, res, next) => {
  try {
    const kind = String(req.query.kind ?? "");
    const search = String(req.query.search ?? "").trim();
    const language = String(req.query.language ?? "").trim();
    const hidden = [...unreviewedTypes];
    const records = await prisma.translationRecord.findMany({
      where: {
        entityType: kind === "ui" ? "UiString" : { notIn: hidden },
        ...(kind === "failed" ? { status: "FAILED" } : {}),
        ...(language ? { targetLang: language } : {}),
        ...(search ? { OR: [{ sourceText: { contains: search, mode: "insensitive" } }, { translatedText: { contains: search, mode: "insensitive" } }] } : {}),
      },
      orderBy: [{ reviewed: "asc" }, { updatedAt: "desc" }],
      take: 100,
    });
    res.json({ records, stats: await translationStats(), sweep: sweepState() });
  } catch (error) {
    next(error);
  }
});

adminI18nRouter.put("/translations/:id", async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ translatedText: z.string(), reviewed: z.boolean().optional() }).parse(req.body);
    const record = await prisma.translationRecord.update({
      where: { id: String(req.params.id) },
      data: { translatedText: body.translatedText, reviewed: body.reviewed ?? true, status: "COMPLETE" },
    });
    rememberTranslation(record);
    res.json({ record });
  } catch (error) {
    next(error);
  }
});

adminI18nRouter.post("/translations/:id/retry", async (req, res, next) => {
  try {
    const result = await retryTranslation(String(req.params.id));
    if (!result) throw new AppError(404, "NOT_FOUND", "Translation not found.");
    if (result.status === "FAILED") throw new AppError(502, "TRANSLATION_FAILED", "The translation service is unavailable. Try again shortly.");
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

adminI18nRouter.get("/conversations", async (_req, res, next) => {
  try {
    const conversations = await prisma.conversation.findMany({ orderBy: { updatedAt: "desc" }, include: { posts: true } });
    res.json({ conversations });
  } catch (error) {
    next(error);
  }
});

adminI18nRouter.post("/conversations", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().trim().min(1),
        body: z.string().trim().optional(),
        visibility: z.enum(["PUBLIC", "REGISTERED", "ADMIN", "RESTRICTED"]).optional(),
      })
      .parse(req.body);
    const conversation = await prisma.conversation.create({
      data: {
        title: body.title,
        body: body.body,
        visibility: body.visibility ?? "PUBLIC",
        createdById: req.auth!.sub,
        originalLanguage: await detectLanguageSoon(body.title + "\n" + (body.body ?? ""), "en"),
      },
    });
    queueEntityTranslations("Conversation", conversation.id, { title: conversation.title, body: conversation.body ?? "" }, conversation.originalLanguage).catch(() => undefined);
    res.status(201).json({ conversation });
  } catch (error) {
    next(error);
  }
});

adminI18nRouter.put("/visibility", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        entityType: z.enum(["Announcement", "AppPage", "UploadedFile", "FormDefinition", "Conversation"]),
        id: z.string(),
        visibility: z.enum(["PUBLIC", "REGISTERED", "ADMIN", "RESTRICTED"]),
      })
      .parse(req.body);
    if (body.entityType === "Announcement") await prisma.announcement.update({ where: { id: body.id }, data: { visibility: body.visibility } });
    if (body.entityType === "AppPage") await prisma.appPage.update({ where: { id: body.id }, data: { visibility: body.visibility } });
    if (body.entityType === "UploadedFile") await prisma.uploadedFile.update({ where: { id: body.id }, data: { visibility: body.visibility } });
    if (body.entityType === "FormDefinition") await prisma.formDefinition.update({ where: { id: body.id }, data: { visibility: body.visibility } });
    if (body.entityType === "Conversation") await prisma.conversation.update({ where: { id: body.id }, data: { visibility: body.visibility } });
    await writeAudit({ userId: req.auth!.sub, action: "cms.visibility.update", entity: body.entityType, entityId: body.id });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});
