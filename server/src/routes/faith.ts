import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { notifyUser } from "../lib/notify.js";

const faithBody = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../src/content/statementOfFaith.txt"),
  "utf8",
);

const bodySchema = z.object({
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  email: z.string().trim().email(),
  signedAt: z.string().date(),
  agreed: z.literal(true),
  signatureFileId: z.string().uuid(),
});

export const faithRouter = Router();

faithRouter.use(requireAuth);

faithRouter.get("/", async (_req, res, next) => {
  try {
    const latest = await prisma.statementOfFaithVersion.findFirst({ orderBy: { createdAt: "desc" } });
    const version =
      latest ??
      (await prisma.statementOfFaithVersion.create({
        data: { version: "jotform-250985670155565", body: faithBody },
      }));
    res.json({ version: version.version, body: version.body });
  } catch (error) {
    next(error);
  }
});

faithRouter.post("/accept", async (req: AuthedRequest, res, next) => {
  try {
    const body = bodySchema.parse(req.body);
    const signature = await prisma.uploadedFile.findUnique({ where: { id: body.signatureFileId } });
    if (!signature) throw new AppError(400, "VALIDATION_ERROR", "Add a signature before submitting.");
    const version =
      (await prisma.statementOfFaithVersion.findFirst({ orderBy: { createdAt: "desc" } })) ??
      (await prisma.statementOfFaithVersion.create({
        data: { version: "jotform-250985670155565", body: faithBody },
      }));
    const acceptance = await prisma.faithAcceptance.create({
      data: {
        userId: req.auth!.sub,
        versionId: version.id,
        firstName: body.firstName,
        lastName: body.lastName,
        email: body.email,
        signedAt: new Date(body.signedAt),
        signatureFileId: body.signatureFileId,
      },
    });
    await notifyUser({
      userId: req.auth!.sub,
      category: "faith",
      copyKey: "faith.accepted",
      entityType: "FaithAcceptance",
      entityId: acceptance.id,
    }).catch(() => undefined);
    res.status(201).json({ id: acceptance.id });
  } catch (error) {
    next(error);
  }
});
