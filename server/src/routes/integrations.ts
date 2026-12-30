import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";

export const integrationsRouter = Router();

integrationsRouter.post("/jotform/webhook", async (req, res, next) => {
  try {
    await prisma.webhookEvent.create({
      data: {
        provider: "jotform",
        payload: (req.body ?? {}) as Prisma.InputJsonValue,
      },
    });
    res.status(202).json({ ok: true });
  } catch (error) {
    next(error);
  }
});
