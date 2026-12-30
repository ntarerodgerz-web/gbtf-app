import "dotenv/config";
import { createWriteStream } from "node:fs";
import { mkdir, copyFile, stat } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import PDFDocument from "pdfkit";
import { PrismaClient } from "@prisma/client";
import { defaultHomeSections } from "../src/lib/languages.js";

const prisma = new PrismaClient();
const storageDir = path.resolve(process.env.FILE_STORAGE_DIR || "./storage");
const photoSources = [
  {
    source: path.resolve("../../.cursor-demo/demo-training-session.jpg"),
    fallback: "C:/Users/hi/.grok/agent-host-daemon/projects/C-Users-hi-Desktop-GBTF-App/assets/demo-training-session.jpg",
    title: "Equipping Leaders for Church Planting.",
    caption: "Equipping Leaders for Church Planting.",
    fileName: "demo-training-session.jpg",
  },
  {
    source: path.resolve("../../.cursor-demo/demo-community-gathering.jpg"),
    fallback: "C:/Users/hi/.grok/agent-host-daemon/projects/C-Users-hi-Desktop-GBTF-App/assets/demo-community-gathering.jpg",
    title: "Advancing the Gospel Across Communities.",
    caption: "Advancing the Gospel Across Communities.",
    fileName: "demo-community-gathering.jpg",
  },
];

