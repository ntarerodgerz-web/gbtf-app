import { Router } from "express";
import { z } from "zod";
import { optionalAuth, requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { normalizeLanguage } from "../lib/languages.js";
import { translateField, translateObjectStrings } from "../lib/translate.js";
import { prisma } from "../lib/prisma.js";
import { canSeeVisibility, publishedAppConfig } from "../lib/cms.js";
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
    res.json(await publishedAppConfig(req.auth ?? null, String(req.query.lang ?? "en")));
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
    const title = await translateField({
      entityType: "FormDefinition",
      entityId: form.id,
      field: "title",
      text: form.title,
      sourceLang: form.originalLanguage,
      targetLang: lang,
    });
    const description = form.description
      ? await translateField({
          entityType: "FormDefinition",
          entityId: form.id,
          field: "description",
          text: form.description,
          sourceLang: form.originalLanguage,
          targetLang: lang,
        })
      : { text: form.description, original: form.description };
    const fields = Array.isArray(form.fields) ? form.fields : [];
    const localizedFields = await Promise.all(
      fields.map(async (field, index) => {
        const item = field as { key?: string; label?: string; type?: string; required?: boolean; options?: string[] };
        const label = item.label
          ? (
              await translateField({
                entityType: "FormDefinition",
                entityId: form.id,
                field: `field.${item.key || index}.label`,
                text: item.label,
                sourceLang: form.originalLanguage,
                targetLang: lang,
              })
            ).text
          : item.label;
        const options = Array.isArray(item.options)
          ? await Promise.all(
              item.options.map(async (option, optionIndex) =>
                (
                  await translateField({
                    entityType: "FormDefinition",
                    entityId: form.id,
                    field: `field.${item.key || index}.option.${optionIndex}`,
                    text: option,
                    sourceLang: form.originalLanguage,
                    targetLang: lang,
                  })
                ).text,
              ),
            )
          : item.options;
        return { ...item, label, options, originalLabel: item.label };
      }),
    );
    res.json({
      form: {
        ...form,
        title: title.text,
        originalTitle: form.title,
        description: description.text,
        originalDescription: form.description,
        fields: localizedFields,
      },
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
    const translated = language === "en" ? payload : ((await translateObjectStrings(payload, language, "en")) as Record<string, unknown>);
    const submission = await prisma.formSubmission.create({
      data: {
        formId: form.id,
        userId: req.auth?.sub,
        payload: payload as Prisma.InputJsonValue,
        originalLanguage: language,
        translatedJson: translated as Prisma.InputJsonValue,
        translationStatus: "COMPLETE",
        translatedAt: new Date(),
      },
    });
    res.status(201).json({ id: submission.id });
  } catch (error) {
    next(error);
  }
});
