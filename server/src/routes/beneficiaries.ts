import { Router } from "express";
import { z } from "zod";
import { requireAuth, requirePermission, type AuthedRequest } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";

const bodySchema = z.object({
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  email: z.string().trim().email().optional().or(z.literal("")),
  ministryName: z.string().trim().min(1),
  whatsapp: z.string().trim().min(1),
  alternatePhone: z.string().trim().min(1),
  city: z.string().trim().min(1),
  countryName: z.string().trim().min(1),
  coordinatorFirstName: z.string().trim().min(1),
  coordinatorLastName: z.string().trim().min(1),
  coordinatorWhatsapp: z.string().trim().min(1),
  coordinatorAlternatePhone: z.string().trim().min(1),
  coordinatorEmail: z.string().trim().email(),
});

export const beneficiariesRouter = Router();

beneficiariesRouter.use(requireAuth);

beneficiariesRouter.get("/", requirePermission("beneficiaries.submit"), async (_req, res, next) => {
  try {
    const beneficiaries = await prisma.phoneBeneficiary.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    res.json({ beneficiaries });
  } catch (error) {
    next(error);
  }
});

beneficiariesRouter.post("/", requirePermission("beneficiaries.submit"), async (req: AuthedRequest, res, next) => {
  try {
    const body = bodySchema.parse(req.body);
    const beneficiary = await prisma.phoneBeneficiary.create({
      data: {
        ...body,
        email: body.email ? body.email : null,
        rawJson: { submittedBy: req.auth!.sub },
      },
    });
    res.status(201).json({ id: beneficiary.id });
  } catch (error) {
    next(error);
  }
});
