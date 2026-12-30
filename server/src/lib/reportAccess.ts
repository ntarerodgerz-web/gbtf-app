import type { Prisma, ReportStatus, ReportType } from "@prisma/client";
import { z } from "zod";
import { AppError } from "./errors.js";
import { ensureCountry, ensureRegions, resolvePlace } from "./geography.js";
import { answerText, jotformCountry } from "./jotformAnswers.js";
import { notifyUser, notifyUsers } from "./notify.js";
import { reviewCopyKey } from "./notifyCopy.js";
import { inDemoWorld, inWorld, prisma } from "./prisma.js";
import type { AccessClaims } from "./tokens.js";

export type ReviewDecision = "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "RETURNED";
export const reviewDecisions = ["UNDER_REVIEW", "APPROVED", "REJECTED", "RETURNED"] as const;

const fieldReports: ReportType[] = ["CHURCH_PLANTER_MONTHLY", "TRAINER_QUARTERLY", "OTHER"];

export type ReportScope = {
  level: "all" | "region" | "country" | "own" | "none";
  places: string[];
  canSubmit: boolean;
  canReview: boolean;
  canViewOthers: boolean;
  where: Prisma.ReportWhereInput;
};

export function isPlatformAdmin(auth: AccessClaims) {
  return auth.roles.includes("super_administrator") || auth.permissions.includes("platform.manage");
}

export function hasFullDataAccess(auth: AccessClaims) {
  return isPlatformAdmin(auth) || auth.permissions.includes("admin.data");
}

export async function assignedPlaces(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      profile: { include: { country: true, region: true } },
      countryAssignments: { include: { country: true } },
      regionAssignments: { include: { region: true } },
    },
  });
  const countries = user?.countryAssignments.map((item) => item.country) ?? [];
  const regions = user?.regionAssignments.map((item) => item.region) ?? [];
  if (!countries.length && user?.profile?.country) countries.push(user.profile.country);
  if (!regions.length && user?.profile?.region) regions.push(user.profile.region);
  return { countries, regions };
}

// Each leader sees the reports from their own area and from the levels below them.
export async function reportScope(auth: AccessClaims): Promise<ReportScope> {
  const admin = isPlatformAdmin(auth);
  const has = (code: string) => admin || auth.permissions.includes(code);
  const canSubmit = has("reports.submit");
  const canReview = has("reports.review");
  const canViewOthers = canReview || has("reports.view_scope") || has("admin.data");
  const own: Prisma.ReportWhereInput = { userId: auth.sub };
  const base = { canSubmit, canReview, canViewOthers };

  if (!canViewOthers) return { ...base, level: canSubmit ? "own" : "none", places: [], where: own };
  if (hasFullDataAccess(auth) || auth.roles.includes("africa_director")) return { ...base, level: "all", places: [], where: {} };

  const { countries, regions } = await assignedPlaces(auth.sub);
  if (auth.roles.includes("regional_director") || (!auth.roles.includes("national_coordinator") && regions.length)) {
    let scoped = regions;
    if (!scoped.length) {
      const ids = countries.map((item) => item.regionId).filter((id): id is string => Boolean(id));
      scoped = ids.length ? await prisma.region.findMany({ where: { id: { in: ids } } }) : [];
    }
    const ids = scoped.map((item) => item.id);
    return {
      ...base,
      level: "region",
      places: scoped.map((item) => item.name),
      where: {
        OR: [
          own,
          { reportType: { in: [...fieldReports, "NATIONAL_COORDINATOR"] }, OR: [{ regionId: { in: ids } }, { country: { regionId: { in: ids } } }] },
        ],
      },
    };
  }
  return {
    ...base,
    level: "country",
    places: countries.map((item) => item.name),
    where: { OR: [own, { reportType: { in: fieldReports }, countryId: { in: countries.map((item) => item.id) } }] },
  };
}

export function scopedWhere(scope: ReportScope, where: Prisma.ReportWhereInput): Prisma.ReportWhereInput {
  return { AND: [{ deletedAt: null }, scope.where, where] };
}

export function canDecide(auth: AccessClaims, scope: ReportScope, report: { userId: string | null }) {
  return scope.canReview && (isPlatformAdmin(auth) || report.userId !== auth.sub);
}

