import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { emailConfigured } from "../lib/mail.js";
import { ANNOUNCEMENT_CATEGORY } from "../lib/announcements.js";
import { normalizeLanguage } from "../lib/languages.js";
import { localizeStoredNotification } from "../lib/notifyCopy.js";
import { translateShared, withTranslationBudget } from "../lib/translate.js";

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get("/", async (req: AuthedRequest, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.auth!.sub } });
    const language = normalizeLanguage(String(req.query.lang ?? user?.preferredLanguage ?? "en"));
    const notifications = await prisma.notification.findMany({
      where: { userId: req.auth!.sub },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    const result = await withTranslationBudget(() =>
      Promise.all(notifications.map(async (item) => {
        const written = item.category === ANNOUNCEMENT_CATEGORY;
        let localized = written
          ? item.language === language && item.displayTitle && item.displayBody
            ? { title: item.displayTitle, body: item.displayBody }
            : { title: item.title, body: item.body }
          :
          language !== "en" && item.displayTitle && item.displayBody && item.language === language && item.displayBody !== item.body
            ? { title: item.displayTitle, body: item.displayBody }
            : localizeStoredNotification(language, item.title, item.body);
        if (!written && language !== "en" && (localized.title === item.title || localized.body === item.body)) {
          const [title, body] = await Promise.all([
            localized.title === item.title ? translateShared("Notification", item.title, "en", language) : { text: localized.title },
            localized.body === item.body ? translateShared("Notification", item.body, "en", language) : { text: localized.body },
          ]);
          localized = { title: title.text, body: body.text };
        }
        return {
          id: item.id,
          category: item.category,
          title: localized.title,
          body: localized.body,
          originalTitle: item.title,
          originalBody: item.body,
          emailStatus: item.emailStatus,
          pushStatus: item.pushStatus,
          readAt: item.readAt,
          createdAt: item.createdAt,
          entityType: item.entityType,
          entityId: item.entityId,
        };
      })),
    );
    res.json({ notifications: result.value, translationPending: result.pending > 0 });
  } catch (error) {
    next(error);
  }
});

notificationsRouter.get("/preferences", async (req: AuthedRequest, res, next) => {
  try {
    const [prefs, devices] = await Promise.all([
      prisma.notificationPreference.findMany({ where: { userId: req.auth!.sub } }),
      prisma.device.findMany({ where: { userId: req.auth!.sub } }),
    ]);
    const enabled = (category: string) => prefs.find((item) => item.category === category)?.enabled !== false;
    res.json({
      email: enabled("email"),
      push: enabled("push"),
      reports: enabled("reports"),
      travel: enabled("travel"),
      contracts: enabled("contracts"),
      faith: enabled("faith"),
      announcements: enabled(ANNOUNCEMENT_CATEGORY),
      emailConfigured: emailConfigured(),
      pushRegistered: devices.some((device) => Boolean(device.pushToken)),
    });
  } catch (error) {
    next(error);
  }
});

notificationsRouter.put("/preferences", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        email: z.boolean().optional(),
        push: z.boolean().optional(),
        reports: z.boolean().optional(),
        travel: z.boolean().optional(),
        contracts: z.boolean().optional(),
        faith: z.boolean().optional(),
        announcements: z.boolean().optional(),
      })
      .parse(req.body);
    const entries = Object.entries(body).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean");
    for (const [category, enabled] of entries) {
      await prisma.notificationPreference.upsert({
        where: { userId_category: { userId: req.auth!.sub, category } },
        update: { enabled },
        create: { userId: req.auth!.sub, category, enabled },
      });
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

notificationsRouter.post("/:id/read", async (req: AuthedRequest, res, next) => {
  try {
    const notification = await prisma.notification.findFirst({
      where: { id: String(req.params.id), userId: req.auth!.sub },
    });
    if (!notification) throw new AppError(404, "NOT_FOUND", "Notification not found.");
    const updated = await prisma.notification.update({
      where: { id: notification.id },
      data: { readAt: notification.readAt ?? new Date() },
    });
    res.json({ notification: updated });
  } catch (error) {
    next(error);
  }
});
