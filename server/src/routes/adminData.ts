import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { requireAdminModule } from "../middleware/admin.js";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { dateRange, listQuery, toCsv } from "../lib/query.js";
import { writeAudit } from "../lib/audit.js";

export const adminDataRouter = Router();
adminDataRouter.use(requireAuth, requireAdminModule("data"));

function sendCsv(res: { setHeader: (k: string, v: string) => void; send: (b: string) => void }, filename: string, csv: string) {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(csv);
}

function jotformAnswers(raw: unknown) {
  const source = raw && typeof raw === "object" ? (raw as { answers?: Record<string, { text?: string; name?: string; answer?: unknown; prettyFormat?: string }> }) : {};
  return Object.values(source.answers ?? {}).map((item) => ({
    label: String(item.text || item.name || "").toLowerCase(),
    value:
      typeof item.prettyFormat === "string"
        ? item.prettyFormat
        : typeof item.answer === "string"
          ? item.answer
          : item.answer && typeof item.answer === "object"
            ? Object.values(item.answer as Record<string, unknown>)
                .filter((part) => typeof part === "string" && part.trim())
                .join(" ")
            : "",
  }));
}

function jotformSubmitter(raw: unknown) {
  const answers = jotformAnswers(raw);
  const named = answers.find((item) => /(full name|name|submitted by|first name)/.test(item.label) && item.value);
  const email = answers.find((item) => item.label.includes("email") && item.value);
  return named?.value || email?.value || "";
}

function jotformCountry(raw: unknown) {
  return jotformAnswers(raw).find((item) => item.label.includes("country") && item.value)?.value || "";
}

