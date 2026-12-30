import { Router } from "express";
import { z } from "zod";
import { Prisma, ReportStatus, ReportType } from "@prisma/client";
import { requireAuth, requirePermission, type AuthedRequest } from "../middleware/auth.js";
import { inDemoWorld, inWorld, isDemoId, prisma } from "../lib/prisma.js";
import { normalizeLanguage } from "../lib/languages.js";
import { detectLanguageSoon, translateShared, withTranslationBudget } from "../lib/translate.js";
import { notifyUser } from "../lib/notify.js";
import { AppError } from "../lib/errors.js";
import { initialSyncStatus, nudgeAutoSync, queueReportPush } from "../lib/jotformSync.js";
import { forgetTotals } from "../lib/reportTotals.js";
import { approveAllBody, approveAllReports, countApprovable, canDecide, countryOf, nativePlace, notifyReviewers, reportScope, reviewDecisions, reviewReport, scopedWhere } from "../lib/reportAccess.js";
import { detailInclude, narrativeKeys } from "../lib/reportFields.js";
import { compileReports, parseCompileQuery } from "../lib/reportCompile.js";
import { compiledFile, deliveryBody, emailCompiled, emailOptions } from "../lib/reportDelivery.js";
import { reportSettings } from "../lib/reportSettings.js";
import { compiledFilename, namingRules, namingSelect, reportPdfName } from "../lib/reportNames.js";
import { importedReports, localizedFields, reportPhotos, sendReportPhoto, summarizeReports, summarySelect, translateReportToEnglish } from "../lib/reportView.js";
import { validFileLink } from "../lib/tokens.js";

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
  location: location.extend({ street: z.string().trim().optional(), city: z.string().trim().optional(), country: z.string().trim().optional() }).optional(),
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

reportsRouter.get("/:id/photos/:fileId", async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const fileId = String(req.params.fileId);
    if (!validFileLink(`/reports/${id}/photos/${fileId}`, req.query.expires, req.query.sig)) {
      throw new AppError(403, "FORBIDDEN", "This photo link has expired. Open the report again.");
    }
    await inWorld(isDemoId(id), () => sendReportPhoto(res, id, fileId));
  } catch (error) {
    next(error);
  }
});

reportsRouter.use(requireAuth);

reportsRouter.get("/mine", requirePermission("reports.submit"), async (req: AuthedRequest, res, next) => {
  try {
    const reports = await prisma.report.findMany({
      where: { userId: req.auth!.sub, deletedAt: null },
      orderBy: { submittedAt: "desc" },
      take: 20,
      select: summarySelect,
    });
    res.json({ reports: await summarizeReports(reports, req.auth!.sub) });
  } catch (error) {
    next(error);
  }
});

async function searchWhere(search: string): Promise<Prisma.ReportWhereInput> {
  const match = { contains: search, mode: "insensitive" as const };
  const needle = search.toLowerCase();
  const imported = [...(await importedReports())].filter(([, item]) => item.searchText.includes(needle)).map(([id]) => id);
  const named = { OR: [{ firstName: match }, { lastName: match }] };
  return {
    OR: [
      { jotformSubmissionId: { in: imported } },
      { otherRoleDescription: match },
      { country: { name: match } },
      { user: { profile: named } },
      { churchPlanterReport: { OR: [...named.OR, { churchName: match }] } },
      { trainerReport: named },
      { nationalReport: named },
      { regionalReport: named },
      { continentalReport: named },
    ],
  };
}

