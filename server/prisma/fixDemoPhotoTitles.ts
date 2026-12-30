import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const gallery = new Set(["demo-training-session.jpg", "demo-community-gathering.jpg"]);
const files = await prisma.uploadedFile.findMany({ where: { originalName: { startsWith: "demo-" } } });
for (const file of files) {
  if (file.mimeType.startsWith("image/")) {
    await prisma.uploadedFile.update({
      where: { id: file.id },
      data: {
        category: gallery.has(file.originalName) ? "Gallery" : "Post images",
        isDemo: true,
        visibility: "PUBLIC",
      },
    });
    continue;
  }
  if (file.originalName.includes("organisation-profile")) {
    await prisma.uploadedFile.update({
      where: { id: file.id },
      data: { title: "GBTF Organisation Profile", isDemo: true, visibility: "PUBLIC" },
    });
  }
  if (file.originalName.includes("church-planting-resources")) {
    await prisma.uploadedFile.update({
      where: { id: file.id },
      data: { title: "GBTF Church Planting Resources", isDemo: true, visibility: "PUBLIC" },
    });
  }
}
console.log(`Updated ${files.length} demonstration files.`);
await prisma.$disconnect();
