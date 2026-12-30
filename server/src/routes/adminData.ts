import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { requireAdminModule } from "../middleware/admin.js";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { dateRange, listQuery, toCsv } from "../lib/query.js";
import { writeAudit } from "../lib/audit.js";
import { jotformAnswers, jotformCountry, jotformStatus, jotformSubmitter } from "../lib/jotformAnswers.js";
import { publicAnswers, storedSubmissions, unlinkedSubmissions, type StoredSubmission } from "../lib/jotformStore.js";
import { adminJotformRouter } from "./adminJotform.js";
import { approveAllBody, approveAllReports, countApprovable, canDecide, hasFullDataAccess, isPlatformAdmin, reportScope, reviewReport, scopedWhere } from "../lib/reportAccess.js";
import { reportFields } from "../lib/reportFields.js";
import { exportFilename, importedAttachmentNames, namingRules, namesForFiles, namingSelect, reportPdfName } from "../lib/reportNames.js";
import { reportPhotos, translateReportToEnglish } from "../lib/reportView.js";
import { nudgeAutoSync } from "../lib/jotformSync.js";
import { appLinks, shareFooter } from "../lib/appLinks.js";
import { forgetTotals } from "../lib/reportTotals.js";
import { adminReportTotalsRouter } from "./adminReportTotals.js";

export const adminDataRouter = Router();
adminDataRouter.use(requireAuth, requireAdminModule("data"));
adminDataRouter.use("/jotform", adminJotformRouter);

// Report reviewers only reach the overview and the reports in their own area.
adminDataRouter.use((req: AuthedRequest, _res, next) => {
  const auth = req.auth!;
  const path = req.path.toLowerCase();
  const open = /^\/(overview|reports|users|audit|share)(\/|$)/.test(path);
  next(open || hasFullDataAccess(auth) ? undefined : new AppError(403, "FORBIDDEN", "You do not have permission to open this module."));
});

function sendCsv(res: { setHeader: (k: string, v: string) => void; send: (b: string) => void }, filename: string, csv: string) {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(csv);
}

function importedDetail(id: string | null | undefined, raw: unknown) {
  if (!id || !raw) return null;
  return { id, jotformStatus: jotformStatus(raw), answers: publicAnswers(id, jotformAnswers(raw)) };
}

async function storedById() {
  const byForm = await storedSubmissions();
  return new Map<string, StoredSubmission>([...byForm.values()].flat().map((item) => [item.id, item]));
}

