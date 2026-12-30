import { Router } from "express";
import { z } from "zod";
import { Prisma, ReportType } from "@prisma/client";
import { requireAuth, requirePermission, type AuthedRequest } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { normalizeLanguage } from "../lib/languages.js";
import { translateObjectStrings } from "../lib/translate.js";
import { notifyUser } from "../lib/notify.js";

const division = z.enum(["East Africa", "West Africa", "Southern Africa", "Northern Africa", "Central Africa"]);
const quarter = z.enum(["Q1", "Q2", "Q3", "Q4"]);
const location = z.object({
  street: z.string().trim().min(1),
  line2: z.string().trim().optional(),
  cell: z.string().trim().optional(),
  subcounty: z.string().trim().optional(),
  city: z.string().trim().min(1),
  state: z.string().trim().optional(),
  postal: z.string().trim().optional(),
  country: z.string().trim().min(1),
});

const churchPlanter = z.object({
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  email: z.string().trim().email().optional().or(z.literal("")),
  phone: z.string().trim().min(1),
  churchName: z.string().trim().min(1),
  location,
  continentalDivision: division,
  reportedOn: z.string().date(),
  peopleSaved: z.number().int().min(0),
  peopleBaptized: z.number().int().min(0),
  activities: z.string().trim().min(1),
  testimony: z.string().trim().optional(),
  prayerRequest: z.string().trim().optional(),
});

const person = z.object({
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  email: z.string().trim().email().optional().or(z.literal("")),
  phone: z.string().trim().optional(),
  quarter: quarter.optional(),
  year: z.string().trim().optional(),
  location: location.optional(),
  coursesCovered: z.string().trim().optional(),
  courseCount: z.number().int().min(0).optional(),
  studentCount: z.number().int().min(0).optional(),
});

const ministryCounts = z.object({
  salvations: z.number().int().min(0).optional(),
  baptisms: z.number().int().min(0).optional(),
  newTrainers: z.number().int().min(0).optional(),
  totalTrainers: z.number().int().min(0).optional(),
  newChurchesPlanters: z.number().int().min(0).optional(),
});

const bodySchema = z.discriminatedUnion("reportType", [
  z.object({ reportType: z.literal("CHURCH_PLANTER_MONTHLY"), churchPlanter }),
  z.object({
    reportType: z.literal("TRAINER_QUARTERLY"),
    trainer: person.extend({ trainingDate: z.string().date().optional() }),
  }),
  z.object({
    reportType: z.literal("NATIONAL_COORDINATOR"),
    national: person.merge(ministryCounts).extend({
      totalChurchesPlanters: z.number().int().min(0).optional(),
    }),
  }),
  z.object({
    reportType: z.literal("REGIONAL_DIRECTOR"),
    regional: person.merge(ministryCounts).extend({
      areaOfOperation: z.string().trim().optional(),
      churchPlanterCount: z.number().int().min(0).optional(),
      nationalCoordinatorCount: z.number().int().min(0).optional(),
    }),
  }),
  z.object({
    reportType: z.literal("CONTINENTAL_DIRECTOR"),
    continental: person.merge(ministryCounts).extend({
      areaOfOperation: z.string().trim().optional(),
      churchPlanterCount: z.number().int().min(0).optional(),
      nationalCoordinatorCount: z.number().int().min(0).optional(),
    }),
  }),
  z.object({
    reportType: z.literal("OTHER"),
    otherRoleDescription: z.string().trim().min(1),
  }),
]);

const attachmentIds = z.array(z.string().uuid()).max(3).optional();

function cleanEmail(email?: string) {
  return email ? email : null;
}

export const reportsRouter = Router();

reportsRouter.use(requireAuth);

reportsRouter.get("/mine", requirePermission("reports.submit"), async (req: AuthedRequest, res, next) => {
  try {
    const reports = await prisma.report.findMany({
      where: { userId: req.auth!.sub, deletedAt: null },
      orderBy: { submittedAt: "desc" },
      take: 20,
      select: { id: true, reportType: true, status: true, submittedAt: true, otherRoleDescription: true },
    });
    res.json({ reports });
  } catch (error) {
    next(error);
  }
});

