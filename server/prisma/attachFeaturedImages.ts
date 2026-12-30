import "dotenv/config";
import { copyFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const storageDir = path.resolve(process.env.FILE_STORAGE_DIR || "./storage");
const photos = [
  "demo-training-session.jpg",
  "demo-community-gathering.jpg",
  "demo-leadership-meeting.jpg",
  "demo-bible-study.jpg",
  "demo-community-outreach.jpg",
  "demo-mentorship.jpg",
];

async function existingFile(filePath: string) {
  try {
    await stat(filePath);
    return filePath;
  } catch {
    return null;
  }
}

function makeThumbnail(source: string, target: string) {
  const script = `
    Add-Type -AssemblyName System.Drawing
    $image = [System.Drawing.Image]::FromFile('${source.replace(/'/g, "''")}')
    $ratio = [Math]::Min(640 / $image.Width, 640 / $image.Height)
    $width = [Math]::Max(1, [int]($image.Width * $ratio))
    $height = [Math]::Max(1, [int]($image.Height * $ratio))
    $thumb = New-Object System.Drawing.Bitmap $width, $height
    $graphics = [System.Drawing.Graphics]::FromImage($thumb)
    $graphics.DrawImage($image, 0, 0, $width, $height)
    $thumb.Save('${target.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Jpeg)
    $graphics.Dispose(); $thumb.Dispose(); $image.Dispose()
  `;
  const result = spawnSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || "Could not create a thumbnail.");
}

async function ensurePhoto(fileName: string) {
  const existing = await prisma.uploadedFile.findFirst({ where: { originalName: fileName, archivedAt: null } });
  if (existing) {
    await prisma.uploadedFile.update({
      where: { id: existing.id },
      data: { visibility: "PUBLIC", publishedAt: existing.publishedAt ?? new Date(), isDemo: true },
    });
    return existing.id;
  }
  const source =
    (await existingFile(path.resolve("../assets", fileName))) ||
    (await existingFile(`C:/Users/hi/.grok/agent-host-daemon/projects/C-Users-hi-Desktop-GBTF-App/assets/${fileName}`));
  if (!source) throw new Error(`Missing demonstration photograph ${fileName}`);
  await mkdir(storageDir, { recursive: true });
  const stored = path.join(storageDir, fileName);
  const thumbName = fileName.replace(".jpg", "-thumb.jpg");
  const thumb = path.join(storageDir, thumbName);
  await copyFile(source, stored);
  makeThumbnail(stored, thumb);
  const file = await prisma.uploadedFile.create({
    data: {
      id: randomUUID(),
      originalName: fileName,
      title: fileName.replace(".jpg", "").replaceAll("-", " "),
      mimeType: "image/jpeg",
      sizeBytes: (await stat(stored)).size,
      storageKey: fileName,
      thumbnailKey: thumbName,
      category: "Gallery",
      visibility: "PUBLIC",
      publishedAt: new Date(),
      isDemo: true,
    },
  });
  return file.id;
}

async function main() {
  const imageIds = [];
  for (const photo of photos) imageIds.push(await ensurePhoto(photo));
  const posts = await prisma.announcement.findMany({ where: { archivedAt: null, status: "PUBLISHED" } });
  for (const [index, post] of posts.entries()) {
    const featured = [imageIds[index % imageIds.length], imageIds[(index + 1) % imageIds.length], imageIds[(index + 2) % imageIds.length]];
    await prisma.announcement.update({
      where: { id: post.id },
      data: {
        featuredImageId: featured[0],
        mediaJson: { ...(typeof post.mediaJson === "object" && post.mediaJson ? post.mediaJson : {}), imageIds: featured },
      },
    });
  }
  console.log(`Attached featured images to ${posts.length} published posts.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