adminDataRouter.get("/overview", async (req: AuthedRequest, res, next) => {
  try {
    if (!hasFullDataAccess(req.auth!)) {
      const scope = await reportScope(req.auth!);
      const where = scopedWhere(scope, {});
      const [reports, pending, approved, recent] = await Promise.all([
        prisma.report.count({ where }),
        prisma.report.count({ where: scopedWhere(scope, { status: { in: ["SUBMITTED", "UNDER_REVIEW"] } }) }),
        prisma.report.count({ where: scopedWhere(scope, { status: "APPROVED" }) }),
        prisma.report.findMany({ where, orderBy: { submittedAt: "desc" }, take: 6, select: { id: true, reportType: true, submittedAt: true } }),
      ]);
      res.json({
        limited: true,
        level: scope.level,
        places: scope.places,
        reports,
        pending,
        approved,
        recentAdded: [],
        recentModified: recent.map((report) => ({ id: report.id, title: report.reportType.replaceAll("_", " "), module: "Report", at: report.submittedAt })),
      });
      return;
    }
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
    const imported = (await unlinkedSubmissions()).length;
    const submissions = faith + contracts + travel + trainers + beneficiaries + events + forms + payments + imported;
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
        include: { profile: { include: { country: true, region: true } }, roles: { include: { role: true } } },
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
        roles: user.roles.map((item) => item.role.code),
        region: user.profile?.region?.name ?? "",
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
      omit: { passwordHash: true },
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
    if (!isPlatformAdmin(req.auth!) && !req.auth!.permissions.includes("users.manage")) throw new AppError(403, "FORBIDDEN", "You do not have permission to delete users.");
    const user = await prisma.user.findFirst({ where: { id: String(req.params.id), deletedAt: null }, include: { roles: { include: { role: true } } } });
    if (user?.roles.some((item) => item.role.code === "super_administrator") && !isPlatformAdmin(req.auth!)) throw new AppError(403, "FORBIDDEN", "Only a Super Admin can manage Super Admin accounts.");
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
    const [faith, contracts, travel, trainers, beneficiaries, events, forms, payments, jotformForms, jotformSubmissions, stored] = await Promise.all([
      prisma.faithAcceptance.findMany({ where: { archivedAt: null }, include: { user: { include: { profile: { include: { country: true } } } } } }),
      prisma.signedContract.findMany({ where: { archivedAt: null }, include: { version: { include: { template: true } }, user: { include: { profile: { include: { country: true } } } } } }),
      prisma.travelFundRequest.findMany({ where: { archivedAt: null } }),
      prisma.trainer.findMany({ where: { deletedAt: null } }),
      prisma.phoneBeneficiary.findMany({ where: { deletedAt: null } }),
      prisma.event.findMany({ where: { deletedAt: null } }),
      prisma.formSubmission.findMany({ where: { archivedAt: null }, include: { form: true } }),
      prisma.paymentInitiation.findMany({ where: { archivedAt: null } }),
      prisma.jotformForm.findMany({ select: { id: true, title: true } }),
      unlinkedSubmissions(),
      storedById(),
    ]);
    const formTitles = new Map(jotformForms.map((form) => [form.id, form.title]));
    const originalDate = (id: string | null, fallback: Date) => (id && stored.get(id)?.submittedAt) || fallback;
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
        submittedAt: originalDate(item.jotformSubmissionId, item.updatedAt),
        status: "SAVED",
        kind: "trainer",
      })),
      ...beneficiaries.map((item) => ({
        id: item.id,
        formName: "Phone beneficiary",
        submittedBy: item.jotformSubmissionId ? `${item.firstName} ${item.lastName}`.trim() : `${item.coordinatorFirstName} ${item.coordinatorLastName}`,
        country: item.countryName,
        submittedAt: originalDate(item.jotformSubmissionId, item.createdAt),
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
      ...jotformSubmissions.map((item) => ({
        id: item.id,
        formName: formTitles.get(item.formId) || `Jotform ${item.formId}`,
        submittedBy: item.submittedBy,
        country: item.country,
        submittedAt: item.submittedAt ?? new Date(0),
        status: "IMPORTED",
        kind: "jotform",
      })),
    ];
    if (query.search) {
      const needle = query.search.toLowerCase();
      records = records.filter(
        (item) =>
          `${item.formName} ${item.submittedBy} ${item.country} ${item.status}`.toLowerCase().includes(needle) ||
          (item.kind === "jotform" && Boolean(stored.get(item.id)?.searchText.includes(needle))),
      );
    }
    if (query.status) records = records.filter((item) => item.status === query.status.toUpperCase());
    const range = dateRange(query.from, query.to);
    if (range?.gte) records = records.filter((item) => +new Date(item.submittedAt) >= +range.gte!);
    if (range?.lte) records = records.filter((item) => +new Date(item.submittedAt) <= +range.lte!);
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
    let imported = null;
    if (kind === "jotform") imported = importedDetail(record.id, "rawJson" in record ? record.rawJson : null);
    else if ("jotformSubmissionId" in record && "rawJson" in record) imported = importedDetail(record.jotformSubmissionId, record.rawJson);
    else if (kind === "payment") {
      const mapping = await prisma.externalRecordMapping.findFirst({ where: { provider: "jotform", gbtfEntity: "PaymentInitiation", gbtfId: id } });
      const source = mapping ? await prisma.jotformSubmission.findUnique({ where: { id: mapping.externalId } }) : null;
      if (source) imported = importedDetail(source.id, source.rawJson);
    }
    res.json({ record, imported });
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

adminDataRouter.use("/reports/totals", requireAdminModule("reports"), adminReportTotalsRouter);

// The list and "Approve all" share these filters, so both cover the same reports.
async function reportListWhere(req: AuthedRequest) {
    const scope = await reportScope(req.auth!);
    const query = listQuery(req.query as Record<string, unknown>);
    const stored = await storedById();
    const needle = query.search.toLowerCase();
    const countryNeedle = query.country.toLowerCase();
    const storedReports = [...stored.values()].filter((item) => item.formId === "250868164977070");
    const status = query.status.toUpperCase();
    const where = scopedWhere(scope, {
      ...(status ? { status: status as never } : {}),
      ...(query.search
        ? {
            OR: [
              { jotformSubmissionId: { in: storedReports.filter((item) => item.searchText.includes(needle)).map((item) => item.id) } },
              { otherRoleDescription: { contains: query.search, mode: "insensitive" as const } },
              { churchPlanterReport: { firstName: { contains: query.search, mode: "insensitive" as const } } },
              { churchPlanterReport: { lastName: { contains: query.search, mode: "insensitive" as const } } },
              { trainerReport: { firstName: { contains: query.search, mode: "insensitive" as const } } },
            ],
          }
        : {}),
      ...(dateRange(query.from, query.to) ? { submittedAt: dateRange(query.from, query.to) } : {}),
      ...(query.country
        ? {
            AND: [
              {
                OR: [
                  { country: { name: { contains: query.country, mode: "insensitive" as const } } },
                  { countryId: null, jotformSubmissionId: { in: storedReports.filter((item) => item.country.toLowerCase().includes(countryNeedle)).map((item) => item.id) } },
                ],
              },
            ],
          }
        : {}),
      ...(String((req.query as Record<string, unknown>).language ?? "").trim()
        ? { originalLanguage: String((req.query as Record<string, unknown>).language).trim() }
        : {}),
    });
    return { scope, query, stored, where };
}

adminDataRouter.post("/reports/approve-all", requireAdminModule("reports"), async (req: AuthedRequest, res, next) => {
  try {
    const body = approveAllBody.parse(req.body);
    const { where } = await reportListWhere(req);
    const result = await approveAllReports(req.auth!, where, body.expected, body.notes);
    forgetTotals();
    res.json(result);
  } catch (error) {
    next(error);
  }
});

adminDataRouter.get("/reports", requireAdminModule("reports"), async (req: AuthedRequest, res, next) => {
  try {
    nudgeAutoSync();
    const { scope, query, stored, where } = await reportListWhere(req);
    const [total, reports, approvable] = await Promise.all([
      prisma.report.count({ where }),
      prisma.report.findMany({
        where,
        omit: { rawJson: true, translatedJson: true },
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
      countApprovable(req.auth!, scope, where),
    ]);
    res.json({
      total,
      approvable,
      page: query.page,
      pageSize: query.pageSize,
      canArchive: isPlatformAdmin(req.auth!),
      records: reports.map((item) => {
        const detail = item.churchPlanterReport ?? item.trainerReport ?? item.nationalReport ?? item.regionalReport ?? item.continentalReport;
        const name = detail && "firstName" in detail ? `${detail.firstName} ${detail.lastName}` : item.user?.profile ? `${item.user.profile.firstName} ${item.user.profile.lastName}` : "";
        const source = item.jotformSubmissionId ? stored.get(item.jotformSubmissionId) : undefined;
        return {
          id: item.id,
          title: item.reportType.replaceAll("_", " "),
          submittedBy: name || source?.submittedBy || "",
          country: item.country?.name ?? item.user?.profile?.country?.name ?? source?.country ?? "",
          period: item.reportingPeriod
            ? `${item.reportingPeriod.kind} ${item.reportingPeriod.year}${item.reportingPeriod.quarter ? ` Q${item.reportingPeriod.quarter}` : ""}${item.reportingPeriod.month ? ` M${item.reportingPeriod.month}` : ""}`
            : "",
          submittedAt: item.submittedAt,
          status: item.status,
          originalLanguage: item.originalLanguage,
          translationStatus: item.originalLanguage === "en" && item.translationStatus === "PENDING" ? "ORIGINAL" : item.translationStatus,
          syncStatus: item.syncStatus,
          canReview: canDecide(req.auth!, scope, item),
        };
      }),
    });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.get("/reports/export", requireAdminModule("reports"), async (req: AuthedRequest, res, next) => {
  try {
    const stored = await storedById();
    const reports = await prisma.report.findMany({
      where: scopedWhere(await reportScope(req.auth!), {}),
      omit: { rawJson: true, translatedJson: true },
      include: { country: true, churchPlanterReport: true, trainerReport: true, nationalReport: true, regionalReport: true, continentalReport: true },
      orderBy: { submittedAt: "desc" },
    });
    await writeAudit({ userId: req.auth!.sub, action: "data.reports.export", entity: "Report" });
    sendCsv(
      res,
      exportFilename((await namingRules()).exportWord, new Date(), await namingRules()),
      toCsv(
        ["Report ID", "Report Title", "Submitted By", "Country", "Date Submitted", "Status"],
        reports.map((item) => {
          const detail = item.churchPlanterReport ?? item.trainerReport ?? item.nationalReport ?? item.regionalReport ?? item.continentalReport;
          const name = detail && "firstName" in detail ? `${detail.firstName} ${detail.lastName}` : "";
          const source = item.jotformSubmissionId ? stored.get(item.jotformSubmissionId) : undefined;
          return [item.id, item.reportType, name || source?.submittedBy || "", item.country?.name ?? source?.country ?? "", item.submittedAt.toISOString(), item.status];
        }),
      ),
    );
  } catch (error) {
    next(error);
  }
});

adminDataRouter.get("/reports/:id", requireAdminModule("reports"), async (req: AuthedRequest, res, next) => {
  try {
    const scope = await reportScope(req.auth!);
    const report = await prisma.report.findFirst({
      where: scopedWhere(scope, { id: String(req.params.id) }),
      include: {
        user: namingSelect.user,
        country: namingSelect.country,
        region: namingSelect.region,
        churchPlanterReport: true,
        trainerReport: true,
        nationalReport: true,
        regionalReport: true,
        continentalReport: true,
        attachments: namingSelect.attachments,
        approvals: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!report) throw new AppError(404, "NOT_FOUND", "Report not found.");
    const hasDetail = Boolean(report.churchPlanterReport ?? report.trainerReport ?? report.nationalReport ?? report.regionalReport ?? report.continentalReport);
    if (report.originalLanguage !== "en" && report.translationStatus !== "COMPLETE") {
      await Promise.race([translateReportToEnglish(report.id).catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 8000))]);
      Object.assign(report, await prisma.report.findUnique({ where: { id: report.id }, select: { translatedJson: true, translationStatus: true, translatedAt: true } }));
    }
    const fields = reportFields(report);
    const english = (report.translationStatus === "COMPLETE" ? report.translatedJson : null) as Record<string, unknown> | null;
    const imported = hasDetail ? null : importedDetail(report.jotformSubmissionId, report.rawJson);
    if (imported) {
      const names = importedAttachmentNames(report, await namingRules());
      for (const answer of imported.answers) answer.files.forEach((file, index) => (file.name = names.get(`${answer.key}-${index}`) ?? file.name));
    }
    const actors = await prisma.user.findMany({ where: { id: { in: report.approvals.map((item) => item.actorId) } }, select: { id: true, email: true, profile: true } });
    res.json({
      report,
      fields: fields.map((field) => ({ ...field, english: field.kind === "text" && typeof english?.[field.label] === "string" ? english[field.label] : field.value })),
      photos: await reportPhotos(report),
      history: report.approvals.map((item) => {
        const actor = actors.find((entry) => entry.id === item.actorId);
        return { ...item, reviewer: actor?.profile ? actor.profile.firstName + " " + actor.profile.lastName : (actor?.email ?? "") };
      }),
      canReview: canDecide(req.auth!, scope, report),
      imported,
      filename: reportPdfName(report, await namingRules()),
      submittedBy: jotformSubmitter(report.rawJson),
      country: jotformCountry(report.rawJson),
      submittedAt: report.submittedAt,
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
      },
      english: report.translatedJson ?? {
        reportType: report.reportType,
        otherRoleDescription: report.otherRoleDescription,
        churchPlanterReport: report.churchPlanterReport,
        trainerReport: report.trainerReport,
        nationalReport: report.nationalReport,
        regionalReport: report.regionalReport,
        continentalReport: report.continentalReport,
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
    const id = String(req.params.id);
    if ((body.otherRoleDescription !== undefined || body.status === "SUBMITTED") && !isPlatformAdmin(req.auth!)) {
      throw new AppError(403, "FORBIDDEN", "Only the Super Admin can edit a report.");
    }
    if (body.status && body.status !== "SUBMITTED") await reviewReport(req.auth!, id, body.status);
    const report = await prisma.report.update({
      where: { id },
      data: { otherRoleDescription: body.otherRoleDescription, status: body.status },
    });
    await writeAudit({ userId: req.auth!.sub, action: "data.report.update", entity: "Report", entityId: report.id });
    forgetTotals();
    res.json({ report });
  } catch (error) {
    next(error);
  }
});

adminDataRouter.post("/reports/:id/archive", requireAdminModule("reports"), async (req: AuthedRequest, res, next) => {
  try {
    if (!isPlatformAdmin(req.auth!)) throw new AppError(403, "FORBIDDEN", "Only the Super Admin can archive reports.");
    await prisma.report.update({ where: { id: String(req.params.id) }, data: { deletedAt: new Date() } });
    forgetTotals();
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
    const standard = await namesForFiles(files.map((file) => file.id));
    res.json({
      total,
      page: query.page,
      pageSize: query.pageSize,
      records: files.map((file) => ({
        id: file.id,
        name: (file.title && file.title !== file.originalName ? file.title : standard.get(file.id)) || file.title || file.originalName,
        category: file.category ?? (standard.has(file.id) ? "Report attachment" : "Uncategorised"),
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
    const post = body.module === "Announcement" ? await prisma.announcement.findUnique({ where: { id: body.id }, select: { title: true, body: true } }).catch(() => null) : null;
    const content = post ? `${post.title}\n\n${post.body}`.trim() : body.summary;
    res.json({ ok: true, summary: `${content}\n\n${shareFooter(await appLinks())}` });
  } catch (error) {
    next(error);
  }
});
