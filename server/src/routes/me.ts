import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { getMe } from "../services/auth.js";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { normalizeLanguage } from "../lib/languages.js";

const lastInputSchema = z.object({
  formKey: z.string().trim().min(1).max(80),
  payload: z.record(z.string(), z.unknown()),
});

export const meRouter = Router();

meRouter.put("/language", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ language: z.string().trim().min(2).max(8) }).parse(req.body);
    const language = normalizeLanguage(body.language);
    await prisma.user.update({ where: { id: req.auth!.sub }, data: { preferredLanguage: language } });
    res.json({ language });
  } catch (error) {
    next(error);
  }
});

meRouter.post("/device", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        platform: z.string().trim().min(2).max(20),
        pushToken: z.string().trim().min(8).max(200).optional().nullable(),
      })
      .parse(req.body);
    // A phone belongs to whoever signed in on it last, so it gets each alert once.
    if (body.pushToken) await prisma.device.updateMany({ where: { pushToken: body.pushToken, userId: { not: req.auth!.sub } }, data: { pushToken: null } });
    const existing = await prisma.device.findFirst({
      where: { userId: req.auth!.sub, platform: body.platform },
    });
    const device = existing
      ? await prisma.device.update({
          where: { id: existing.id },
          data: { pushToken: body.pushToken ?? existing.pushToken, lastSeenAt: new Date() },
        })
      : await prisma.device.create({
          data: {
            userId: req.auth!.sub,
            platform: body.platform,
            pushToken: body.pushToken ?? null,
          },
        });
    res.json({ device: { id: device.id, platform: device.platform, pushRegistered: Boolean(device.pushToken) } });
  } catch (error) {
    next(error);
  }
});

meRouter.get("/", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    res.json(await getMe(req.auth!.sub));
  } catch (error) {
    next(error);
  }
});

meRouter.get("/last-inputs/:formKey", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const saved = await prisma.lastFormInput.findUnique({
      where: { userId_formKey: { userId: req.auth!.sub, formKey: String(req.params.formKey) } },
    });
    res.json({ payload: saved?.payload ?? null, updatedAt: saved?.updatedAt ?? null });
  } catch (error) {
    next(error);
  }
});

meRouter.put("/last-inputs", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = lastInputSchema.parse(req.body);
    const saved = await prisma.lastFormInput.upsert({
      where: { userId_formKey: { userId: req.auth!.sub, formKey: body.formKey } },
      update: { payload: body.payload as Prisma.InputJsonValue },
      create: { userId: req.auth!.sub, formKey: body.formKey, payload: body.payload as Prisma.InputJsonValue },
    });
    res.json({ payload: saved.payload, updatedAt: saved.updatedAt });
  } catch (error) {
    next(error);
  }
});
