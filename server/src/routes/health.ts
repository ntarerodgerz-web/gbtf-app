import fs from "node:fs";
import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { config } from "../config.js";

export const healthRouter = Router();

let release = "";
try {
  release = fs.readFileSync(new URL("../../dist/release.txt", import.meta.url), "utf8").trim();
} catch {
  // Local servers run without a release stamp.
}

healthRouter.get("/", async (_req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      ok: true,
      service: "gbtf-api",
      release,
      jotformSyncEnabled: config.jotformSyncEnabled,
      jotformConfigured: Boolean(config.jotformApiKey),
    });
  } catch (error) {
    next(error);
  }
});
