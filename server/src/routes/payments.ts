import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { inDemoWorld, prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { writeAudit } from "../lib/audit.js";
import { notifyUser } from "../lib/notify.js";
import { emailConfigured, sendNotificationEmail } from "../lib/mail.js";
import { buildPaymentReceiptPdf } from "../lib/pdf.js";
import { saveUploadedFile } from "../lib/files.js";
import { normalizeLanguage } from "../lib/languages.js";
import { localize, withTranslationBudget } from "../lib/translate.js";

function paymentReviewUrl(id: string) {
  return `gbtf://payment-review?id=${encodeURIComponent(id)}`;
}

export const paymentsRouter = Router();
paymentsRouter.use(requireAuth);

const currencies = ["UGX", "USD", "KES", "TZS", "RWF", "BIF", "SSP", "ETB", "GHS", "LRD", "EUR", "Other"] as const;
const methods = ["Mobile Money", "Bank Transfer", "Cash", "Other"] as const;

const createSchema = z.object({
  uniquePaymentReference: z.string().min(1),
  recipientFirstName: z.string().min(1),
  recipientLastName: z.string().min(1),
  recipientEmail: z.string().email(),
  recipientCountry: z.string().min(1),
  paymentAmountUsd: z.number().positive(),
  amountLocalCurrency: z.number().nonnegative().optional(),
  currencySent: z.string().min(1),
  paymentDate: z.string().min(1),
  paymentMethod: z.string().min(1),
  transactionReference: z.string().optional(),
  managerFirstName: z.string().min(1),
  managerLastName: z.string().min(1),
  managerEmail: z.string().email(),
  initiatorVerified: z.literal(true),
  notes: z.string().optional(),
  termsAccepted: z.literal(true),
});

function canInitiate(auth: AuthedRequest["auth"]) {
  return Boolean(auth?.roles.includes("super_administrator") || auth?.roles.includes("financial_manager") || auth?.permissions.includes("payments.initiate"));
}

function serialize(item: {
  id: string;
  status: string;
  uniquePaymentReference: string;
  recipientFirstName: string;
  recipientLastName: string;
  recipientEmail: string;
  recipientCountry: string;
  paymentAmountUsd: { toString(): string } | number;
  amountLocalCurrency: { toString(): string } | number | null;
  currencySent: string;
  paymentDate: Date;
  paymentMethod: string;
  transactionReference: string | null;
  managerFirstName: string;
  managerLastName: string;
  managerEmail: string;
  initiatorVerified: boolean;
  notes: string | null;
  termsAccepted: boolean;
  receiverFirstName: string | null;
  receiverLastName: string | null;
  receiverSignedAt: Date | null;
  receiptPdfFileId: string | null;
  senderUserId: string | null;
  receiverUserId: string | null;
  createdAt: Date;
}) {
  return {
    ...item,
    paymentAmountUsd: Number(item.paymentAmountUsd),
    amountLocalCurrency: item.amountLocalCurrency == null ? null : Number(item.amountLocalCurrency),
    paymentDate: item.paymentDate.toISOString(),
    receiverSignedAt: item.receiverSignedAt?.toISOString() ?? null,
    createdAt: item.createdAt.toISOString(),
  };
}

async function canView(auth: AuthedRequest["auth"], item: { senderUserId: string | null; receiverUserId: string | null; recipientEmail: string; managerEmail: string }) {
  if (!auth) return false;
  if (auth.roles.includes("super_administrator") || auth.permissions.includes("admin.data")) return true;
  if (item.senderUserId === auth.sub || item.receiverUserId === auth.sub) return true;
  const user = await prisma.user.findUnique({ where: { id: auth.sub } });
  const email = user?.email.toLowerCase();
  return email === item.recipientEmail.toLowerCase() || email === item.managerEmail.toLowerCase();
}

paymentsRouter.get("/mine", async (req: AuthedRequest, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.auth!.sub } });
    const email = user?.email.toLowerCase() ?? "";
    const payments = await prisma.paymentInitiation.findMany({
      where: {
        archivedAt: null,
        OR: [
          { senderUserId: req.auth!.sub },
          { receiverUserId: req.auth!.sub },
          { recipientEmail: { equals: email, mode: "insensitive" } },
          { managerEmail: { equals: email, mode: "insensitive" } },
        ],
      },
      orderBy: { createdAt: "desc" },
    });
    res.json({ payments: payments.map(serialize) });
  } catch (error) {
    next(error);
  }
});

