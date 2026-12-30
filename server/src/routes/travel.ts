import { Router } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { requireAuth, requirePermission, type AuthedRequest } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { notifyUser } from "../lib/notify.js";

const yesNo = z.boolean();
const money = z.coerce.number().min(0);

const bodySchema = z.object({
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  email: z.string().trim().email(),
  phone: z.string().trim().min(1),
  classHostName: z.string().trim().min(1),
  milesFromHome: z.coerce.number().min(0),
  announced90Days: yesNo,
  completedIn3Days: yesNo,
  trainingStart: z.string().date(),
  trainingFinish: z.string().date(),
  hostCollectsFees: yesNo,
  travelMethod: z.enum(["Motorcycle", "Bus", "Other"]),
  otherTravelMethod: z.string().trim().optional(),
  motorcycleGasCost: money.optional(),
  busTicketCost: money.optional(),
  location: z.object({
    city: z.string().trim().min(1),
    country: z.string().trim().min(1),
  }),
  totalTravelCost: money.optional(),
  stayingAtHotel: yesNo,
  hotelDays: z.coerce.number().int().min(0).optional(),
  sleepLocation: z.enum(["Host's residence", "Training site", "Hotel", "Other"]),
  otherSleepLocation: z.string().trim().optional(),
  hotelCostPerNight: money.optional(),
  additionalComments: z.string().trim().min(1),
});

function moneyValue(value: number) {
  return new Prisma.Decimal(value.toFixed(2));
}

export function calculateTravelTotals(input: z.infer<typeof bodySchema>) {
  const hotelDays = input.stayingAtHotel ? (input.hotelDays ?? 0) : 0;
  let totalTravelCost = input.totalTravelCost ?? 0;
  if (input.travelMethod === "Motorcycle") totalTravelCost = input.motorcycleGasCost ?? 0;
  if (input.travelMethod === "Bus") totalTravelCost = input.busTicketCost ?? 0;
  const mealAllowance = input.stayingAtHotel ? 10 * hotelDays : 0;
  const totalLodgingCost =
    input.sleepLocation === "Hotel" ? (input.hotelCostPerNight ?? 0) * hotelDays : 0;
  return {
    hotelDays: input.stayingAtHotel ? hotelDays : null,
    totalTravelCost,
    mealAllowance: input.stayingAtHotel ? mealAllowance : null,
    totalLodgingCost: input.sleepLocation === "Hotel" ? totalLodgingCost : null,
    totalFundsRequested: totalTravelCost + mealAllowance + totalLodgingCost,
  };
}

export const travelRouter = Router();

travelRouter.use(requireAuth);

travelRouter.get("/mine", requirePermission("travel.submit"), async (req: AuthedRequest, res, next) => {
  try {
    const requests = await prisma.travelFundRequest.findMany({
      where: { userId: req.auth!.sub },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        status: true,
        classHostName: true,
        trainingStart: true,
        totalFundsRequested: true,
        createdAt: true,
      },
    });
    res.json({ requests });
  } catch (error) {
    next(error);
  }
});

travelRouter.post("/", requirePermission("travel.submit"), async (req: AuthedRequest, res, next) => {
  try {
    const body = bodySchema.parse(req.body);
    if (body.travelMethod === "Motorcycle" && body.motorcycleGasCost == null) {
      res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Enter the estimated gas costs." } });
      return;
    }
    if (body.travelMethod === "Bus" && body.busTicketCost == null) {
      res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Enter the round-trip ticket costs." } });
      return;
    }
    if (body.travelMethod === "Other" && !body.otherTravelMethod) {
      res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Describe the other travel method." } });
      return;
    }
    if (body.stayingAtHotel && (body.hotelDays == null || body.hotelDays < 1)) {
      res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Enter the number of hotel days." } });
      return;
    }
    if (body.sleepLocation === "Hotel" && body.hotelCostPerNight == null) {
      res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Enter the hotel cost per night." } });
      return;
    }
    if (body.sleepLocation === "Other" && !body.otherSleepLocation) {
      res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Describe where you will sleep." } });
      return;
    }

    const totals = calculateTravelTotals(body);
    const created = await prisma.travelFundRequest.create({
      data: {
        userId: req.auth!.sub,
        firstName: body.firstName,
        lastName: body.lastName,
        email: body.email,
        phone: body.phone,
        classHostName: body.classHostName,
        milesFromHome: moneyValue(body.milesFromHome),
        announced90Days: body.announced90Days,
        completedIn3Days: body.completedIn3Days,
        trainingStart: new Date(body.trainingStart),
        trainingFinish: new Date(body.trainingFinish),
        hostCollectsFees: body.hostCollectsFees,
        travelMethod: body.travelMethod === "Other" ? `Other: ${body.otherTravelMethod}` : body.travelMethod,
        motorcycleGasCost: body.motorcycleGasCost != null ? moneyValue(body.motorcycleGasCost) : null,
        busTicketCost: body.busTicketCost != null ? moneyValue(body.busTicketCost) : null,
        locationJson: body.location as Prisma.InputJsonValue,
        totalTravelCost: moneyValue(totals.totalTravelCost),
        stayingAtHotel: body.stayingAtHotel,
        hotelDays: totals.hotelDays,
        mealAllowance: totals.mealAllowance != null ? moneyValue(totals.mealAllowance) : null,
        sleepLocation: body.sleepLocation === "Other" ? `Other: ${body.otherSleepLocation}` : body.sleepLocation,
        hotelCostPerNight: body.hotelCostPerNight != null ? moneyValue(body.hotelCostPerNight) : null,
        totalLodgingCost: totals.totalLodgingCost != null ? moneyValue(totals.totalLodgingCost) : null,
        totalFundsRequested: moneyValue(totals.totalFundsRequested),
        additionalComments: body.additionalComments,
      },
    });

    await notifyUser({
      userId: req.auth!.sub,
      category: "travel",
      copyKey: "travel.submitted",
      entityType: "TravelFundRequest",
      entityId: created.id,
    }).catch(() => undefined);

    res.status(201).json({
      id: created.id,
      status: created.status,
      totalTravelCost: totals.totalTravelCost,
      mealAllowance: totals.mealAllowance,
      totalLodgingCost: totals.totalLodgingCost,
      totalFundsRequested: totals.totalFundsRequested,
    });
  } catch (error) {
    next(error);
  }
});
