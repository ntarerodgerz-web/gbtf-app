import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { config } from "../config.js";

export const healthRouter = Router();

healthRouter.get("/", async (_req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      ok: true,
      service: "gbtf-api",
      jotformSyncEnabled: config.jotformSyncEnabled,
      jotformConfigured: Boolean(config.jotformApiKey),
    });
  } catch (error) {
    next(error);
  }
});