export async function reviewReport(auth: AccessClaims, id: string, status: ReviewDecision, notes?: string) {
  const scope = await reportScope(auth);
  if (!scope.canReview) throw new AppError(403, "FORBIDDEN", "You do not have permission to review reports.");
  const report = await prisma.report.findFirst({ where: scopedWhere(scope, { id }), select: { id: true, status: true, userId: true } });
  if (!report) throw new AppError(404, "NOT_FOUND", "Report not found.");
  if (!canDecide(auth, scope, report)) throw new AppError(403, "FORBIDDEN", "Another leader must review your own report.");
  const note = notes?.trim() || null;
  await prisma.$transaction(async (tx) => {
    const changed = await tx.report.updateMany({ where: { id, status: report.status }, data: { status: status as ReportStatus } });
    if (!changed.count) throw new AppError(409, "CONFLICT", "Someone else just reviewed this report. Refresh and try again.");
    await tx.reportApproval.create({ data: { reportId: id, actorId: auth.sub, decision: status, notes: note } });
    await tx.reportStatusHistory.create({ data: { reportId: id, fromStatus: report.status, toStatus: status, actorId: auth.sub, notes: note } });
    await tx.auditLog.create({ data: { userId: auth.sub, action: "admin.report.review", entity: "Report", entityId: id, details: { status } } });
  });
  if (report.userId && report.userId !== auth.sub) {
    await notifyUser({ userId: report.userId, category: "reports", copyKey: reviewCopyKey("report", status), entityType: "Report", entityId: id }).catch(() => undefined);
  }
  return { id, status };
}

const waitingStatuses: ReportStatus[] = ["SUBMITTED", "UNDER_REVIEW"];
export const approveAllBody = z.object({ expected: z.number().int().min(1), notes: z.string().trim().max(2000).optional() });

// Reports this reviewer may approve in one go. Returned and rejected reports are left alone.
export function approvableWhere(auth: AccessClaims, scope: ReportScope, where: Prisma.ReportWhereInput): Prisma.ReportWhereInput {
  const allowed: Prisma.ReportWhereInput = isPlatformAdmin(auth) ? {} : { OR: [{ userId: null }, { userId: { not: auth.sub } }] };
  return scopedWhere(scope, { AND: [where, { status: { in: waitingStatuses } }, allowed] });
}

export async function countApprovable(auth: AccessClaims, scope: ReportScope, where: Prisma.ReportWhereInput) {
  return scope.canReview ? prisma.report.count({ where: approvableWhere(auth, scope, where) }) : 0;
}

export async function approveAllReports(auth: AccessClaims, where: Prisma.ReportWhereInput, expected: number, notes?: string) {
  const scope = await reportScope(auth);
  if (!scope.canReview) throw new AppError(403, "FORBIDDEN", "You do not have permission to review reports.");
  const rows = await prisma.report.findMany({ where: approvableWhere(auth, scope, where), select: { id: true, status: true, userId: true }, orderBy: { submittedAt: "desc" } });
  // Never approve more than the reviewer agreed to.
  if (rows.length > expected) throw new AppError(409, "CONFLICT", "New reports arrived. Check the list and try again.");
  const note = notes?.trim() || null;
  const approved: typeof rows = [];
  for (const from of waitingStatuses) {
    const group = rows.filter((row) => row.status === from);
    for (let at = 0; at < group.length; at += 500) {
      const batch = group.slice(at, at + 500);
      const done = await prisma.$transaction(
        async (tx) => {
          const changed = await tx.report.updateManyAndReturn({ where: { id: { in: batch.map((row) => row.id) }, status: from, deletedAt: null }, data: { status: "APPROVED" }, select: { id: true } });
          if (!changed.length) return new Set<string>();
          await tx.reportApproval.createMany({ data: changed.map(({ id }) => ({ reportId: id, actorId: auth.sub, decision: "APPROVED", notes: note })) });
          await tx.reportStatusHistory.createMany({ data: changed.map(({ id }) => ({ reportId: id, fromStatus: from, toStatus: "APPROVED" as const, actorId: auth.sub, notes: note })) });
          return new Set(changed.map(({ id }) => id));
        },
        { timeout: 30_000 },
      );
      approved.push(...batch.filter((row) => done.has(row.id)));
    }
  }
  if (approved.length) {
    await prisma.auditLog.create({ data: { userId: auth.sub, action: "admin.report.approve-all", entity: "Report", details: { status: "APPROVED", count: approved.length } } });
  }

  // Each author hears once, however many of their reports were approved.
  const authors = new Map<string, string[]>();
  for (const row of approved) if (row.userId && row.userId !== auth.sub) authors.set(row.userId, [...(authors.get(row.userId) ?? []), row.id]);
  const demo = inDemoWorld();
  void inWorld(demo, async () => {
    for (const [userId, ids] of authors) {
      await notifyUser({
        userId,
        category: "reports",
        copyKey: ids.length > 1 ? "report.approvedMany" : "report.approved",
        vars: { count: String(ids.length) },
        entityType: "Report",
        entityId: ids[0],
      }).catch(() => undefined);
    }
  });
  return { approved: approved.length };
}