reportsRouter.get("/", async (req: AuthedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const scope = await reportScope(auth);
    if (scope.canViewOthers && !inDemoWorld()) nudgeAutoSync();
    const query = z
      .object({
        view: z.enum(["mine", "team", "waiting"]).optional(),
        status: z.enum(ReportStatus).optional(),
        type: z.enum(ReportType).optional(),
        search: z.string().trim().max(100).optional(),
        page: z.coerce.number().int().min(1).max(1000).default(1),
      })
      .parse(Object.fromEntries(Object.entries(req.query).filter(([, value]) => value !== "")));
    const view = scope.canViewOthers ? (query.view ?? "team") : "mine";
    const others: Prisma.ReportWhereInput = { OR: [{ userId: null }, { userId: { not: auth.sub } }] };
    const filters: Prisma.ReportWhereInput[] = [view === "mine" ? { userId: auth.sub } : others];
    if (view === "waiting") filters.push({ status: { in: ["SUBMITTED", "UNDER_REVIEW"] } });
    if (query.status) filters.push({ status: query.status });
    if (query.type) filters.push({ reportType: query.type });
    if (query.search) filters.push(await searchWhere(query.search));
    const where = scopedWhere(scope, { AND: filters });
    const pageSize = 20;
    const [total, rows, waiting, approvable] = await Promise.all([
      prisma.report.count({ where }),
      prisma.report.findMany({ where, orderBy: [{ submittedAt: "desc" }, { id: "asc" }], skip: (query.page - 1) * pageSize, take: pageSize, select: summarySelect }),
      scope.canViewOthers ? prisma.report.count({ where: scopedWhere(scope, { AND: [others, { status: { in: ["SUBMITTED", "UNDER_REVIEW"] } }] }) }) : 0,
      view === "mine" ? 0 : countApprovable(auth, scope, { AND: filters }),
    ]);
    const { where: _where, ...access } = scope;
    res.json({ access, view, total, waiting, approvable, page: query.page, hasMore: query.page * pageSize < total, reports: await summarizeReports(rows, auth.sub) });
  } catch (error) {
    next(error);
  }
});

reportsRouter.get("/compiled", async (req: AuthedRequest, res, next) => {
  try {
    const settings = await reportSettings();
    const compiled = await compileReports(req.auth!, parseCompileQuery(req.query), settings);
    res.json({ ...compiled, filename: compiledFilename(compiled, settings.naming), email: emailOptions(settings) });
  } catch (error) {
    next(error);
  }
});

reportsRouter.get("/compiled/export/:format", async (req: AuthedRequest, res, next) => {
  try {
    const format = z.enum(["pdf", "csv"]).parse(req.params.format);
    const query = parseCompileQuery(req.query);
    const settings = await reportSettings();
    const compiled = await compileReports(req.auth!, query, settings);
    const file = await compiledFile(compiled, format, settings, query.lang);
    res.setHeader("Content-Type", file.contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(file.content);
  } catch (error) {
    next(error);
  }
});

reportsRouter.post("/compiled/email", async (req: AuthedRequest, res, next) => {
  try {
    const query = parseCompileQuery(req.query);
    const settings = await reportSettings();
    const compiled = await compileReports(req.auth!, query, settings);
    res.json(await emailCompiled(req.auth!, compiled, deliveryBody.parse(req.body), settings, query.lang));
  } catch (error) {
    next(error);
  }
});

reportsRouter.get("/:id", async (req: AuthedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const scope = await reportScope(auth);
    const report = await prisma.report.findFirst({
      where: scopedWhere(scope, { id: String(req.params.id) }),
      select: {
        ...summarySelect,
        ...detailInclude,
        rawJson: true,
        originalLanguage: true,
        country: namingSelect.country,
        attachments: namingSelect.attachments,
        approvals: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!report) throw new AppError(404, "NOT_FOUND", "Report not found.");
    const language = normalizeLanguage(String(req.query.lang ?? "en"));
    const actors = await prisma.user.findMany({
      where: { id: { in: [...new Set(report.approvals.map((item) => item.actorId))] } },
      select: { id: true, profile: { select: { firstName: true, lastName: true } }, roles: { select: { role: { select: { name: true } } } } },
    });
    const byId = new Map(actors.map((actor) => [actor.id, actor]));
    const [[summary], photos, content] = await Promise.all([
      summarizeReports([report], auth.sub),
      reportPhotos(report),
      withTranslationBudget(async () => {
        const [fields, history] = await Promise.all([
          localizedFields(report, language),
          Promise.all(
            report.approvals.map(async (item) => {
              const actor = byId.get(item.actorId);
              return {
                id: item.id,
                decision: item.decision,
                notes: item.notes ? (await translateShared("Report", item.notes, "auto", language)).text : "",
                originalNotes: item.notes ?? "",
                createdAt: item.createdAt,
                reviewer: actor?.profile ? `${actor.profile.firstName} ${actor.profile.lastName}` : "",
                reviewerRole: actor?.roles[0]?.role.name ?? "",
              };
            }),
          ),
        ]);
        return { fields, history };
      }),
    ]);
    res.json({
      report: {
        ...summary,
        ...content.value,
        photos,
        filename: reportPdfName(report, await namingRules()),
        originalLanguage: report.originalLanguage,
        source: report.userId ? "app" : "jotform",
        canReview: canDecide(auth, scope, report),
      },
      translationPending: content.pending > 0,
    });
  } catch (error) {
    next(error);
  }
});

reportsRouter.post("/approve-all", async (req: AuthedRequest, res, next) => {
  try {
    const body = approveAllBody.extend({ search: z.string().trim().max(100).optional() }).parse(req.body);
    const filters: Prisma.ReportWhereInput[] = [{ OR: [{ userId: null }, { userId: { not: req.auth!.sub } }] }];
    if (body.search) filters.push(await searchWhere(body.search));
    const result = await approveAllReports(req.auth!, { AND: filters }, body.expected, body.notes);
    forgetTotals();
    res.json(result);
  } catch (error) {
    next(error);
  }
});

reportsRouter.post("/:id/review", async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ status: z.enum(reviewDecisions), notes: z.string().trim().max(2000).optional() }).parse(req.body);
    if ((body.status === "RETURNED" || body.status === "REJECTED") && !body.notes) {
      throw new AppError(400, "VALIDATION_ERROR", "Add a note so the author knows why.");
    }
    res.json(await reviewReport(req.auth!, String(req.params.id), body.status, body.notes));
  } catch (error) {
    next(error);
  }
});