const posts = [
  {
    title: "Advancing the Mission of Church Planting Across Nations",
    body: `The Global Bible Training Foundation (GBTF) remains committed to equipping, training and mobilising church planters to reach communities with the Gospel of Jesus Christ.

Through partnerships, leadership development and practical ministry training, we continue to strengthen the work of church planting across Africa and beyond.

Together, we are building stronger churches, developing effective leaders and advancing the Great Commission.`,
    contentType: "POST",
    homeSection: "daily",
    category: "Ministry Updates",
    authorName: "GBTF Communications",
    priority: "NORMAL",
  },
  {
    title: "Equipping the Next Generation of Church Planters",
    body: `The future of the Church depends on raising and equipping faithful leaders who understand the importance of biblical discipleship, evangelism and church multiplication.

GBTF continues to support church planters through biblical training, mentorship, practical ministry resources and international collaboration.

Let us continue working together to fulfil the Great Commission.`,
    contentType: "POST",
    homeSection: "daily",
    category: "Leadership and Training",
    authorName: "GBTF Communications",
    priority: "NORMAL",
  },
  {
    title: "GBTF International Ministry and Leadership Update",
    body: `GBTF invites all national coordinators, regional directors, church planters and ministry partners to remain actively engaged in the ongoing work of church planting and leadership development.

Please ensure that all relevant ministry reports and updates are submitted through the official GBTF reporting platform.`,
    contentType: "ANNOUNCEMENT",
    homeSection: "announcements",
    category: "Organisational Announcement",
    authorName: "GBTF Communications",
    priority: "HIGH",
    pinned: true,
  },
  {
    title: "Important Notice to GBTF Church Planters",
    body: `All church planters are encouraged to maintain accurate records of their ministry activities, church planting progress, leadership development and community outreach.

Timely reporting helps GBTF coordinate ministry activities, identify challenges and provide appropriate support.`,
    contentType: "ANNOUNCEMENT",
    homeSection: "announcements",
    category: "General Notice",
    authorName: "GBTF Communications",
    priority: "NORMAL",
  },
  {
    title: "Strengthening International Collaboration",
    body: `GBTF is committed to strengthening cooperation between national, regional and continental leadership teams.

Our shared vision requires effective communication, accountability and collaboration across all territories.`,
    contentType: "NEWS",
    homeSection: "news",
    category: "General Update",
    authorName: "GBTF Communications",
    priority: "NORMAL",
  },
  {
    title: "Improving Ministry Reporting and Accountability",
    body: `An effective reporting system enables GBTF to understand ministry progress, evaluate challenges and make informed decisions.

We encourage all ministry leaders to use the GBTF reporting platform consistently.`,
    contentType: "NEWS",
    homeSection: "news",
    category: "General Update",
    authorName: "GBTF Communications",
    priority: "NORMAL",
  },
  {
    title: "A Message to Our Ministry Partners",
    body: `Thank you for standing with GBTF in the work of biblical training and church planting.

Your commitment, prayers, partnership and participation contribute to the advancement of the Gospel across nations.

Together, we serve a greater mission.`,
    contentType: "MESSAGE",
    homeSection: "messages",
    category: "Public Message",
    authorName: "GBTF Communications",
    priority: "NORMAL",
  },
  {
    title: "Welcome to the GBTF Digital Platform",
    body: `Welcome to the official GBTF digital platform.

Here you can discover our ministry activities, access public resources, read announcements, explore photographs and videos, and stay connected with the work of GBTF around the world.

We are glad to have you here.`,
    contentType: "MESSAGE",
    homeSection: "messages",
    category: "Public Message",
    authorName: "GBTF Communications",
    priority: "NORMAL",
  },
  {
    title: "The Vision and Mission of GBTF",
    body: "An introduction to the vision, mission and international ministry of GBTF.",
    contentType: "VIDEO",
    homeSection: "videos",
    category: "Video",
    authorName: "GBTF Communications",
    priority: "NORMAL",
    mediaJson: { placeholder: true, label: "DEMO video placeholder" },
  },
  {
    title: "Church Planting and Leadership Development",
    body: "An introduction to the importance of biblical training, leadership development and church planting.",
    contentType: "VIDEO",
    homeSection: "videos",
    category: "Video",
    authorName: "GBTF Communications",
    priority: "NORMAL",
    mediaJson: { placeholder: true, label: "DEMO video placeholder" },
  },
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
$image = [System.Drawing.Image]::FromFile('${source.replaceAll("'", "''")}')
$width = 640
$height = [int]($image.Height * ($width / $image.Width))
$thumb = New-Object System.Drawing.Bitmap $width, $height
$graphics = [System.Drawing.Graphics]::FromImage($thumb)
$graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$graphics.DrawImage($image, 0, 0, $width, $height)
$thumb.Save('${target.replaceAll("'", "''")}', [System.Drawing.Imaging.ImageFormat]::Jpeg)
$graphics.Dispose(); $thumb.Dispose(); $image.Dispose()
`;
  const result = spawnSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || "Thumbnail creation failed.");
}

async function writePdf(filePath: string, title: string, description: string) {
  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 56 });
    const stream = createWriteStream(filePath);
    doc.pipe(stream);
    doc.fontSize(11).fillColor("#9111FF").text("DEMO demonstration record");
    doc.moveDown();
    doc.fontSize(20).fillColor("#1F1630").text(title);
    doc.moveDown();
    doc.fontSize(12).fillColor("#1F1630").text(description);
    doc.moveDown();
    doc.fontSize(11).fillColor("#6B6280").text("This file is a demonstration placeholder for layout testing. It is not an official GBTF publication. Super Admin can replace or remove it before production.");
    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
  });
}

async function saveStoredFile(input: {
  originalName: string;
  mimeType: string;
  sourcePath: string;
  title: string;
  caption?: string;
  category: string;
  thumbnailPath?: string;
}) {
  const existing = await prisma.uploadedFile.findFirst({ where: { title: input.title, isDemo: true, archivedAt: null } });
  if (existing) return existing;
  const id = randomUUID();
  const storageKey = `${id}-${input.originalName}`;
  await copyFile(input.sourcePath, path.join(storageDir, storageKey));
  let thumbnailKey: string | undefined;
  if (input.thumbnailPath) {
    thumbnailKey = `${id}-thumb.jpg`;
    await copyFile(input.thumbnailPath, path.join(storageDir, thumbnailKey));
  }
  const info = await stat(path.join(storageDir, storageKey));
  return prisma.uploadedFile.create({
    data: {
      id,
      originalName: input.originalName,
      title: input.title,
      caption: input.caption,
      mimeType: input.mimeType,
      sizeBytes: info.size,
      storageKey,
      thumbnailKey,
      category: input.category,
      visibility: "PUBLIC",
      publishedAt: new Date(),
      isDemo: true,
    },
  });
}

async function main() {
  await mkdir(storageDir, { recursive: true });
  const publishedAt = new Date();

  for (const post of posts) {
    const existing = await prisma.announcement.findFirst({ where: { title: post.title, isDemo: true } });
    if (existing) {
      await prisma.announcement.update({
        where: { id: existing.id },
        data: { ...post, status: "PUBLISHED", published: true, publishedAt, visibility: "PUBLIC", archivedAt: null, isDemo: true },
      });
      continue;
    }
    await prisma.announcement.create({
      data: {
        ...post,
        status: "PUBLISHED",
        published: true,
        publishedAt,
        visibility: "PUBLIC",
        originalLanguage: "en",
        isDemo: true,
      },
    });
  }

  for (const photo of photoSources) {
    const source = (await existingFile(photo.source)) || (await existingFile(photo.fallback));
    if (!source) throw new Error(`Missing demonstration photograph ${photo.fileName}`);
    const stored = path.join(storageDir, photo.fileName);
    const thumb = path.join(storageDir, photo.fileName.replace(".jpg", "-thumb.jpg"));
    await copyFile(source, stored);
    makeThumbnail(stored, thumb);
    await saveStoredFile({
      originalName: photo.fileName,
      mimeType: "image/jpeg",
      sourcePath: stored,
      title: photo.title,
      caption: photo.caption,
      category: "Gallery",
      thumbnailPath: thumb,
    });
  }

  const documents = [
    {
      title: "GBTF Organisation Profile",
      description: "An introduction to the organisation, its vision, mission and ministry activities.",
      fileName: "demo-gbtf-organisation-profile.pdf",
    },
    {
      title: "GBTF Church Planting Resources",
      description: "Educational and practical resources for church planters and ministry leaders.",
      fileName: "demo-gbtf-church-planting-resources.pdf",
    },
  ];
  for (const document of documents) {
    const pdfPath = path.join(storageDir, document.fileName);
    await writePdf(pdfPath, document.title, document.description);
    await saveStoredFile({
      originalName: document.fileName,
      mimeType: "application/pdf",
      sourcePath: pdfPath,
      title: document.title,
      caption: document.description,
      category: "Documents",
    });
  }

  const websiteCategory = await prisma.resourceCategory.upsert({
    where: { name: "Website" },
    update: {},
    create: { name: "Website" },
  });
  const links = [
    {
      title: "GBTF Official Website",
      description: "Visit the official GBTF website to learn more about our organisation, vision, mission and international activities.",
      url: "https://gbtfinafrica.com",
    },
    {
      title: "GBTF Digital Resources",
      description: "Access GBTF's digital resources, ministry materials, publications and other available online information.",
      url: null as string | null,
    },
  ];
  for (const link of links) {
    const existing = await prisma.resource.findFirst({ where: { title: link.title, isDemo: true } });
    if (existing) {
      await prisma.resource.update({
        where: { id: existing.id },
        data: { description: link.description, url: link.url, categoryId: websiteCategory.id, isDemo: true },
      });
    } else {
      await prisma.resource.create({
        data: { ...link, categoryId: websiteCategory.id, isDemo: true },
      });
    }
  }

  const home = await prisma.systemSetting.findUnique({ where: { key: "app.home" } });
  const current = (home?.value ?? {}) as { website?: string; social?: unknown };
  await prisma.systemSetting.upsert({
    where: { key: "app.home" },
    update: {
      value: {
        sections: defaultHomeSections,
        website: current.website || "https://gbtfinafrica.com",
        social: current.social || [],
      },
    },
    create: {
      key: "app.home",
      value: { sections: defaultHomeSections, website: "https://gbtfinafrica.com", social: [] },
    },
  });

  console.log("DEMO home content is ready.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