export const travelDecisions = ["UNDER_REVIEW", "APPROVED", "REJECTED"] as const;

export async function reviewTravel(auth: AccessClaims, id: string, status: (typeof travelDecisions)[number], notes?: string) {
  if (!isPlatformAdmin(auth) && !auth.permissions.includes("travel.review")) {
    throw new AppError(403, "FORBIDDEN", "You do not have permission to review travel requests.");
  }
  const request = await prisma.travelFundRequest.findFirst({ where: { id, archivedAt: null }, select: { id: true, userId: true } });
  if (!request) throw new AppError(404, "NOT_FOUND", "Travel request not found.");
  await prisma.$transaction([
    prisma.travelFundRequest.update({ where: { id }, data: { status } }),
    prisma.travelApproval.create({ data: { requestId: id, actorId: auth.sub, decision: status, notes: notes?.trim() || null } }),
    prisma.auditLog.create({ data: { userId: auth.sub, action: "admin.travel.review", entity: "TravelFundRequest", entityId: id, details: { status } } }),
  ]);
  if (request.userId) {
    await notifyUser({ userId: request.userId, category: "travel", copyKey: reviewCopyKey("travel", status), entityType: "TravelFundRequest", entityId: id }).catch(() => undefined);
  }
  return { id, status };
}

// Tells the nearest leader above the author that a report is waiting.
export async function notifyReviewers(report: { id: string; userId: string | null; reportType: ReportType; countryId: string | null; regionId: string | null }) {
  const leaders = (code: string, extra: Prisma.UserWhereInput = {}) =>
    prisma.user.findMany({
      where: { deletedAt: null, status: "ACTIVE", id: { not: report.userId ?? "" }, roles: { some: { role: { code } } }, ...extra },
      select: { id: true },
      take: 20,
    });
  let found: { id: string }[] = [];
  if (fieldReports.includes(report.reportType) && report.countryId) {
    found = await leaders("national_coordinator", { OR: [{ countryAssignments: { some: { countryId: report.countryId } } }, { profile: { countryId: report.countryId } }] });
  }
  if (!found.length && report.regionId && [...fieldReports, "NATIONAL_COORDINATOR"].includes(report.reportType)) {
    found = await leaders("regional_director", { OR: [{ regionAssignments: { some: { regionId: report.regionId } } }, { profile: { regionId: report.regionId } }] });
  }
  if (!found.length && report.reportType !== "CONTINENTAL_DIRECTOR") found = await leaders("africa_director");
  if (!found.length) found = await leaders("super_administrator");
  // One unread reminder is enough, so a busy day does not flood a leader's inbox.
  const reminded = await prisma.notification.findMany({
    where: { userId: { in: found.map((item) => item.id) }, title: "New report to review", readAt: null, createdAt: { gt: new Date(Date.now() - 12 * 3600_000) } },
    select: { userId: true },
  });
  const skip = new Set(reminded.map((item) => item.userId));
  await notifyUsers(found.map((item) => item.id).filter((id) => !skip.has(id)), { category: "reports", copyKey: "report.waiting", entityType: "Report", entityId: report.id });
}

export function countryOf(location: unknown) {
  const value = location && typeof location === "object" ? (location as { country?: unknown }).country : "";
  return typeof value === "string" ? value : "";
}

export async function importedPlace(raw: unknown, reportType: ReportType) {
  if (reportType === "CONTINENTAL_DIRECTOR") return { countryId: null, regionId: null };
  return resolvePlace(jotformCountry(raw), answerText(raw, "119") || answerText(raw, "18"));
}

