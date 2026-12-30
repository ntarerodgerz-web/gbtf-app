import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const videos = [
  {
    title: "Quick Overview of GBTF App",
    body: "Pastor Ntare Rodgers, GBTF IT Director Africa, shows how the GBTF App works.",
    youtubeId: "7WKSlLbc28g",
  },
  {
    title: "How to download, install and use GBTF App for church planters report submission - French",
    body: "French guide for downloading, installing, and using the GBTF App to submit a church planter report.",
    youtubeId: "ObP7jYa_hkk",
  },
  {
    title: "Addressing Ethiopian GBTF Church planters and trainers",
    body: "GBTF address to Ethiopian church planters and trainers.",
    youtubeId: "4VphMm0loTY",
  },
  {
    title: "Download, install and use GBTF app",
    body: "Short guide for downloading, installing, and using the GBTF App.",
    youtubeId: "C2Gq3Bx1wYs",
  },
  {
    title: "How to download and install GBTF App",
    body: "Guide for downloading and installing the GBTF App.",
    youtubeId: "jM-pg3Db6HQ",
  },
];

async function main() {
  await prisma.announcement.updateMany({
    where: {
      contentType: "VIDEO",
      isDemo: true,
      title: { in: ["The Vision and Mission of GBTF", "Church Planting and Leadership Development"] },
    },
    data: { published: false, status: "ARCHIVED", archivedAt: new Date() },
  });

  for (const video of videos) {
    const existing = await prisma.announcement.findFirst({
      where: { contentType: "VIDEO", title: video.title, archivedAt: null },
    });
    const data = {
      title: video.title,
      body: video.body,
      contentType: "VIDEO",
      homeSection: "videos",
      category: "Video",
      authorName: "GBTF IN AFRICA",
      published: true,
      status: "PUBLISHED",
      publishedAt: new Date(),
      visibility: "PUBLIC",
      originalLanguage: "en",
      isDemo: false,
      mediaJson: {
        youtubeId: video.youtubeId,
        youtubeUrl: `https://www.youtube.com/watch?v=${video.youtubeId}`,
      },
    };
    if (existing) {
      await prisma.announcement.update({ where: { id: existing.id }, data });
    } else {
      await prisma.announcement.create({ data });
    }
  }

  console.log(`Published ${videos.length} official GBTF videos.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
