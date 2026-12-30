import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";

const bodySchema = z.object({
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  email: z.string().trim().email(),
  phone: z.string().trim().min(1),
  streetAddress: z.string().trim().min(1),
  cellDivision: z.string().trim().min(1),
  cityDistrict: z.string().trim().min(1),
  regionName: z.string().trim().min(1),
  postalCode: z.string().trim().optional(),
  countryName: z.string().trim().min(1),
  additionalResponsibility: z.string().trim().min(1),
  areaOfOperation: z.string().trim().min(1),
  notes: z.string().trim().optional(),
  photoFileId: z.string().uuid().optional(),
  familyPhotoFileId: z.string().uuid().optional(),
});

export const trainersRouter = Router();

trainersRouter.use(requireAuth);

trainersRouter.get("/me", async (req: AuthedRequest, res, next) => {
  try {
    const trainer = await prisma.trainer.findUnique({ where: { userId: req.auth!.sub } });
    res.json({ trainer });
  } catch (error) {
    next(error);
  }
});

trainersRouter.put("/me", async (req: AuthedRequest, res, next) => {
  try {
    const body = bodySchema.parse(req.body);
    const trainer = await prisma.trainer.upsert({
      where: { userId: req.auth!.sub },
      update: body,
      create: { ...body, userId: req.auth!.sub },
    });
    res.json({ trainer });
  } catch (error) {
    next(error);
  }
});