// Leaders have their own report sections and yearly contracts, so they need the matching permissions.
export async function ensureLeaderPermissions() {
  const marker = "roles.leader-permissions.v1";
  if (await prisma.systemSetting.findUnique({ where: { key: marker } })) return;
  const roles = await prisma.role.findMany({ where: { code: { in: ["africa_director", "regional_director", "national_coordinator"] } } });
  if (!roles.length) return;
  for (const code of ["reports.submit", "contracts.sign"]) {
    const permission = await prisma.permission.upsert({ where: { code }, update: {}, create: { code, name: code } });
    await prisma.rolePermission.createMany({ data: roles.map((role) => ({ roleId: role.id, permissionId: permission.id })), skipDuplicates: true });
  }
  await prisma.systemSetting.upsert({ where: { key: marker }, update: {}, create: { key: marker, value: { done: true } } });
}

// Fills in the country and region of reports saved before scoped review existed.
export async function backfillReportPlaces() {
  await ensureRegions();
  for (const country of await prisma.country.findMany({ where: { regionId: null } })) await ensureCountry(country.name);

  const rows = await prisma.$queryRaw<{ id: string; type: ReportType; country: string | null; area: string | null }[]>`
    SELECT r.id, r."reportType"::text AS type,
      (SELECT v->'answer'->>'country' FROM jsonb_each(r."rawJson"->'answers') x(k, v)
        WHERE v->>'type' = 'control_address' AND coalesce(v->'answer'->>'country', '') <> '' LIMIT 1) AS country,
      coalesce(r."rawJson"->'answers'->'119'->>'answer', r."rawJson"->'answers'->'18'->>'answer') AS area
    FROM "Report" r
    WHERE r."countryId" IS NULL AND r."regionId" IS NULL AND r."userId" IS NULL
      AND r."reportType" <> 'CONTINENTAL_DIRECTOR' AND jsonb_typeof(r."rawJson"->'answers') = 'object'`;
  const groups = new Map<string, { countryId: string | null; regionId: string | null; ids: string[] }>();
  const add = (place: { countryId: string | null; regionId: string | null }, id: string) => {
    if (!place.countryId && !place.regionId) return;
    const key = `${place.countryId}|${place.regionId}`;
    const group = groups.get(key) ?? { ...place, ids: [] };
    group.ids.push(id);
    groups.set(key, group);
  };
  for (const row of rows) add(await resolvePlace(row.country, row.area), row.id);

  const native = await prisma.report.findMany({
    where: { countryId: null, regionId: null, userId: { not: null }, reportType: { not: "CONTINENTAL_DIRECTOR" } },
    select: {
      id: true,
      userId: true,
      churchPlanterReport: { select: { locationJson: true, continentalDivision: true } },
      trainerReport: { select: { locationJson: true } },
      nationalReport: { select: { locationJson: true } },
      regionalReport: { select: { addressJson: true, areaOfOperation: true } },
    },
  });
  for (const row of native) {
    const location = row.churchPlanterReport?.locationJson ?? row.trainerReport?.locationJson ?? row.nationalReport?.locationJson ?? row.regionalReport?.addressJson;
    add(await nativePlace(row.userId!, countryOf(location), row.churchPlanterReport?.continentalDivision ?? row.regionalReport?.areaOfOperation), row.id);
  }
  for (const group of groups.values()) {
    await prisma.report.updateMany({ where: { id: { in: group.ids } }, data: { countryId: group.countryId, regionId: group.regionId } });
  }
}

export async function nativePlace(userId: string, country?: string | null, area?: string | null, reportType?: ReportType) {
  if (reportType === "CONTINENTAL_DIRECTOR") return { countryId: null, regionId: null };
  const place = await resolvePlace(country, area);
  if (reportType === "REGIONAL_DIRECTOR" && area) {
    const chosen = await resolvePlace("", area);
    if (chosen.regionId) place.regionId = chosen.regionId;
  }
  if (place.countryId) return place;
  const assigned = await assignedPlaces(userId);
  const home = assigned.countries[0];
  return { countryId: home?.id ?? null, regionId: place.regionId ?? home?.regionId ?? assigned.regions[0]?.id ?? null };
}
