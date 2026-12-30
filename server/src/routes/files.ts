import { Router } from "express";
import multer from "multer";
import { createReadStream } from "node:fs";
import { optionalAuth, requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { saveUploadedFile, storedFilePath } from "../lib/files.js";
import { AppError } from "../lib/errors.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

export const filesRouter = Router();

filesRouter.post("/signature", requireAuth, async (req, res, next) => {
  try {
    const strokes = req.body?.strokes;
    if (!Array.isArray(strokes) || strokes.length === 0) {
      throw new AppError(400, "VALIDATION_ERROR", "Add a signature before submitting.");
    }
    const buffer = Buffer.from(JSON.stringify({ strokes }));
    const saved = await saveUploadedFile({
      originalname: "signature.json",
      mimetype: "application/json",
      size: buffer.length,
      buffer,
    });
    res.status(201).json({ id: saved.id });
  } catch (error) {
    next(error);
  }
});

filesRouter.post("/", requireAuth, upload.single("file"), async (req, res, next) => {
  try {
    if (!req.file) {
      throw new AppError(400, "VALIDATION_ERROR", "Choose a file to upload.");
    }
    const saved = await saveUploadedFile(req.file);
    const visibility = String(req.body?.visibility || "") === "PUBLIC" ? "PUBLIC" : String(req.body?.visibility || "") === "REGISTERED" ? "REGISTERED" : saved.visibility;
    const file = await prisma.uploadedFile.update({
      where: { id: saved.id },
      data: {
        visibility,
        uploadedById: (req as AuthedRequest).auth?.sub,
        category: req.body?.category ? String(req.body.category) : saved.category,
        title: req.body?.title ? String(req.body.title) : saved.originalName,
      },
    });
    res.status(201).json({ id: file.id, originalName: file.originalName, mimeType: file.mimeType });
  } catch (error) {
    next(error);
  }
});

filesRouter.get("/:id/thumb", optionalAuth, async (req: AuthedRequest, res, next) => {
  try {
    const file = await prisma.uploadedFile.findUnique({ where: { id: String(req.params.id) } });
    if (!file) throw new AppError(404, "NOT_FOUND", "File not found.");
    const admin = Boolean(req.auth?.roles.includes("super_administrator") || req.auth?.permissions.includes("platform.manage"));
    if (file.visibility === "ADMIN" && !admin) {
      throw new AppError(req.auth ? 403 : 401, req.auth ? "FORBIDDEN" : "UNAUTHENTICATED", "This file is not public.");
    }
    if (file.visibility === "REGISTERED" && !req.auth) {
      throw new AppError(401, "UNAUTHENTICATED", "Sign in is required.");
    }
    const key = file.thumbnailKey || file.storageKey;
    res.setHeader("Content-Type", file.thumbnailKey ? "image/jpeg" : file.mimeType);
    res.setHeader("Content-Disposition", `inline; filename="thumb-${file.originalName}"`);
    createReadStream(storedFilePath(key)).pipe(res);
  } catch (error) {
    next(error);
  }
});

filesRouter.get("/:id", optionalAuth, async (req: AuthedRequest, res, next) => {
  try {
    const file = await prisma.uploadedFile.findUnique({ where: { id: String(req.params.id) } });
    if (!file) {
      throw new AppError(404, "NOT_FOUND", "File not found.");
    }
    const admin = Boolean(req.auth?.roles.includes("super_administrator") || req.auth?.permissions.includes("platform.manage"));
    if (file.visibility === "ADMIN" && !admin) {
      throw new AppError(req.auth ? 403 : 401, req.auth ? "FORBIDDEN" : "UNAUTHENTICATED", "This file is not public.");
    }
    if (file.visibility === "REGISTERED" && !req.auth) {
      throw new AppError(401, "UNAUTHENTICATED", "Sign in is required.");
    }
    if (file.visibility === "RESTRICTED" && !admin) {
      throw new AppError(req.auth ? 403 : 401, req.auth ? "FORBIDDEN" : "UNAUTHENTICATED", "This file is restricted.");
    }
    if (file.mimeType === "application/json" && !req.auth) {
      throw new AppError(401, "UNAUTHENTICATED", "Sign in is required.");
    }
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Disposition", `inline; filename="${file.originalName}"`);
    createReadStream(storedFilePath(file.storageKey)).pipe(res);
  } catch (error) {
    next(error);
  }
});
