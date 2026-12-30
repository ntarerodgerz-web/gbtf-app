import { Router } from "express";
import multer from "multer";
import { optionalAuth, proceed, requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { inDemoWorld, isDemoId, prisma, runInWorld } from "../lib/prisma.js";
import { saveUploadedFile } from "../lib/files.js";
import { streamStoredFile } from "../lib/streamFile.js";
import { AppError } from "../lib/errors.js";
import { namesForFiles } from "../lib/reportNames.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

export const filesRouter = Router();

async function checkDemoStorage(bytes: number) {
  if (!inDemoWorld()) return;
  const used = await prisma.uploadedFile.aggregate({ where: { id: { startsWith: "de30de30-" } }, _sum: { sizeBytes: true }, _count: { _all: true } });
  if (used._count._all >= 200 || (used._sum.sizeBytes ?? 0) + bytes > 60 * 1024 * 1024) {
    throw new AppError(413, "VALIDATION_ERROR", "Demo storage is full. It clears automatically each day.");
  }
}

filesRouter.post("/signature", requireAuth, async (req, res, next) => {
  try {
    const strokes = req.body?.strokes;
    if (!Array.isArray(strokes) || strokes.length === 0) {
      throw new AppError(400, "VALIDATION_ERROR", "Add a signature before submitting.");
    }
    const buffer = Buffer.from(JSON.stringify({ strokes }));
    await checkDemoStorage(buffer.length);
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

filesRouter.post("/", requireAuth, upload.single("file"), (req: AuthedRequest, _res, next) => proceed(req, next), async (req, res, next) => {
  try {
    if (!req.file) {
      throw new AppError(400, "VALIDATION_ERROR", "Choose a file to upload.");
    }
    const demo = inDemoWorld();
    if (demo && !/^image\/(jpeg|png|webp|gif|heic|heif)$/.test(req.file.mimetype)) {
      throw new AppError(400, "VALIDATION_ERROR", "Demo accounts can only upload photos.");
    }
    await checkDemoStorage(req.file.size);
    const saved = await saveUploadedFile(req.file);
    const auth = (req as AuthedRequest).auth!;
    const mayPublish = !demo && (auth.roles.includes("super_administrator") || auth.permissions.some((item) => item === "platform.manage" || item === "admin.modify"));
    const requested = String(req.body?.visibility || "");
    const visibility = requested === "PUBLIC" && mayPublish ? "PUBLIC" : requested === "REGISTERED" || requested === "PUBLIC" ? "REGISTERED" : saved.visibility;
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

// Image views send no sign-in header. Demo photos shared with members open by their unguessable id.
filesRouter.use("/:id", (req, res, next) => {
  if (!isDemoId(String(req.params.id))) {
    next();
    return;
  }
  res.locals.demoFile = true;
  runInWorld(true, next);
});

function canOpenPrivate(req: AuthedRequest, file: { uploadedById: string | null }) {
  return Boolean(
    req.auth && (req.auth.roles.includes("super_administrator") || req.auth.permissions.includes("platform.manage") || (file.uploadedById && file.uploadedById === req.auth.sub)),
  );
}

filesRouter.get("/:id/thumb", optionalAuth, async (req: AuthedRequest, res, next) => {
  try {
    const file = await prisma.uploadedFile.findUnique({ where: { id: String(req.params.id) } });
    if (!file) throw new AppError(404, "NOT_FOUND", "File not found.");
    const admin = canOpenPrivate(req, file);
    if (file.visibility === "RESTRICTED" && !admin) {
      throw new AppError(req.auth ? 403 : 401, req.auth ? "FORBIDDEN" : "UNAUTHENTICATED", "This file is restricted.");
    }
    if (file.visibility === "ADMIN" && !admin) {
      throw new AppError(req.auth ? 403 : 401, req.auth ? "FORBIDDEN" : "UNAUTHENTICATED", "This file is not public.");
    }
    if (file.visibility === "REGISTERED" && !req.auth && !res.locals.demoFile) {
      throw new AppError(401, "UNAUTHENTICATED", "Sign in is required.");
    }
    const key = file.thumbnailKey || file.storageKey;
    await streamStoredFile(res, key, file.thumbnailKey ? "image/jpeg" : file.mimeType, `thumb-${file.originalName}`);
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
    const admin = canOpenPrivate(req, file);
    if (file.visibility === "ADMIN" && !admin) {
      throw new AppError(req.auth ? 403 : 401, req.auth ? "FORBIDDEN" : "UNAUTHENTICATED", "This file is not public.");
    }
    if (file.visibility === "REGISTERED" && !req.auth && !res.locals.demoFile) {
      throw new AppError(401, "UNAUTHENTICATED", "Sign in is required.");
    }
    if (file.visibility === "RESTRICTED" && !admin) {
      throw new AppError(req.auth ? 403 : 401, req.auth ? "FORBIDDEN" : "UNAUTHENTICATED", "This file is restricted.");
    }
    if (file.mimeType === "application/json" && !req.auth) {
      throw new AppError(401, "UNAUTHENTICATED", "Sign in is required.");
    }
    const standard = file.visibility === "PUBLIC" ? undefined : (await namesForFiles([file.id])).get(file.id);
    await streamStoredFile(res, file.storageKey, file.mimeType, standard ?? file.originalName);
  } catch (error) {
    next(error);
  }
});
