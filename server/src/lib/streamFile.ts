import { createReadStream } from "node:fs";
import { access, constants } from "node:fs/promises";
import type { Response } from "express";
import { AppError } from "./errors.js";
import { storedFilePath } from "./files.js";

export async function streamStoredFile(
  res: Response,
  storageKey: string,
  contentType: string,
  downloadName: string,
) {
  const filePath = storedFilePath(storageKey);
  try {
    await access(filePath, constants.R_OK);
  } catch {
    throw new AppError(404, "NOT_FOUND", "File not found.");
  }
  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Disposition", `inline; filename="${downloadName.replace(/"/g, "")}"`);
  const stream = createReadStream(filePath);
  stream.on("error", () => {
    if (!res.headersSent) {
      res.status(404).json({ error: { code: "NOT_FOUND", message: "File not found." } });
      return;
    }
    res.end();
  });
  stream.pipe(res);
}
