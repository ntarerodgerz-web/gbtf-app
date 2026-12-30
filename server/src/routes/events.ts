import { Router } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { normalizeLanguage } from "../lib/languages.js";
import { localize, withTranslationBudget } from "../lib/translate.js";

const bodySchema = z.object({
  coordinatorFirstName: z.string().trim().min(1),
  coordinatorLastName: z.string().trim().min(1),
  coordinatorEmail: z.string().trim().email(),
  coordinatorPhone: z.string().trim().optional(),
  title: z.string().trim().optional(),
  eventType: z.string().trim().optional(),
  startsAt: z.string().date().optional(),
  endsAt: z.string().date().optional(),
  location: z.string().trim().min(1),
  city: z.string().trim().optional(),
  country: z.string().trim().optional(),
  note: z.string().trim().optional(),
  imageFileId: z.string().uuid().optional(),
});

function notificationText(body: z.infer<typeof bodySchema>) {
  const name = `${body.coordinatorFirstName} ${body.coordinatorLastName}`.trim();
  const eventType = body.eventType || "event";
  const startDate = body.startsAt || "";
  const eventLocation = [body.location, body.city, body.country].filter(Boolean).join(", ");
  const note = body.note || "";
  return `${name} at ${body.coordinatorEmail} has scheduled a GBTF ${eventType} due to ${startDate} held at ${eventLocation}. For more details check the following note ${note} or contact ${name} at ${body.coordinatorEmail}.`;
}

export const eventsRouter = Router();

eventsRouter.use(requireAuth);

eventsRouter.get("/", async (req, res, next) => {
  try {
    const events = await prisma.event.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        id: true,
        title: true,
        eventType: true,
        startsAt: true,
        endsAt: true,
        locationJson: true,
        coordinatorName: true,
        createdAt: true,
      },
    });
    if (!req.query.lang) {
      res.json({ events });
      return;
    }
    const lang = normalizeLanguage(String(req.query.lang));
    const result = await withTranslationBudget(() =>
      Promise.all(events.map(async (event) => ({ ...event, title: event.title ? (await localize("Event", event.id, "title", event.title, "auto", lang)).text : event.title }))),
    );
    res.json({ events: result.value, translationPending: result.pending > 0 });
  } catch (error) {
    next(error);
  }
});

eventsRouter.post("/", async (req: AuthedRequest, res, next) => {
  try {
    const body = bodySchema.parse(req.body);
    const event = await prisma.event.create({
      data: {
        title: body.title,
        eventType: body.eventType,
        startsAt: body.startsAt ? new Date(body.startsAt) : null,
        endsAt: body.endsAt ? new Date(body.endsAt) : null,
        locationJson: {
          location: body.location,
          city: body.city,
          country: body.country,
        } as Prisma.InputJsonValue,
        note: body.note,
        coordinatorName: `${body.coordinatorFirstName} ${body.coordinatorLastName}`.trim(),
        coordinatorEmail: body.coordinatorEmail,
        coordinatorPhone: body.coordinatorPhone,
        notificationText: notificationText(body),
        imageFileId: body.imageFileId,
        published: false,
      },
    });
    res.status(201).json({ id: event.id, notificationText: event.notificationText });
  } catch (error) {
    next(error);
  }
});
