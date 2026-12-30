import { copyFile, mkdir, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "../config.js";

const mediaDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../media");

async function exists(filePath: string) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function ensurePublicMedia() {
  await mkdir(config.fileStorageDir, { recursive: true });
  if (!(await exists(mediaDir))) return;
  const names = await readdir(mediaDir);
  for (const name of names) {
    const source = path.join(mediaDir, name);
    const target = path.join(config.fileStorageDir, name);
    if (await exists(target)) continue;
    const info = await stat(source);
    if (!info.isFile()) continue;
    await copyFile(source, target);
  }
}
