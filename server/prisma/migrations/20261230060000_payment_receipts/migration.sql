-- CreateEnum
CREATE TYPE "PaymentReceiptStatus" AS ENUM ('PENDING_RECEIPT', 'RECEIVED');

-- CreateTable
CREATE TABLE "PaymentInitiation" (
    "id" TEXT NOT NULL,
    "senderUserId" TEXT,
    "receiverUserId" TEXT,
    "status" "PaymentReceiptStatus" NOT NULL DEFAULT 'PENDING_RECEIPT',
    "uniquePaymentReference" TEXT NOT NULL,
    "recipientFirstName" TEXT NOT NULL,
    "recipientLastName" TEXT NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "recipientCountry" TEXT NOT NULL,
    "paymentAmountUsd" DECIMAL(12,2) NOT NULL,
    "amountLocalCurrency" DECIMAL(12,2),
    "currencySent" TEXT NOT NULL,
    "paymentDate" TIMESTAMP(3) NOT NULL,
    "paymentMethod" TEXT NOT NULL,
    "transactionReference" TEXT,
    "managerFirstName" TEXT NOT NULL,
    "managerLastName" TEXT NOT NULL,
    "managerEmail" TEXT NOT NULL,
    "initiatorVerified" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "termsAccepted" BOOLEAN NOT NULL DEFAULT false,
    "receiverFirstName" TEXT,
    "receiverLastName" TEXT,
    "receiverSignatureFileId" TEXT,
    "receiverSignedAt" TIMESTAMP(3),
    "receiptPdfFileId" TEXT,
    "jotformFormId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "PaymentInitiation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PaymentInitiation_uniquePaymentReference_key" ON "PaymentInitiation"("uniquePaymentReference");

ALTER TABLE "PaymentInitiation" ADD CONSTRAINT "PaymentInitiation_senderUserId_fkey" FOREIGN KEY ("senderUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PaymentInitiation" ADD CONSTRAINT "PaymentInitiation_receiverUserId_fkey" FOREIGN KEY ("receiverUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