adminDataRouter.get("/overview", async (_req, res, next) => {
  try {
    const [
      users,
      reports,
      faith,
      contracts,
      travel,
      trainers,
      beneficiaries,
      events,
      forms,
      payments,
      pendingReports,
      pendingContracts,
      pendingTravel,
      recentUsers,
      recentReports,
    ] = await Promise.all([
      prisma.user.count({ where: { deletedAt: null } }),
      prisma.report.count({ where: { deletedAt: null } }),
      prisma.faithAcceptance.count({ where: { archivedAt: null } }),
      prisma.signedContract.count({ where: { archivedAt: null } }),
      prisma.travelFundRequest.count({ where: { archivedAt: null } }),
      prisma.trainer.count({ where: { deletedAt: null } }),
      prisma.phoneBeneficiary.count({ where: { deletedAt: null } }),
      prisma.event.count({ where: { deletedAt: null } }),
      prisma.formSubmission.count({ where: { archivedAt: null } }),
      prisma.paymentInitiation.count({ where: { archivedAt: null } }),
      prisma.report.count({ where: { deletedAt: null, status: { in: ["SUBMITTED", "UNDER_REVIEW"] } } }),
      prisma.signedContract.count({ where: { archivedAt: null, status: "PENDING" } }),
      prisma.travelFundRequest.count({ where: { archivedAt: null, status: { in: ["SUBMITTED", "UNDER_REVIEW"] } } }),
      prisma.user.findMany({ where: { deletedAt: null }, orderBy: { createdAt: "desc" }, take: 6, include: { profile: true } }),
      prisma.report.findMany({ where: { deletedAt: null }, orderBy: { updatedAt: "desc" }, take: 6 }),
    ]);
    const submissions = faith + contracts + travel + trainers + beneficiaries + events + forms + payments;
    res.json({
      users,
      submissions,
      reports,
      formsCompleted: faith + contracts + forms,
      pending: pendingReports + pendingContracts + pendingTravel,
      recentAdded: recentUsers.map((user) => ({
        id: user.id,
        title: `${user.profile?.firstName ?? ""} ${user.profile?.lastName ?? ""}`.trim() || user.email,
        module: "User",
        at: user.createdAt,
      })),
      recentModified: recentReports.map((report) => ({
        id: report.id,
        title: report.reportType,
        module: "Report",
        at: report.updatedAt,
      })),
    });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.get("/users", requireAdminModule("users"), async (req, res, next) => {
  try {
    const query = listQuery(req.query as Record<string, unknown>);
    const where = {
      deletedAt: null,
      ...(query.status ? { status: query.status as "ACTIVE" | "INVITED" | "SUSPENDED" | "DISABLED" } : {}),
      ...(query.search
        ? {
            OR: [
              { email: { contains: query.search, mode: "insensitive" as const } },
              { profile: { firstName: { contains: query.search, mode: "insensitive" as const } } },
              { profile: { lastName: { contains: query.search, mode: "insensitive" as const } } },
              { profile: { phone: { contains: query.search, mode: "insensitive" as const } } },
            ],
          }
        : {}),
      ...(query.country ? { profile: { country: { name: { contains: query.country, mode: "insensitive" as const } } } } : {}),
    };
    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        include: { profile: { include: { country: true } }, roles: { include: { role: true } } },
        orderBy: query.sort === "email" ? { email: query.dir } : { createdAt: query.dir },
        skip: query.skip,
        take: query.pageSize,
      }),
    ]);
    res.json({
      total,
      page: query.page,
      pageSize: query.pageSize,
      records: users.map((user) => ({
        id: user.id,
        name: `${user.profile?.firstName ?? ""} ${user.profile?.lastName ?? ""}`.trim(),
        email: user.email,
        phone: user.profile?.phone ?? "",
        country: user.profile?.country?.name ?? "",
        role: user.roles.map((item) => item.role.code).join(", "),
        status: user.status,
        createdAt: user.createdAt,
      })),
    });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.get("/users/export", requireAdminModule("users"), async (req: AuthedRequest, res, next) => {
  try {
    const users = await prisma.user.findMany({
      where: { deletedAt: null },
      include: { profile: { include: { country: true } }, roles: { include: { role: true } } },
      orderBy: { createdAt: "desc" },
    });
    await writeAudit({ userId: req.auth!.sub, action: "data.users.export", entity: "User" });
    sendCsv(
      res,
      "gbtf-users.csv",
      toCsv(
        ["User ID", "Name", "Email", "Phone", "Country", "Role", "Status", "Date Registered"],
        users.map((user) => [
          user.id,
          `${user.profile?.firstName ?? ""} ${user.profile?.lastName ?? ""}`.trim(),
          user.email,
          user.profile?.phone ?? "",
          user.profile?.country?.name ?? "",
          user.roles.map((item) => item.role.code).join(" "),
          user.status,
          user.createdAt.toISOString(),
        ]),
      ),
    );
  } catch (error) {
    next(error);
  }
});

adminDataRouter.get("/users/:id", requireAdminModule("users"), async (req, res, next) => {
  try {
    const user = await prisma.user.findFirst({
      where: { id: String(req.params.id), deletedAt: null },
      include: {
        profile: { include: { country: true, region: true } },
        roles: { include: { role: true } },
        permissions: { include: { permission: true } },
        reports: { where: { deletedAt: null }, take: 20, orderBy: { submittedAt: "desc" } },
        faithAcceptances: { take: 10, orderBy: { createdAt: "desc" } },
        signedContracts: { take: 10, orderBy: { createdAt: "desc" } },
        travelRequests: { take: 10, orderBy: { createdAt: "desc" } },
      },
    });
    if (!user) throw new AppError(404, "NOT_FOUND", "User not found.");
    res.json({ user });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.put("/users/:id/post-approval", requireAdminModule("users"), async (req: AuthedRequest, res, next) => {
  try {
    if (!req.auth?.roles.includes("super_administrator") && !req.auth?.permissions.includes("platform.manage")) {
      throw new AppError(403, "FORBIDDEN", "Only the Super Admin can authorize post approval.");
    }
    const body = z.object({ allowed: z.boolean() }).parse(req.body);
    const permission = await prisma.permission.upsert({
      where: { code: "posts.approve" },
      update: { name: "Approve public posts" },
      create: { code: "posts.approve", name: "Approve public posts" },
    });
    if (body.allowed) {
      await prisma.userPermission.upsert({
        where: { userId_permissionId: { userId: String(req.params.id), permissionId: permission.id } },
        update: {},
        create: { userId: String(req.params.id), permissionId: permission.id },
      });
    } else {
      await prisma.userPermission.deleteMany({ where: { userId: String(req.params.id), permissionId: permission.id } });
    }
    await writeAudit({ userId: req.auth!.sub, action: "data.users.post_approval", entity: "User", entityId: String(req.params.id) });
    res.json({ ok: true, allowed: body.allowed });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.delete("/users/:id", requireAdminModule("users"), async (req: AuthedRequest, res, next) => {
  try {
    const user = await prisma.user.findFirst({ where: { id: String(req.params.id), deletedAt: null } });
    if (!user) throw new AppError(404, "NOT_FOUND", "User not found.");
    if (user.id === req.auth!.sub) throw new AppError(400, "VALIDATION_ERROR", "You cannot delete your own account.");
    await prisma.user.update({ where: { id: user.id }, data: { deletedAt: new Date(), status: "DISABLED" } });
    await writeAudit({ userId: req.auth!.sub, action: "data.users.delete", entity: "User", entityId: user.id });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.get("/submissions", async (req, res, next) => {
  try {
    const query = listQuery(req.query as Record<string, unknown>);
    const [faith, contracts, travel, trainers, beneficiaries, events, forms, payments, reports, jotformForms, mappings] = await Promise.all([
      prisma.faithAcceptance.findMany({ where: { archivedAt: null }, include: { user: { include: { profile: { include: { country: true } } } } } }),
      prisma.signedContract.findMany({ where: { archivedAt: null }, include: { version: { include: { template: true } }, user: { include: { profile: { include: { country: true } } } } } }),
      prisma.travelFundRequest.findMany({ where: { archivedAt: null } }),
      prisma.trainer.findMany({ where: { deletedAt: null } }),
      prisma.phoneBeneficiary.findMany({ where: { deletedAt: null } }),
      prisma.event.findMany({ where: { deletedAt: null } }),
      prisma.formSubmission.findMany({ where: { archivedAt: null }, include: { form: true } }),
      prisma.paymentInitiation.findMany({ where: { archivedAt: null } }),
      prisma.report.findMany({ where: { deletedAt: null }, select: { jotformSubmissionId: true } }),
      prisma.jotformForm.findMany(),
      prisma.externalRecordMapping.findMany({ where: { provider: "jotform" }, select: { externalId: true } }),
    ]);
    const formTitles = new Map(jotformForms.map((form) => [form.id, form.title]));
    const nativeJotformIds = new Set(
      [
        ...faith.map((item) => item.jotformSubmissionId),
        ...contracts.map((item) => item.jotformSubmissionId),
        ...travel.map((item) => item.jotformSubmissionId),
        ...trainers.map((item) => item.jotformSubmissionId),
        ...beneficiaries.map((item) => item.jotformSubmissionId),
        ...events.map((item) => item.jotformSubmissionId),
        ...reports.map((item) => item.jotformSubmissionId),
        ...mappings.map((item) => item.externalId),
        ...payments.flatMap((item) => {
          const match = String(item.notes || "").match(/Imported from Jotform submission ([A-Za-z0-9]+)/);
          return match ? [match[1]] : [];
        }),
      ].filter((id): id is string => Boolean(id)),
    );
    const jotformSubmissions = await prisma.jotformSubmission.findMany({
      where: { mappingStatus: { not: "ARCHIVED" }, id: { notIn: [...nativeJotformIds] } },
    });
    let records = [
      ...faith.map((item) => ({
        id: item.id,
        formName: "Statement of Faith",
        submittedBy: `${item.firstName} ${item.lastName}`,
        country: item.user?.profile?.country?.name ?? "",
        submittedAt: item.signedAt,
        status: "COMPLETE",
        kind: "faith",
      })),
      ...contracts.map((item) => ({
        id: item.id,
        formName: item.version.template.title,
        submittedBy: `${item.signerFirstName} ${item.signerLastName}`,
        country: item.user?.profile?.country?.name ?? "",
        submittedAt: item.signedAt,
        status: item.status,
        kind: "contract",
      })),
      ...travel.map((item) => ({
        id: item.id,
        formName: "Travel funds request",
        submittedBy: `${item.firstName} ${item.lastName}`,
        country: "",
        submittedAt: item.createdAt,
        status: item.status,
        kind: "travel",
      })),
      ...payments.map((item) => ({
        id: item.id,
        formName: "GBTF Payment Initiation Form",
        submittedBy: `${item.managerFirstName} ${item.managerLastName}`,
        country: item.recipientCountry,
        submittedAt: item.createdAt,
        status: item.status,
        kind: "payment",
      })),
      ...trainers.map((item) => ({
        id: item.id,
        formName: "Trainer details",
        submittedBy: `${item.firstName} ${item.lastName}`,
        country: item.countryName ?? "",
        submittedAt: item.updatedAt,
        status: "SAVED",
        kind: "trainer",
      })),
      ...beneficiaries.map((item) => ({
        id: item.id,
        formName: "Phone beneficiary",
        submittedBy: `${item.coordinatorFirstName} ${item.coordinatorLastName}`,
        country: item.countryName,
        submittedAt: item.createdAt,
        status: "SAVED",
        kind: "beneficiary",
      })),
      ...events.map((item) => ({
        id: item.id,
        formName: "Calendar event",
        submittedBy: item.coordinatorName ?? "",
        country: "",
        submittedAt: item.createdAt,
        status: item.published ? "PUBLISHED" : "SAVED",
        kind: "event",
      })),
      ...forms.map((item) => ({
        id: item.id,
        formName: item.form.title,
        submittedBy: item.userId ?? "",
        country: "",
        submittedAt: item.createdAt,
        status: item.status,
        kind: "form",
        originalLanguage: item.originalLanguage,
        translationStatus: item.translationStatus,
      })),
      ...jotformSubmissions
        .filter((item) => !nativeJotformIds.has(item.id))
        .map((item) => ({
          id: item.id,
          formName: formTitles.get(item.formId) || `Jotform ${item.formId}`,
          submittedBy: jotformSubmitter(item.rawJson),
          country: jotformCountry(item.rawJson),
          submittedAt: item.submittedAt ?? item.importedAt ?? new Date(0),
          status: item.mappingStatus,
          kind: "jotform",
        })),
    ];
    if (query.search) {
      const needle = query.search.toLowerCase();
      records = records.filter((item) => `${item.formName} ${item.submittedBy} ${item.country} ${item.status}`.toLowerCase().includes(needle));
    }
    if (query.status) records = records.filter((item) => item.status === query.status);
    if (query.country) records = records.filter((item) => item.country.toLowerCase().includes(query.country.toLowerCase()));
    records.sort((a, b) => (query.dir === "asc" ? +new Date(a.submittedAt) - +new Date(b.submittedAt) : +new Date(b.submittedAt) - +new Date(a.submittedAt)));
    const total = records.length;
    res.json({ total, page: query.page, pageSize: query.pageSize, records: records.slice(query.skip, query.skip + query.pageSize) });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.get("/submissions/:kind/:id", async (req, res, next) => {
  try {
    const kind = String(req.params.kind);
    const id = String(req.params.id);
    const record =
      kind === "faith"
        ? await prisma.faithAcceptance.findUnique({ where: { id } })
        : kind === "contract"
          ? await prisma.signedContract.findUnique({ where: { id }, include: { version: { include: { template: true } } } })
          : kind === "travel"
            ? await prisma.travelFundRequest.findUnique({ where: { id } })
            : kind === "payment"
              ? await prisma.paymentInitiation.findUnique({ where: { id } })
            : kind === "trainer"
              ? await prisma.trainer.findUnique({ where: { id } })
              : kind === "beneficiary"
                ? await prisma.phoneBeneficiary.findUnique({ where: { id } })
                : kind === "event"
                  ? await prisma.event.findUnique({ where: { id } })
                  : kind === "jotform"
                    ? await prisma.jotformSubmission.findUnique({ where: { id } })
                    : await prisma.formSubmission.findUnique({ where: { id }, include: { form: true } });
    if (!record) throw new AppError(404, "NOT_FOUND", "Submission not found.");
    res.json({ record });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.put("/submissions/:kind/:id", async (req: AuthedRequest, res, next) => {
  try {
    const kind = String(req.params.kind);
    const id = String(req.params.id);
    const body = z.record(z.string(), z.unknown()).parse(req.body);
    if (kind === "faith") {
      await prisma.faithAcceptance.update({
        where: { id },
        data: {
          firstName: typeof body.firstName === "string" ? body.firstName : undefined,
          lastName: typeof body.lastName === "string" ? body.lastName : undefined,
          email: typeof body.email === "string" ? body.email : undefined,
        },
      });
    } else if (kind === "travel") {
      await prisma.travelFundRequest.update({
        where: { id },
        data: {
          firstName: typeof body.firstName === "string" ? body.firstName : undefined,
          lastName: typeof body.lastName === "string" ? body.lastName : undefined,
          additionalComments: typeof body.additionalComments === "string" ? body.additionalComments : undefined,
        },
      });
    } else if (kind === "form") {
      await prisma.formSubmission.update({
        where: { id },
        data: { payload: (body.payload as object) ?? undefined, status: typeof body.status === "string" ? body.status : undefined },
      });
    } else if (kind === "beneficiary") {
      await prisma.phoneBeneficiary.update({
        where: { id },
        data: {
          firstName: typeof body.firstName === "string" ? body.firstName : undefined,
          lastName: typeof body.lastName === "string" ? body.lastName : undefined,
          city: typeof body.city === "string" ? body.city : undefined,
        },
      });
    } else {
      throw new AppError(400, "VALIDATION_ERROR", "This submission type keeps its original signed fields.");
    }
    await writeAudit({ userId: req.auth!.sub, action: "data.submission.update", entity: kind, entityId: id });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.post("/submissions/:kind/:id/archive", async (req: AuthedRequest, res, next) => {
  try {
    const kind = String(req.params.kind);
    const id = String(req.params.id);
    if (kind === "faith") await prisma.faithAcceptance.update({ where: { id }, data: { archivedAt: new Date() } });
    else if (kind === "contract") await prisma.signedContract.update({ where: { id }, data: { archivedAt: new Date() } });
    else if (kind === "travel") await prisma.travelFundRequest.update({ where: { id }, data: { archivedAt: new Date() } });
    else if (kind === "payment") await prisma.paymentInitiation.update({ where: { id }, data: { archivedAt: new Date() } });
    else if (kind === "trainer") await prisma.trainer.update({ where: { id }, data: { deletedAt: new Date() } });
    else if (kind === "beneficiary") await prisma.phoneBeneficiary.update({ where: { id }, data: { deletedAt: new Date() } });
    else if (kind === "event") await prisma.event.update({ where: { id }, data: { deletedAt: new Date() } });
    else if (kind === "jotform") await prisma.jotformSubmission.update({ where: { id }, data: { mappingStatus: "ARCHIVED" } });
    else await prisma.formSubmission.update({ where: { id }, data: { archivedAt: new Date() } });
    await writeAudit({ userId: req.auth!.sub, action: "data.submission.archive", entity: kind, entityId: id });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.get("/reports", requireAdminModule("reports"), async (req, res, next) => {
  try {
    const query = listQuery(req.query as Record<string, unknown>);
    const where = {
      deletedAt: null,
      ...(query.status ? { status: query.status as never } : {}),
      ...(query.search
        ? {
            OR: [
              { otherRoleDescription: { contains: query.search, mode: "insensitive" as const } },
              { churchPlanterReport: { firstName: { contains: query.search, mode: "insensitive" as const } } },
              { churchPlanterReport: { lastName: { contains: query.search, mode: "insensitive" as const } } },
              { trainerReport: { firstName: { contains: query.search, mode: "insensitive" as const } } },
            ],
          }
        : {}),
      ...(dateRange(query.from, query.to) ? { submittedAt: dateRange(query.from, query.to) } : {}),
      ...(query.country ? { country: { name: { contains: query.country, mode: "insensitive" as const } } } : {}),
      ...(String((req.query as Record<string, unknown>).language ?? "").trim()
        ? { originalLanguage: String((req.query as Record<string, unknown>).language).trim() }
        : {}),
    };
    const [total, reports] = await Promise.all([
      prisma.report.count({ where }),
      prisma.report.findMany({
        where,
        include: {
          user: { include: { profile: { include: { country: true } } } },
          country: true,
          reportingPeriod: true,
          churchPlanterReport: true,
          trainerReport: true,
          nationalReport: true,
          regionalReport: true,
          continentalReport: true,
        },
        orderBy: { submittedAt: query.dir },
        skip: query.skip,
        take: query.pageSize,
      }),
    ]);
    res.json({
      total,
      page: query.page,
      pageSize: query.pageSize,
      records: reports.map((item) => {
        const detail = item.churchPlanterReport ?? item.trainerReport ?? item.nationalReport ?? item.regionalReport ?? item.continentalReport;
        const name = detail && "firstName" in detail ? `${detail.firstName} ${detail.lastName}` : item.user?.profile ? `${item.user.profile.firstName} ${item.user.profile.lastName}` : "";
        return {
          id: item.id,
          title: item.reportType.replaceAll("_", " "),
          submittedBy: name || jotformSubmitter(item.rawJson),
          country: item.country?.name ?? item.user?.profile?.country?.name ?? jotformCountry(item.rawJson),
          period: item.reportingPeriod
            ? `${item.reportingPeriod.kind} ${item.reportingPeriod.year}${item.reportingPeriod.quarter ? ` Q${item.reportingPeriod.quarter}` : ""}${item.reportingPeriod.month ? ` M${item.reportingPeriod.month}` : ""}`
            : "",
          submittedAt: item.submittedAt,
          status: item.status,
          originalLanguage: item.originalLanguage,
          translationStatus: item.translationStatus,
        };
      }),
    });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.get("/reports/export", requireAdminModule("reports"), async (req: AuthedRequest, res, next) => {
  try {
    const reports = await prisma.report.findMany({
      where: { deletedAt: null },
      include: { country: true, churchPlanterReport: true, trainerReport: true, nationalReport: true, regionalReport: true, continentalReport: true },
      orderBy: { submittedAt: "desc" },
    });
    await writeAudit({ userId: req.auth!.sub, action: "data.reports.export", entity: "Report" });
    sendCsv(
      res,
      "gbtf-reports.csv",
      toCsv(
        ["Report ID", "Report Title", "Submitted By", "Country", "Date Submitted", "Status"],
        reports.map((item) => {
          const detail = item.churchPlanterReport ?? item.trainerReport ?? item.nationalReport ?? item.regionalReport ?? item.continentalReport;
          const name = detail && "firstName" in detail ? `${detail.firstName} ${detail.lastName}` : "";
          return [item.id, item.reportType, name, item.country?.name ?? "", item.submittedAt.toISOString(), item.status];
        }),
      ),
    );
  } catch (error) {
    next(error);
  }
});

adminDataRouter.get("/reports/:id", requireAdminModule("reports"), async (req, res, next) => {
  try {
    const report = await prisma.report.findFirst({
      where: { id: String(req.params.id), deletedAt: null },
      include: {
        user: { select: { email: true } },
        churchPlanterReport: true,
        trainerReport: true,
        nationalReport: true,
        regionalReport: true,
        continentalReport: true,
        attachments: true,
      },
    });
    if (!report) throw new AppError(404, "NOT_FOUND", "Report not found.");
    res.json({
      report,
      originalLanguage: report.originalLanguage,
      translationStatus: report.translationStatus,
      translatedAt: report.translatedAt,
      original: {
        reportType: report.reportType,
        otherRoleDescription: report.otherRoleDescription,
        churchPlanterReport: report.churchPlanterReport,
        trainerReport: report.trainerReport,
        nationalReport: report.nationalReport,
        regionalReport: report.regionalReport,
        continentalReport: report.continentalReport,
        jotformAnswers: jotformAnswers(report.rawJson),
        rawJson: report.rawJson,
      },
      english: report.translatedJson ?? {
        reportType: report.reportType,
        otherRoleDescription: report.otherRoleDescription,
        churchPlanterReport: report.churchPlanterReport,
        trainerReport: report.trainerReport,
        nationalReport: report.nationalReport,
        regionalReport: report.regionalReport,
        continentalReport: report.continentalReport,
        jotformAnswers: jotformAnswers(report.rawJson),
        rawJson: report.rawJson,
      },
    });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.get("/conversations", async (_req, res, next) => {
  try {
    const conversations = await prisma.conversation.findMany({
      orderBy: { updatedAt: "desc" },
      include: { posts: { orderBy: { createdAt: "asc" } } },
    });
    res.json({ conversations });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.put("/reports/:id", requireAdminModule("reports"), async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ otherRoleDescription: z.string().optional(), status: z.enum(["SUBMITTED", "UNDER_REVIEW", "APPROVED", "REJECTED", "RETURNED"]).optional() }).parse(req.body);
    const report = await prisma.report.update({
      where: { id: String(req.params.id) },
      data: { otherRoleDescription: body.otherRoleDescription, status: body.status },
    });
    await writeAudit({ userId: req.auth!.sub, action: "data.report.update", entity: "Report", entityId: report.id });
    res.json({ report });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.post("/reports/:id/archive", requireAdminModule("reports"), async (req: AuthedRequest, res, next) => {
  try {
    await prisma.report.update({ where: { id: String(req.params.id) }, data: { deletedAt: new Date() } });
    await writeAudit({ userId: req.auth!.sub, action: "data.report.archive", entity: "Report", entityId: String(req.params.id) });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.get("/documents", async (req, res, next) => {
  try {
    const query = listQuery(req.query as Record<string, unknown>);
    const where = {
      archivedAt: null,
      mimeType: { not: "application/json" },
      ...(query.search
        ? {
            OR: [
              { originalName: { contains: query.search, mode: "insensitive" as const } },
              { title: { contains: query.search, mode: "insensitive" as const } },
              { category: { contains: query.search, mode: "insensitive" as const } },
            ],
          }
        : {}),
      ...(query.status ? { category: query.status } : {}),
    };
    const [total, files] = await Promise.all([
      prisma.uploadedFile.count({ where }),
      prisma.uploadedFile.findMany({ where, orderBy: { createdAt: query.dir }, skip: query.skip, take: query.pageSize }),
    ]);
    res.json({
      total,
      page: query.page,
      pageSize: query.pageSize,
      records: files.map((file) => ({
        id: file.id,
        name: file.title || file.originalName,
        category: file.category ?? "Uncategorised",
        uploadedBy: file.uploadedById ?? "",
        uploadedAt: file.createdAt,
        fileType: file.mimeType,
      })),
    });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.put("/documents/:id", async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ title: z.string().trim().optional(), category: z.string().trim().optional() }).parse(req.body);
    const file = await prisma.uploadedFile.update({ where: { id: String(req.params.id) }, data: body });
    await writeAudit({ userId: req.auth!.sub, action: "data.document.update", entity: "UploadedFile", entityId: file.id });
    res.json({ file });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.post("/documents/:id/archive", async (req: AuthedRequest, res, next) => {
  try {
    await prisma.uploadedFile.update({ where: { id: String(req.params.id) }, data: { archivedAt: new Date() } });
    await writeAudit({ userId: req.auth!.sub, action: "data.document.archive", entity: "UploadedFile", entityId: String(req.params.id) });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.get("/posts", async (req, res, next) => {
  try {
    const query = listQuery(req.query as Record<string, unknown>);
    const where = {
      ...(query.status === "ARCHIVED" ? { archivedAt: { not: null } } : { archivedAt: null }),
      ...(query.status && query.status !== "ARCHIVED" ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: "insensitive" as const } },
              { body: { contains: query.search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };
    const [total, posts] = await Promise.all([
      prisma.announcement.count({ where }),
      prisma.announcement.findMany({ where, orderBy: { updatedAt: query.dir }, skip: query.skip, take: query.pageSize }),
    ]);
    res.json({
      total,
      page: query.page,
      pageSize: query.pageSize,
      records: posts.map((post) => ({
        id: post.id,
        title: post.title,
        contentType: post.contentType,
        createdBy: post.createdById ?? "",
        publishedAt: post.publishedAt,
        status: post.status,
      })),
    });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.get("/audit", requireAdminModule("audit"), async (req, res, next) => {
  try {
    const query = listQuery(req.query as Record<string, unknown>);
    const where = {
      ...(query.search
        ? {
            OR: [
              { action: { contains: query.search, mode: "insensitive" as const } },
              { entity: { contains: query.search, mode: "insensitive" as const } },
            ],
          }
        : {}),
      ...(dateRange(query.from, query.to) ? { createdAt: dateRange(query.from, query.to) } : {}),
    };
    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        include: { user: { select: { email: true } } },
        orderBy: { createdAt: query.dir },
        skip: query.skip,
        take: query.pageSize,
      }),
    ]);
    res.json({
      total,
      page: query.page,
      pageSize: query.pageSize,
      records: logs.map((log) => ({
        id: log.id,
        administrator: log.user?.email ?? "",
        action: log.action,
        module: log.entity ?? log.action.split(".")[0],
        date: log.createdAt.toISOString().slice(0, 10),
        time: log.createdAt.toISOString().slice(11, 19),
      })),
    });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.post("/share", async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ module: z.string(), id: z.string(), summary: z.string() }).parse(req.body);
    await writeAudit({
      userId: req.auth!.sub,
      action: "data.share",
      entity: body.module,
      entityId: body.id,
      details: { summary: body.summary },
    });
    res.json({ ok: true, summary: body.summary });
  } catch (error) {
    next(error);
  }
});
