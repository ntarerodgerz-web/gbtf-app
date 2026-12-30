-- AlterTable
ALTER TABLE "Report" ADD COLUMN "originalLanguage" TEXT NOT NULL DEFAULT 'en',
ADD COLUMN "translatedJson" JSONB,
ADD COLUMN "translationStatus" TEXT NOT NULL DEFAULT 'PENDING',
ADD COLUMN "translatedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Announcement" ADD COLUMN "visibility" TEXT NOT NULL DEFAULT 'PUBLIC',
ADD COLUMN "originalLanguage" TEXT NOT NULL DEFAULT 'en',
ADD COLUMN "pinned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "homeSection" TEXT;

-- AlterTable
ALTER TABLE "UploadedFile" ADD COLUMN "visibility" TEXT NOT NULL DEFAULT 'ADMIN';

-- AlterTable
ALTER TABLE "AppPage" ADD COLUMN "visibility" TEXT NOT NULL DEFAULT 'PUBLIC',
ADD COLUMN "originalLanguage" TEXT NOT NULL DEFAULT 'en';

-- AlterTable
ALTER TABLE "FormDefinition" ADD COLUMN "visibility" TEXT NOT NULL DEFAULT 'REGISTERED',
ADD COLUMN "publicSubmit" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "originalLanguage" TEXT NOT NULL DEFAULT 'en';

-- AlterTable
ALTER TABLE "FormSubmission" ADD COLUMN "originalLanguage" TEXT NOT NULL DEFAULT 'en',
ADD COLUMN "translatedJson" JSONB,
ADD COLUMN "translationStatus" TEXT NOT NULL DEFAULT 'PENDING',
ADD COLUMN "translatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "AppLanguage" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nativeName" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "rtl" BOOLEAN NOT NULL DEFAULT false,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "formatting" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppLanguage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TranslationRecord" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "sourceLang" TEXT NOT NULL,
    "targetLang" TEXT NOT NULL,
    "sourceText" TEXT NOT NULL,
    "translatedText" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewed" BOOLEAN NOT NULL DEFAULT false,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TranslationRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TranslationUsage" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "characters" INTEGER NOT NULL DEFAULT 0,
    "requests" INTEGER NOT NULL DEFAULT 0,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "estimatedCost" DECIMAL(10,4) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TranslationUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "visibility" TEXT NOT NULL DEFAULT 'PUBLIC',
    "originalLanguage" TEXT NOT NULL DEFAULT 'en',
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationPost" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "parentId" TEXT,
    "userId" TEXT,
    "authorName" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "originalLanguage" TEXT NOT NULL DEFAULT 'en',
    "visibility" TEXT NOT NULL DEFAULT 'PUBLIC',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationPost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AppLanguage_code_key" ON "AppLanguage"("code");

-- CreateIndex
CREATE UNIQUE INDEX "TranslationRecord_entityType_entityId_field_targetLang_key" ON "TranslationRecord"("entityType", "entityId", "field", "targetLang");

-- CreateIndex
CREATE INDEX "TranslationRecord_status_targetLang_idx" ON "TranslationRecord"("status", "targetLang");

-- AddForeignKey
ALTER TABLE "ConversationPost" ADD CONSTRAINT "ConversationPost_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
