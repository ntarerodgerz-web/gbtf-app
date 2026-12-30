-- AlterTable
ALTER TABLE "Announcement" ADD COLUMN "category" TEXT,
ADD COLUMN "authorName" TEXT,
ADD COLUMN "priority" TEXT NOT NULL DEFAULT 'NORMAL',
ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Resource" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "UploadedFile" ADD COLUMN "caption" TEXT,
ADD COLUMN "thumbnailKey" TEXT,
ADD COLUMN "publishedAt" TIMESTAMP(3),
ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;
