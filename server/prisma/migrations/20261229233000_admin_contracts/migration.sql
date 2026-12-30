-- AlterTable
ALTER TABLE "public"."ContractTemplate" ALTER COLUMN "kind" TYPE TEXT USING "kind"::TEXT;

ALTER TABLE "public"."ContractTemplate" ADD COLUMN "commitment" TEXT;
ALTER TABLE "public"."ContractTemplate" ADD COLUMN "needsYear" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "public"."ContractTemplate" ADD COLUMN "needsPosition" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "public"."ContractTemplate" ADD COLUMN "needsRepresentative" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "public"."ContractTemplate" ADD COLUMN "needsAcknowledgment" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "public"."ContractTemplate" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "public"."ContractTemplate" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- DropEnum
DROP TYPE "public"."ContractKind";