paymentsRouter.get("/:id", async (req: AuthedRequest, res, next) => {
  try {
    const payment = await prisma.paymentInitiation.findFirst({ where: { id: String(req.params.id), archivedAt: null } });
    if (!payment) throw new AppError(404, "NOT_FOUND", "Payment record not found.");
    if (!(await canView(req.auth, payment))) throw new AppError(403, "FORBIDDEN", "You do not have permission to do that.");
    if (!req.query.lang || !payment.notes || payment.senderUserId === req.auth!.sub) {
      res.json({ payment: serialize(payment) });
      return;
    }
    const result = await withTranslationBudget(() => localize("PaymentInitiation", payment.id, "notes", payment.notes, "auto", normalizeLanguage(String(req.query.lang))));
    res.json({ payment: { ...serialize(payment), notes: result.value.text }, translationPending: result.pending > 0 });
  } catch (error) {
    next(error);
  }
});

paymentsRouter.post("/", async (req: AuthedRequest, res, next) => {
  try {
    if (!canInitiate(req.auth)) throw new AppError(403, "FORBIDDEN", "You do not have permission to do that.");
    const body = createSchema.parse(req.body);
    if (![...currencies, body.currencySent].includes(body.currencySent as (typeof currencies)[number]) && body.currencySent.trim().length < 2) {
      throw new AppError(400, "VALIDATION_ERROR", "Currency Sent is required.");
    }
    if (![...methods, body.paymentMethod].includes(body.paymentMethod as (typeof methods)[number]) && body.paymentMethod.trim().length < 2) {
      throw new AppError(400, "VALIDATION_ERROR", "Payment Method is required.");
    }
    // References are unique across the table, so demo payments keep to their own range.
    if (inDemoWorld() && !body.uniquePaymentReference.trim().startsWith("DEMO-")) body.uniquePaymentReference = `DEMO-${body.uniquePaymentReference.trim()}`;
    const existing = await prisma.paymentInitiation.findUnique({ where: { uniquePaymentReference: body.uniquePaymentReference.trim() } });
    if (existing) throw new AppError(409, "CONFLICT", "This Unique Payment Reference is already recorded.");
    const paymentDate = new Date(body.paymentDate);
    if (Number.isNaN(paymentDate.getTime())) throw new AppError(400, "VALIDATION_ERROR", "Payment Date is required.");
    const receiver = await prisma.user.findFirst({
      where: { email: { equals: body.recipientEmail.trim(), mode: "insensitive" }, deletedAt: null },
    });
    const payment = await prisma.paymentInitiation.create({
      data: {
        senderUserId: req.auth!.sub,
        receiverUserId: receiver?.id,
        uniquePaymentReference: body.uniquePaymentReference.trim(),
        recipientFirstName: body.recipientFirstName.trim(),
        recipientLastName: body.recipientLastName.trim(),
        recipientEmail: body.recipientEmail.trim().toLowerCase(),
        recipientCountry: body.recipientCountry.trim(),
        paymentAmountUsd: body.paymentAmountUsd,
        amountLocalCurrency: body.amountLocalCurrency,
        currencySent: body.currencySent,
        paymentDate,
        paymentMethod: body.paymentMethod,
        transactionReference: body.transactionReference?.trim() || null,
        managerFirstName: body.managerFirstName.trim(),
        managerLastName: body.managerLastName.trim(),
        managerEmail: body.managerEmail.trim().toLowerCase(),
        initiatorVerified: true,
        notes: body.notes?.trim() || null,
        termsAccepted: true,
        jotformFormId: "263626110122039",
      },
    });
    await writeAudit({ userId: req.auth!.sub, action: "payments.initiate", entity: "PaymentInitiation", entityId: payment.id });
    const recipientName = `${payment.recipientFirstName} ${payment.recipientLastName}`.trim();
    if (receiver) {
      await notifyUser({
        userId: receiver.id,
        category: "payments",
        copyKey: "payment.review",
        vars: { reference: payment.uniquePaymentReference, amount: String(payment.paymentAmountUsd) },
        entityType: "PaymentInitiation",
        entityId: payment.id,
        actionUrl: paymentReviewUrl(payment.id),
        actionLabel: "Review",
      }).catch(() => undefined);
    } else if (emailConfigured() && !inDemoWorld()) {
      await sendNotificationEmail({
        to: payment.recipientEmail,
        name: recipientName,
        title: "GBTF payment waiting for your review",
        body: `A GBTF payment ${payment.uniquePaymentReference} of ${payment.paymentAmountUsd} USD is waiting for your review. Create a GBTF account or sign in with ${payment.recipientEmail}, then tap Review and sign the receipt.`,
        language: "en",
        actionUrl: paymentReviewUrl(payment.id),
        actionLabel: "Review",
      }).catch(() => undefined);
    }
    res.status(201).json({ payment: serialize(payment) });
  } catch (error) {
    next(error);
  }
});

