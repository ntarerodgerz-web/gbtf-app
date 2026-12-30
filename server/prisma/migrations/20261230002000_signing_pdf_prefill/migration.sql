-- CreateEnum
CREATE TYPE "SignedContractStatus" AS ENUM ('PENDING', 'COMPLETE');

-- AlterTable
ALTER TABLE "SignedContract" ADD COLUMN "representativeFirstName" TEXT,
ADD COLUMN "representativeLastName" TEXT,
ADD COLUMN "representativeSignedAt" TIMESTAMP(3),
ADD COLUMN "representativeSignatureFileId" TEXT,
ADD COLUMN "representativeUserId" TEXT,
ADD COLUMN "status" "SignedContractStatus" NOT NULL DEFAULT 'COMPLETE';

-- CreateTable
CREATE TABLE "LastFormInput" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "formKey" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LastFormInput_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LastFormInput_userId_formKey_key" ON "LastFormInput"("userId", "formKey");

-- AddForeignKey
ALTER TABLE "LastFormInput" ADD CONSTRAINT "LastFormInput_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
