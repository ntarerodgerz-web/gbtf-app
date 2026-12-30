import { Router } from "express";
import { z } from "zod";
import { requireAuth, requirePermission, type AuthedRequest } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { canCountersign, representativeRoleCodes } from "../lib/representatives.js";
import { notifyUser, notifyUsers } from "../lib/notify.js";

const bodySchema = z.object({
  kind: z.string().trim().min(1),
  signerFirstName: z.string().trim().min(1),
  signerLastName: z.string().trim().min(1),
  signedAt: z.string().date(),
  signatureFileId: z.string().uuid(),
  calendarYear: z.string().trim().optional(),
  position: z.string().trim().optional(),
  acknowledged: z.boolean().optional(),
});

const countersignSchema = z.object({
  representativeFirstName: z.string().trim().min(1),
  representativeLastName: z.string().trim().min(1),
  representativeSignedAt: z.string().date(),
  representativeSignatureFileId: z.string().uuid(),
});

function serializeTemplate(template: {
  kind: string;
  title: string;
  jotformFormId: string | null;
  commitment: string | null;
  needsYear: boolean;
  needsPosition: boolean;
  needsRepresentative: boolean;
  needsAcknowledgment: boolean;
  versions: { body: string; version: string }[];
}) {
  return {
    kind: template.kind,
    title: template.title,
    jotformFormId: template.jotformFormId,
    commitment: template.commitment,
    needsYear: template.needsYear,
    needsPosition: template.needsPosition,
    needsRepresentative: template.needsRepresentative,
    needsAcknowledgment: template.needsAcknowledgment,
    body: template.versions[0]?.body ?? "",
    version: template.versions[0]?.version ?? "1",
  };
}

function serializeSigned(item: {
  id: string;
  signerFirstName: string;
  signerLastName: string;
  signedAt: Date;
  signatureFileId: string | null;
  calendarYear: string | null;
  position: string | null;
  representativeName: string | null;
  representativeFirstName: string | null;
  representativeLastName: string | null;
  representativeSignedAt: Date | null;
  representativeSignatureFileId: string | null;
  status: string;
  version: { body: string; template: { kind: string; title: string; needsRepresentative: boolean; commitment: string | null } };
}) {
  return {
    id: item.id,
    kind: item.version.template.kind,
    title: item.version.template.title,
    body: item.version.body,
    commitment: item.version.template.commitment,
    needsRepresentative: item.version.template.needsRepresentative,
    signerFirstName: item.signerFirstName,
    signerLastName: item.signerLastName,
    signedAt: item.signedAt,
    signatureFileId: item.signatureFileId,
    calendarYear: item.calendarYear,
    position: item.position,
    representativeName: item.representativeName,
    representativeFirstName: item.representativeFirstName,
    representativeLastName: item.representativeLastName,
    representativeSignedAt: item.representativeSignedAt,
    representativeSignatureFileId: item.representativeSignatureFileId,
    status: item.status,
  };
}

export const contractsRouter = Router();

contractsRouter.use(requireAuth);

contractsRouter.get("/", async (_req, res, next) => {
  try {
    const templates = await prisma.contractTemplate.findMany({
      include: { versions: { orderBy: { createdAt: "desc" }, take: 1 } },
      orderBy: { title: "asc" },
    });
    res.json({ templates: templates.map(serializeTemplate) });
  } catch (error) {
    next(error);
  }
});

contractsRouter.get("/mine", async (req: AuthedRequest, res, next) => {
  try {
    const contracts = await prisma.signedContract.findMany({
      where: { userId: req.auth!.sub },
      orderBy: { createdAt: "desc" },
      include: { version: { include: { template: true } } },
    });
    res.json({ contracts: contracts.map(serializeSigned) });
  } catch (error) {
    next(error);
  }
});

contractsRouter.get("/pending", async (req: AuthedRequest, res, next) => {
  try {
    if (!canCountersign(req.auth!.roles) && !req.auth!.roles.includes("super_administrator")) {
      throw new AppError(403, "FORBIDDEN", "You do not have permission to do that.");
    }
    const contracts = await prisma.signedContract.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "desc" },
      include: { version: { include: { template: true } } },
    });
    res.json({ contracts: contracts.map(serializeSigned) });
  } catch (error) {
    next(error);
  }
});

contractsRouter.get("/signed/:id", async (req: AuthedRequest, res, next) => {
  try {
    const signed = await prisma.signedContract.findUnique({
      where: { id: String(req.params.id) },
      include: { version: { include: { template: true } } },
    });
    if (!signed) throw new AppError(404, "NOT_FOUND", "Contract not found.");
    const allowed =
      signed.userId === req.auth!.sub ||
      req.auth!.roles.includes("super_administrator") ||
      canCountersign(req.auth!.roles);
    if (!allowed) throw new AppError(403, "FORBIDDEN", "You do not have permission to do that.");
    res.json({ contract: serializeSigned(signed) });
  } catch (error) {
    next(error);
  }
});

