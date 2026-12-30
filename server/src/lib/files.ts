import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { prisma } from "./prisma.js";
import { config } from "../config.js";

export async function saveUploadedFile(file: {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}) {
  await mkdir(config.fileStorageDir, { recursive: true });
  const id = randomUUID();
  const storageKey = `${id}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  await writeFile(path.join(config.fileStorageDir, storageKey), file.buffer);
  return prisma.uploadedFile.create({
    data: {
      id,
      originalName: file.originalname,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      storageKey,
    },
  });
}

export function storedFilePath(storageKey: string) {
  return path.join(config.fileStorageDir, storageKey);
}
