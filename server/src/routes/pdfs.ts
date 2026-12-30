import { Router } from "express";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { canCountersign } from "../lib/representatives.js";
import { buildContractPdf, buildFaithPdf, buildPaymentReceiptPdf, buildReportPdf } from "../lib/pdf.js";

export const pdfsRouter = Router();

pdfsRouter.use(requireAuth);

function sendPdf(res: { setHeader: (name: string, value: string) => void; send: (body: Buffer) => void }, file: { buffer: Buffer; filename: string }) {
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
  res.send(file.buffer);
}

pdfsRouter.get("/reports/:id", async (req: AuthedRequest, res, next) => {
  try {
    const report = await prisma.report.findFirst({ where: { id: String(req.params.id), deletedAt: null } });
    if (!report) throw new AppError(404, "NOT_FOUND", "Report not found.");
    const admin = req.auth!.roles.includes("super_administrator") || req.auth!.permissions.includes("reports.view_scope");
    if (report.userId !== req.auth!.sub && !admin) {
      throw new AppError(403, "FORBIDDEN", "You do not have permission to do that.");
    }
    const file = await buildReportPdf(report.id);
    if (!file) throw new AppError(404, "NOT_FOUND", "Report not found.");
    sendPdf(res, file);
  } catch (error) {
    next(error);
  }
});

pdfsRouter.get("/contracts/:id", async (req: AuthedRequest, res, next) => {
  try {
    const signed = await prisma.signedContract.findUnique({ where: { id: String(req.params.id) } });
    if (!signed) throw new AppError(404, "NOT_FOUND", "Contract not found.");
    const admin = req.auth!.roles.includes("super_administrator") || canCountersign(req.auth!.roles);
    if (signed.userId !== req.auth!.sub && !admin) {
      throw new AppError(403, "FORBIDDEN", "You do not have permission to do that.");
    }
    const file = await buildContractPdf(signed.id);
    if (!file) throw new AppError(404, "NOT_FOUND", "Contract not found.");
    sendPdf(res, file);
  } catch (error) {
    next(error);
  }
});

pdfsRouter.get("/payments/:id", async (req: AuthedRequest, res, next) => {
  try {
    const payment = await prisma.paymentInitiation.findFirst({ where: { id: String(req.params.id), archivedAt: null } });
    if (!payment) throw new AppError(404, "NOT_FOUND", "Payment record not found.");
    const user = await prisma.user.findUnique({ where: { id: req.auth!.sub } });
    const email = user?.email.toLowerCase();
    const admin = req.auth!.roles.includes("super_administrator") || req.auth!.permissions.includes("admin.data");
    const allowed =
      admin ||
      payment.senderUserId === req.auth!.sub ||
      payment.receiverUserId === req.auth!.sub ||
      email === payment.recipientEmail.toLowerCase() ||
      email === payment.managerEmail.toLowerCase();
    if (!allowed) throw new AppError(403, "FORBIDDEN", "You do not have permission to do that.");
    if (payment.status !== "RECEIVED") throw new AppError(409, "CONFLICT", "The receipt PDF is available after the funds receiver signs.");
    const file = await buildPaymentReceiptPdf(payment.id);
    if (!file) throw new AppError(404, "NOT_FOUND", "Payment record not found.");
    sendPdf(res, file);
  } catch (error) {
    next(error);
  }
});

pdfsRouter.get("/faith/:id", async (req: AuthedRequest, res, next) => {
  try {
    const acceptance = await prisma.faithAcceptance.findUnique({ where: { id: String(req.params.id) } });
    if (!acceptance) throw new AppError(404, "NOT_FOUND", "Statement of Faith record not found.");
    const admin = req.auth!.roles.includes("super_administrator");
    if (acceptance.userId !== req.auth!.sub && !admin) {
      throw new AppError(403, "FORBIDDEN", "You do not have permission to do that.");
    }
    const file = await buildFaithPdf(acceptance.id);
    if (!file) throw new AppError(404, "NOT_FOUND", "Statement of Faith record not found.");
    sendPdf(res, file);
  } catch (error) {
    next(error);
  }
});