reportsRouter.post("/", requirePermission("reports.submit"), async (req: AuthedRequest, res, next) => {
  try {
    const chosen = normalizeLanguage(String(req.body?.language ?? req.headers["accept-language"] ?? "en"));
    const { language: _language, ...reportBody } = req.body ?? {};
    const body = bodySchema.parse(reportBody);
    const uploadedIds = [...new Set(attachmentIds.parse(req.body.attachmentFileIds) ?? [])];
    const userId = req.auth!.sub;
    if (uploadedIds.length) {
      const owned = await prisma.uploadedFile.count({ where: { id: { in: uploadedIds }, uploadedById: userId } });
      if (owned !== uploadedIds.length) throw new AppError(400, "VALIDATION_ERROR", "Choose the photos again before submitting.");
    }
    const detail = Object.values(body).find((value) => value && typeof value === "object") as Record<string, unknown> | undefined;
    const narrative =
      body.reportType === "OTHER"
        ? body.otherRoleDescription
        : [...narrativeKeys].map((key) => (typeof detail?.[key] === "string" ? (detail[key] as string) : "")).join("\n").trim();
    const area = (detail?.continentalDivision ?? detail?.areaOfOperation) as string | undefined;
    const [place, syncStatus, language] = await Promise.all([
      nativePlace(userId, countryOf(detail?.location), area, body.reportType),
      inDemoWorld() ? ("NOT_APPLICABLE" as const) : initialSyncStatus(),
      // People often write in a different language from the one chosen for the app.
      narrative.length >= 40 ? detectLanguageSoon(narrative, chosen) : chosen,
    ]);
    const report = await prisma.$transaction(async (tx) => {
      const created = await tx.report.create({
        data: {
          userId,
          ...place,
          reportType: body.reportType as ReportType,
          otherRoleDescription: body.reportType === "OTHER" ? body.otherRoleDescription : null,
          originalLanguage: language,
          translationStatus: language === "en" ? "ORIGINAL" : "PENDING",
          syncStatus,
          statusHistory: { create: { toStatus: "SUBMITTED", actorId: userId } },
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

    if (syncStatus === "PENDING") queueReportPush(report.id);
    if (language !== "en") void translateReportToEnglish(report.id).catch(() => undefined);
    void notifyReviewers(report).catch(() => undefined);

    await notifyUser({
      userId: req.auth!.sub,
      category: "reports",
      copyKey: "report.submitted",
      entityType: "Report",
      entityId: report.id,
    }).catch(() => undefined);

    res.status(201).json({ id: report.id, reportType: report.reportType, status: report.status, syncStatus: report.syncStatus });
  } catch (error) {
    next(error);
  }
});