contractsRouter.post("/sign", requirePermission("contracts.sign"), async (req: AuthedRequest, res, next) => {
  try {
    const body = bodySchema.parse(req.body);
    const template = await prisma.contractTemplate.findUnique({
      where: { kind: body.kind },
      include: { versions: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    const version = template?.versions[0];
    if (!template || !version) {
      throw new AppError(404, "NOT_FOUND", "This contract is not available yet.");
    }
    const signature = await prisma.uploadedFile.findUnique({ where: { id: body.signatureFileId } });
    if (!signature) throw new AppError(400, "VALIDATION_ERROR", "Add a signature before submitting.");
    if (template.needsAcknowledgment && body.acknowledged !== true) {
      throw new AppError(400, "VALIDATION_ERROR", "Acknowledge the Associate Agreement before submitting.");
    }
    if (template.needsYear && !body.calendarYear) {
      throw new AppError(400, "VALIDATION_ERROR", "Choose the calendar year before submitting.");
    }
    const pending = template.needsRepresentative;
    const signed = await prisma.signedContract.create({
      data: {
        userId: req.auth!.sub,
        versionId: version.id,
        signerFirstName: body.signerFirstName,
        signerLastName: body.signerLastName,
        signedAt: new Date(body.signedAt),
        signatureFileId: body.signatureFileId,
        calendarYear: body.calendarYear,
        position: body.position,
        status: pending ? "PENDING" : "COMPLETE",
      },
    });
    if (pending) {
      const representatives = await prisma.user.findMany({
        where: {
          deletedAt: null,
          status: "ACTIVE",
          roles: { some: { role: { code: { in: [...representativeRoleCodes] } } } },
        },
        select: { id: true },
      });
      if (representatives.length) {
        await notifyUsers(
          representatives.map((user) => user.id),
          {
            category: "contracts",
            copyKey: "contract.pending",
            vars: { name: `${body.signerFirstName} ${body.signerLastName}` },
            entityType: "SignedContract",
            entityId: signed.id,
          },
        );
      }
    }
    if (signed.userId) {
      await notifyUser({
        userId: signed.userId,
        category: "contracts",
        copyKey: pending ? "contract.signed" : "contract.complete",
        vars: { name: `${body.signerFirstName} ${body.signerLastName}` },
        entityType: "SignedContract",
        entityId: signed.id,
      }).catch(() => undefined);
    }
    res.status(201).json({ id: signed.id, status: signed.status });
  } catch (error) {
    next(error);
  }
});

contractsRouter.post("/signed/:id/countersign", async (req: AuthedRequest, res, next) => {
  try {
    if (!canCountersign(req.auth!.roles) && !req.auth!.roles.includes("super_administrator")) {
      throw new AppError(403, "FORBIDDEN", "You do not have permission to do that.");
    }
    const body = countersignSchema.parse(req.body);
    const signed = await prisma.signedContract.findUnique({
      where: { id: String(req.params.id) },
      include: { version: { include: { template: true } } },
    });
    if (!signed) throw new AppError(404, "NOT_FOUND", "Contract not found.");
    if (!signed.version.template.needsRepresentative) {
      throw new AppError(400, "VALIDATION_ERROR", "This contract does not need a representative signature.");
    }
    if (signed.status === "COMPLETE") {
      throw new AppError(400, "VALIDATION_ERROR", "This contract is already complete.");
    }
    const signature = await prisma.uploadedFile.findUnique({ where: { id: body.representativeSignatureFileId } });
    if (!signature) throw new AppError(400, "VALIDATION_ERROR", "Add a signature before submitting.");
    const representativeName = `${body.representativeFirstName} ${body.representativeLastName}`.trim();
    const updated = await prisma.signedContract.update({
      where: { id: signed.id },
      data: {
        representativeFirstName: body.representativeFirstName,
        representativeLastName: body.representativeLastName,
        representativeName,
        representativeSignedAt: new Date(body.representativeSignedAt),
        representativeSignatureFileId: body.representativeSignatureFileId,
        representativeUserId: req.auth!.sub,
        status: "COMPLETE",
      },
    });
    if (signed.userId) {
      await notifyUser({
        userId: signed.userId,
        category: "contracts",
        copyKey: "contract.complete",
        vars: { name: representativeName },
        entityType: "SignedContract",
        entityId: signed.id,
      }).catch(() => undefined);
    }
    res.json({ id: updated.id, status: updated.status });
  } catch (error) {
    next(error);
  }
});