paymentsRouter.post("/:id/sign", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        receiverFirstName: z.string().min(1),
        receiverLastName: z.string().min(1),
        receiverSignatureFileId: z.string().min(1),
      })
      .parse(req.body);
    const payment = await prisma.paymentInitiation.findFirst({ where: { id: String(req.params.id), archivedAt: null } });
    if (!payment) throw new AppError(404, "NOT_FOUND", "Payment record not found.");
    const user = await prisma.user.findUnique({ where: { id: req.auth!.sub } });
    const email = user?.email.toLowerCase();
    const allowed = payment.receiverUserId === req.auth!.sub || email === payment.recipientEmail.toLowerCase();
    if (!allowed) throw new AppError(403, "FORBIDDEN", "Only the funds receiver can sign this receipt.");
    if (payment.status === "RECEIVED") throw new AppError(409, "CONFLICT", "This receipt is already signed.");
    const signed = await prisma.paymentInitiation.update({
      where: { id: payment.id },
      data: {
        status: "RECEIVED",
        receiverUserId: req.auth!.sub,
        receiverFirstName: body.receiverFirstName.trim(),
        receiverLastName: body.receiverLastName.trim(),
        receiverSignatureFileId: body.receiverSignatureFileId,
        receiverSignedAt: new Date(),
      },
    });
    const pdf = await buildPaymentReceiptPdf(signed.id);
    let receiptPdfFileId = signed.receiptPdfFileId;
    if (pdf) {
      const stored = await saveUploadedFile({
        originalname: pdf.filename,
        mimetype: "application/pdf",
        size: pdf.buffer.length,
        buffer: pdf.buffer,
      });
      receiptPdfFileId = stored.id;
      await prisma.paymentInitiation.update({ where: { id: signed.id }, data: { receiptPdfFileId } });
    }
    await writeAudit({ userId: req.auth!.sub, action: "payments.sign", entity: "PaymentInitiation", entityId: signed.id });
    if (signed.senderUserId) {
      await notifyUser({
        userId: signed.senderUserId,
        category: "payments",
        copyKey: "payment.received",
        vars: { reference: signed.uniquePaymentReference, name: `${signed.receiverFirstName} ${signed.receiverLastName}` },
        entityType: "PaymentInitiation",
        entityId: signed.id,
      }).catch(() => undefined);
    }
    if (pdf && emailConfigured() && !inDemoWorld()) {
      const sender = signed.senderUserId ? await prisma.user.findUnique({ where: { id: signed.senderUserId } }) : null;
      const senderEmail = sender?.email || signed.managerEmail;
      await sendNotificationEmail({
        to: senderEmail,
        name: `${signed.managerFirstName} ${signed.managerLastName}`,
        title: "GBTF payment receipt signed",
        body: `${signed.receiverFirstName} ${signed.receiverLastName} signed the receipt for payment ${signed.uniquePaymentReference}. The PDF receipt is attached.`,
        language: "en",
        attachments: [{ filename: pdf.filename, content: pdf.buffer, contentType: "application/pdf" }],
      }).catch(() => undefined);
      await sendNotificationEmail({
        to: signed.recipientEmail,
        name: `${signed.recipientFirstName} ${signed.recipientLastName}`,
        title: "Your GBTF payment receipt",
        body: `Your signed receipt for payment ${signed.uniquePaymentReference} is attached. You can also keep a copy in the GBTF App.`,
        language: "en",
        attachments: [{ filename: pdf.filename, content: pdf.buffer, contentType: "application/pdf" }],
      }).catch(() => undefined);
    }
    const admins = await prisma.userRole.findMany({
      where: { role: { code: "super_administrator" } },
      select: { userId: true },
    });
    for (const admin of admins) {
      await notifyUser({
        userId: admin.userId,
        category: "payments",
        copyKey: "payment.admin",
        vars: { reference: signed.uniquePaymentReference },
        entityType: "PaymentInitiation",
        entityId: signed.id,
      }).catch(() => undefined);
    }
    const updated = await prisma.paymentInitiation.findUnique({ where: { id: signed.id } });
    res.json({ payment: serialize(updated!) });
  } catch (error) {
    next(error);
  }
});
