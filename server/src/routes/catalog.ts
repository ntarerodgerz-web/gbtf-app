import { Router } from "express";
import { z } from "zod";
import { optionalAuth, requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { normalizeLanguage } from "../lib/languages.js";
import { localize, translateObjectStrings, withTranslationBudget } from "../lib/translate.js";
import { prisma } from "../lib/prisma.js";
import { canSeeVisibility, localizeFormFields, publishedAppConfig } from "../lib/cms.js";
import { appLinks } from "../lib/appLinks.js";
import { AppError } from "../lib/errors.js";
import { Prisma } from "@prisma/client";

export const catalogRouter = Router();

catalogRouter.get("/roles", requireAuth, async (_req, res, next) => {
  try {
    const roles = await prisma.role.findMany({ orderBy: { name: "asc" } });
    res.json({ roles });
  } catch (error) {
    next(error);
  }
});

catalogRouter.get("/pages", async (_req, res, next) => {
  try {
    const config = await publishedAppConfig();
    res.json({
      pages: config.pages.map((page) => ({ slug: page.slug, title: page.title })),
    });
  } catch (error) {
    next(error);
  }
});

catalogRouter.get("/app", optionalAuth, async (req: AuthedRequest, res, next) => {
  try {
    const [result, links] = await Promise.all([withTranslationBudget(() => publishedAppConfig(req.auth ?? null, String(req.query.lang ?? "en"))), appLinks()]);
    res.json({ ...result.value, links, translationPending: result.pending > 0 });
  } catch (error) {
    next(error);
  }
});

catalogRouter.get("/forms/:slug", optionalAuth, async (req: AuthedRequest, res, next) => {
  try {
    const form = await prisma.formDefinition.findFirst({
      where: { slug: String(req.params.slug), status: "PUBLISHED", visible: true, archivedAt: null },
    });
    if (!form) throw new AppError(404, "NOT_FOUND", "Form not found.");
    if (!form.publicSubmit && !canSeeVisibility(form.visibility, req.auth ?? null)) {
      throw new AppError(req.auth ? 403 : 401, req.auth ? "FORBIDDEN" : "UNAUTHENTICATED", "Sign in is required.");
    }
    const lang = normalizeLanguage(String(req.query.lang ?? "en"));
    const result = await withTranslationBudget(() =>
      Promise.all([
        localize("FormDefinition", form.id, "title", form.title, form.originalLanguage, lang),
        localize("FormDefinition", form.id, "description", form.description, form.originalLanguage, lang),
        localizeFormFields(form, lang),
      ]),
    );
    const [title, description, fields] = result.value;
    res.json({
      form: {
        ...form,
        title: title.text,
        originalTitle: form.title,
        description: form.description ? description.text : form.description,
        originalDescription: form.description,
        fields,
      },
      translationPending: result.pending > 0,
    });
  } catch (error) {
    next(error);
  }
});

catalogRouter.post("/forms/:slug", optionalAuth, async (req: AuthedRequest, res, next) => {
  try {
    const form = await prisma.formDefinition.findFirst({
      where: { slug: String(req.params.slug), status: "PUBLISHED", visible: true, archivedAt: null },
    });
    if (!form) throw new AppError(404, "NOT_FOUND", "Form not found.");
    if (!form.publicSubmit && !req.auth) throw new AppError(401, "UNAUTHENTICATED", "Sign in is required.");
    const payload = z.record(z.string(), z.unknown()).parse(req.body.payload ?? req.body);
    const language = normalizeLanguage(String(req.body.language ?? req.headers["accept-language"] ?? "en"));
    const english = language === "en";
    const submission = await prisma.formSubmission.create({
      data: {
        formId: form.id,
        userId: req.auth?.sub,
        payload: payload as Prisma.InputJsonValue,
        originalLanguage: language,
        ...(english ? { translatedJson: payload as Prisma.InputJsonValue, translationStatus: "COMPLETE", translatedAt: new Date() } : { translationStatus: "PENDING" }),
      },
    });
    // The answers are saved first, so a slow or unavailable translator never loses a submission.
    if (!english) {
      translateObjectStrings(payload, language, "en")
        .then((translated) =>
          prisma.formSubmission.update({ where: { id: submission.id }, data: { translatedJson: translated as Prisma.InputJsonValue, translationStatus: "COMPLETE", translatedAt: new Date() } }),
        )
        .catch(() => prisma.formSubmission.update({ where: { id: submission.id }, data: { translationStatus: "FAILED" } }))
        .catch(() => undefined);
    }
    res.status(201).json({ id: submission.id });
  } catch (error) {
    next(error);
  }
});