reportsRouter.post("/", requirePermission("reports.submit"), async (req: AuthedRequest, res, next) => {
  try {
    const language = normalizeLanguage(String(req.body.language ?? req.headers["accept-language"] ?? "en"));
    const { language: _language, ...reportBody } = req.body ?? {};
    const body = bodySchema.parse(reportBody);
    const uploadedIds = attachmentIds.parse(req.body.attachmentFileIds) ?? [];
    const report = await prisma.$transaction(async (tx) => {
      const created = await tx.report.create({
        data: {
          userId: req.auth!.sub,
          reportType: body.reportType as ReportType,
          otherRoleDescription: body.reportType === "OTHER" ? body.otherRoleDescription : null,
          originalLanguage: language,
          syncStatus: "LOCAL_ONLY",
        },
      });

      if (body.reportType === "CHURCH_PLANTER_MONTHLY") {
        const item = body.churchPlanter;
        await tx.churchPlanterReport.create({
          data: {
            reportId: created.id,
            firstName: item.firstName,
            lastName: item.lastName,
            email: cleanEmail(item.email),
            phone: item.phone,
            churchName: item.churchName,
            locationJson: item.location as Prisma.InputJsonValue,
            continentalDivision: item.continentalDivision,
            reportedOn: new Date(item.reportedOn),
            peopleSaved: item.peopleSaved,
            peopleBaptized: item.peopleBaptized,
            activities: item.activities,
            testimony: item.testimony,
            prayerRequest: item.prayerRequest,
          },
        });
      }

      if (body.reportType === "TRAINER_QUARTERLY") {
        const item = body.trainer;
        await tx.trainerReport.create({
          data: {
            reportId: created.id,
            firstName: item.firstName,
            lastName: item.lastName,
            email: cleanEmail(item.email),
            phone: item.phone,
            quarter: item.quarter,
            year: item.year,
            locationJson: item.location as Prisma.InputJsonValue | undefined,
            trainingDate: item.trainingDate ? new Date(item.trainingDate) : undefined,
            coursesCovered: item.coursesCovered,
            courseCount: item.courseCount,
            studentCount: item.studentCount,
          },
        });
      }

      if (body.reportType === "NATIONAL_COORDINATOR") {
        const item = body.national;
        await tx.nationalCoordinatorReport.create({
          data: {
            reportId: created.id,
            firstName: item.firstName,
            lastName: item.lastName,
            email: cleanEmail(item.email),
            phone: item.phone,
            quarter: item.quarter,
            year: item.year,
            locationJson: item.location as Prisma.InputJsonValue | undefined,
            salvations: item.salvations,
            baptisms: item.baptisms,
            newTrainers: item.newTrainers,
            totalTrainers: item.totalTrainers,
            newChurchesPlanters: item.newChurchesPlanters,
            totalChurchesPlanters: item.totalChurchesPlanters,
            coursesCovered: item.coursesCovered,
            courseCount: item.courseCount,
            studentCount: item.studentCount,
          },
        });
      }

      if (body.reportType === "REGIONAL_DIRECTOR") {
        const item = body.regional;
        await tx.regionalDirectorReport.create({
          data: {
            reportId: created.id,
            firstName: item.firstName,
            lastName: item.lastName,
            email: cleanEmail(item.email),
            phone: item.phone,
            quarter: item.quarter,
            year: item.year,
            addressJson: item.location as Prisma.InputJsonValue | undefined,
            areaOfOperation: item.areaOfOperation,
            salvations: item.salvations,
            baptisms: item.baptisms,
            newTrainers: item.newTrainers,
            totalTrainers: item.totalTrainers,
            newChurchesPlanters: item.newChurchesPlanters,
            churchPlanterCount: item.churchPlanterCount,
            nationalCoordinatorCount: item.nationalCoordinatorCount,
            coursesCovered: item.coursesCovered,
            courseCount: item.courseCount,
            studentCount: item.studentCount,
          },
        });
      }

      if (body.reportType === "CONTINENTAL_DIRECTOR") {
        const item = body.continental;
        await tx.continentalDirectorReport.create({
          data: {
            reportId: created.id,
            firstName: item.firstName,
            lastName: item.lastName,
            email: cleanEmail(item.email),
            phone: item.phone,
            quarter: item.quarter,
            year: item.year,
            addressJson: item.location as Prisma.InputJsonValue | undefined,
            areaOfOperation: item.areaOfOperation,
            salvations: item.salvations,
            baptisms: item.baptisms,
            newTrainers: item.newTrainers,
            totalTrainers: item.totalTrainers,
            newChurchesPlanters: item.newChurchesPlanters,
            churchPlanterCount: item.churchPlanterCount,
            nationalCoordinatorCount: item.nationalCoordinatorCount,
            coursesCovered: item.coursesCovered,
            courseCount: item.courseCount,
            studentCount: item.studentCount,
          },
        });
      }

      if (uploadedIds.length) {
        await tx.reportAttachment.createMany({
          data: uploadedIds.map((fileId) => ({ reportId: created.id, fileId })),
        });
      }

      return created;
    });

    if (language !== "en") {
      translateObjectStrings(req.body, language, "en")
        .then((translated) =>
          prisma.report.update({
            where: { id: report.id },
            data: { translatedJson: translated as Prisma.InputJsonValue, translationStatus: "COMPLETE", translatedAt: new Date() },
          }),
        )
        .catch(() =>
          prisma.report.update({
            where: { id: report.id },
            data: { translationStatus: "FAILED" },
          }),
        );
    } else {
      await prisma.report.update({
        where: { id: report.id },
        data: { translationStatus: "ORIGINAL", translatedJson: req.body as Prisma.InputJsonValue, translatedAt: new Date() },
      });
    }

    await notifyUser({
      userId: req.auth!.sub,
      category: "reports",
      copyKey: "report.submitted",
      entityType: "Report",
      entityId: report.id,
    }).catch(() => undefined);

    res.status(201).json({ id: report.id, reportType: report.reportType, status: report.status });
  } catch (error) {
    next(error);
  }
});
