import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { requireAdmin } from "../middleware/admin.js";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { discoverJotform, jotformConfigured, rememberKnownForms } from "../lib/jotform.js";
import { config } from "../config.js";
import { isDemoEmail } from "../lib/prisma.js";
import { africanCountries, ensureCountry, ensureRegions, findRegion } from "../lib/geography.js";
import { reportSettingsRouter } from "./adminReportSettings.js";
import { demoStatus, prepareDemo, setDemoEnabled } from "../lib/demo.js";
import { hasFullDataAccess, isPlatformAdmin, reportScope, reviewDecisions, reviewReport, reviewTravel, scopedWhere, travelDecisions } from "../lib/reportAccess.js";

const contractWrite = z.object({
  kind: z
    .string()
    .trim()
    .min(2)
    .regex(/^[A-Z0-9_]+$/, "Use capital letters, numbers, and underscores for the contract code."),
  title: z.string().trim().min(1),
  body: z.string().trim().min(1),
  jotformFormId: z.string().trim().optional(),
  commitment: z.string().trim().optional(),
  needsYear: z.boolean().optional(),
  needsPosition: z.boolean().optional(),
  needsRepresentative: z.boolean().optional(),
  needsAcknowledgment: z.boolean().optional(),
});

const contractUpdate = contractWrite.partial().extend({
  title: z.string().trim().min(1).optional(),
  body: z.string().trim().min(1).optional(),
});

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

// Each legacy admin route is limited to the people responsible for it. Sub-routers apply their own checks.
adminRouter.use((req: AuthedRequest, _res, next) => {
  const auth = req.auth!;
  const path = req.path.toLowerCase();
  const read = req.method === "GET";
  const has = (code: string) => auth.permissions.includes(code);
  let allowed = isPlatformAdmin(auth);
  if (/^\/(cms|data|i18n)(\/|$)/.test(path)) allowed = true;
  else if (/^\/(contracts|faith)(\/|$)/.test(path)) allowed ||= has("admin.modify") || (read && has("posts.approve"));
  else if (/^\/reports(\/|$)/.test(path)) allowed ||= hasFullDataAccess(auth) || has("reports.review") || (read && has("reports.view_scope"));
  else if (/^\/travel-requests(\/|$)/.test(path)) allowed ||= has("travel.review") || (read && hasFullDataAccess(auth));
  else if (/^\/(users|roles|countries)(\/|$)/.test(path)) allowed ||= has("users.manage") || (read && hasFullDataAccess(auth));
  else if (/^\/migration/.test(path)) allowed ||= read && hasFullDataAccess(auth);
  else if (!path.startsWith("/demo") && !path.startsWith("/report-settings")) allowed ||= hasFullDataAccess(auth);
  next(allowed ? undefined : new AppError(403, "FORBIDDEN", "You do not have permission to do that."));
});

adminRouter.use("/report-settings", reportSettingsRouter);

adminRouter.get("/demo", async (_req, res, next) => {
  try {
    res.json(await demoStatus());
  } catch (error) {
    next(error);
  }
});

adminRouter.put("/demo", async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ enabled: z.boolean() }).parse(req.body);
    await setDemoEnabled(body.enabled);
    await prisma.auditLog.create({ data: { userId: req.auth!.sub, action: "admin.demo.update", entity: "SystemSetting", entityId: "app.demo", details: body } });
    res.json(await demoStatus());
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/demo/reset", async (req: AuthedRequest, res, next) => {
  try {
    await prepareDemo(true);
    await prisma.auditLog.create({ data: { userId: req.auth!.sub, action: "admin.demo.reset", entity: "SystemSetting", entityId: "app.demo" } });
    res.json(await demoStatus());
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/summary", async (_req, res, next) => {
  try {
    const [users, reports, faith, contracts, trainers, travel, beneficiaries] = await Promise.all([
      prisma.user.count({ where: { deletedAt: null } }),
      prisma.report.count({ where: { deletedAt: null } }),
      prisma.faithAcceptance.count(),
      prisma.signedContract.count(),
      prisma.trainer.count(),
      prisma.travelFundRequest.count(),
      prisma.phoneBeneficiary.count({ where: { deletedAt: null } }),
    ]);
    res.json({ users, reports, faith, contracts, trainers, travel, beneficiaries });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/faith-acceptances", async (_req, res, next) => {
  try {
    const acceptances = await prisma.faithAcceptance.findMany({
      orderBy: { createdAt: "desc" },
      include: { version: true, user: { select: { email: true } } },
    });
    res.json({
      acceptances: acceptances.map((item) => ({
        id: item.id,
        firstName: item.firstName,
        lastName: item.lastName,
        email: item.email,
        signedAt: item.signedAt,
        signatureFileId: item.signatureFileId,
        version: item.version.version,
        accountEmail: item.user?.email ?? null,
        createdAt: item.createdAt,
      })),
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/signed-contracts", async (_req, res, next) => {
  try {
    const contracts = await prisma.signedContract.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        version: { include: { template: true } },
        user: { select: { email: true } },
      },
    });
    res.json({
      contracts: contracts.map((item) => ({
        id: item.id,
        kind: item.version.template.kind,
        title: item.version.template.title,
        signerFirstName: item.signerFirstName,
        signerLastName: item.signerLastName,
        signedAt: item.signedAt,
        signatureFileId: item.signatureFileId,
        calendarYear: item.calendarYear,
        position: item.position,
        representativeName: item.representativeName,
        representativeSignedAt: item.representativeSignedAt,
        representativeSignatureFileId: item.representativeSignatureFileId,
        status: item.status,
        accountEmail: item.user?.email ?? null,
        createdAt: item.createdAt,
      })),
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/reports", async (req: AuthedRequest, res, next) => {
  try {
    const reports = await prisma.report.findMany({
      where: scopedWhere(await reportScope(req.auth!), {}),
      orderBy: { submittedAt: "desc" },
      include: {
        user: { select: { email: true } },
        churchPlanterReport: true,
        trainerReport: true,
        nationalReport: true,
        regionalReport: true,
        continentalReport: true,
      },
    });
    res.json({
      reports: reports.map((item) => {
        const detail =
          item.churchPlanterReport ??
          item.trainerReport ??
          item.nationalReport ??
          item.regionalReport ??
          item.continentalReport;
        return {
          id: item.id,
          reportType: item.reportType,
          status: item.status,
          submittedAt: item.submittedAt,
          otherRoleDescription: item.otherRoleDescription,
          accountEmail: item.user?.email ?? null,
          firstName: detail && "firstName" in detail ? detail.firstName : null,
          lastName: detail && "lastName" in detail ? detail.lastName : null,
        };
      }),
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/trainers", async (_req, res, next) => {
  try {
    const trainers = await prisma.trainer.findMany({ orderBy: { updatedAt: "desc" } });
    res.json({ trainers });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/travel-requests", async (_req, res, next) => {
  try {
    const requests = await prisma.travelFundRequest.findMany({ orderBy: { createdAt: "desc" } });
    res.json({ requests });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/beneficiaries", async (_req, res, next) => {
  try {
    const beneficiaries = await prisma.phoneBeneficiary.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: "desc" },
    });
    res.json({ beneficiaries });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/users", async (_req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: "desc" },
      include: {
        profile: { include: { country: true, region: true } },
        roles: { include: { role: true } },
        countryAssignments: { include: { country: true } },
        regionAssignments: { include: { region: true } },
      },
    });
    res.json({
      users: users.map((user) => ({
        id: user.id,
        email: user.email,
        status: user.status,
        firstName: user.profile?.firstName ?? "",
        lastName: user.profile?.lastName ?? "",
        phone: user.profile?.phone ?? "",
        countryName: user.profile?.country?.name ?? user.countryAssignments[0]?.country.name ?? "",
        regionName: user.profile?.region?.name ?? user.regionAssignments[0]?.region.name ?? "",
        roles: user.roles.map((item) => item.role.code),
        lastLoginAt: user.lastLoginAt,
      })),
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/contracts", async (_req, res, next) => {
  try {
    const templates = await prisma.contractTemplate.findMany({
      include: { versions: { orderBy: { createdAt: "desc" }, take: 1 } },
      orderBy: { title: "asc" },
    });
    res.json({
      templates: templates.map((template) => ({
        id: template.id,
        kind: template.kind,
        title: template.title,
        jotformFormId: template.jotformFormId,
        commitment: template.commitment,
        needsYear: template.needsYear,
        needsPosition: template.needsPosition,
        needsRepresentative: template.needsRepresentative,
        needsAcknowledgment: template.needsAcknowledgment,
        body: template.versions[0]?.body ?? "",
        version: template.versions[0]?.version ?? "1",
      })),
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/contracts", async (req: AuthedRequest, res, next) => {
  try {
    const body = contractWrite.parse(req.body);
    const existing = await prisma.contractTemplate.findUnique({ where: { kind: body.kind } });
    if (existing) throw new AppError(409, "CONFLICT", "A contract with that code already exists.");
    const template = await prisma.contractTemplate.create({
      data: {
        kind: body.kind,
        title: body.title,
        jotformFormId: body.jotformFormId,
        commitment: body.commitment,
        needsYear: body.needsYear ?? false,
        needsPosition: body.needsPosition ?? false,
        needsRepresentative: body.needsRepresentative ?? false,
        needsAcknowledgment: body.needsAcknowledgment ?? false,
        versions: { create: { version: "1", body: body.body } },
      },
    });
    await prisma.auditLog.create({
      data: { userId: req.auth!.sub, action: "admin.contract.create", entityId: template.id },
    });
    res.status(201).json({ id: template.id, kind: template.kind });
  } catch (error) {
    next(error);
  }
});

adminRouter.put("/contracts/:id", async (req: AuthedRequest, res, next) => {
  try {
    const body = contractUpdate.parse(req.body);
    const templateId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const template = await prisma.contractTemplate.findUnique({
      where: { id: templateId },
      include: { versions: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    if (!template) throw new AppError(404, "NOT_FOUND", "Contract not found.");
    const updated = await prisma.contractTemplate.update({
      where: { id: template.id },
      data: {
        title: body.title ?? template.title,
        jotformFormId: body.jotformFormId ?? template.jotformFormId,
        commitment: body.commitment ?? template.commitment,
        needsYear: body.needsYear ?? template.needsYear,
        needsPosition: body.needsPosition ?? template.needsPosition,
        needsRepresentative: body.needsRepresentative ?? template.needsRepresentative,
        needsAcknowledgment: body.needsAcknowledgment ?? template.needsAcknowledgment,
      },
    });
    if (body.body && body.body !== template.versions[0]?.body) {
      const nextVersion = String(Number(template.versions[0]?.version ?? "1") + 1);
      await prisma.contractVersion.create({
        data: { templateId: template.id, version: nextVersion, body: body.body },
      });
    }
    await prisma.auditLog.create({
      data: { userId: req.auth!.sub, action: "admin.contract.update", entityId: template.id },
    });
    res.json({ id: updated.id });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/faith", async (_req, res, next) => {
  try {
    const versions = await prisma.statementOfFaithVersion.findMany({ orderBy: { createdAt: "desc" } });
    res.json({ versions });
  } catch (error) {
    next(error);
  }
});

adminRouter.put("/faith", async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ body: z.string().trim().min(1) }).parse(req.body);
    const current = await prisma.statementOfFaithVersion.findFirst({ orderBy: { createdAt: "desc" } });
    const version = current ? `${current.version}-edit-${Date.now()}` : `admin-${Date.now()}`;
    const saved = await prisma.statementOfFaithVersion.create({
      data: { version, body: body.body },
    });
    await prisma.auditLog.create({
      data: { userId: req.auth!.sub, action: "admin.faith.update", entityId: saved.id },
    });
    res.json({ id: saved.id, version: saved.version });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/roles", async (_req, res, next) => {
  try {
    const roles = await prisma.role.findMany({ orderBy: { name: "asc" } });
    res.json({ roles: roles.map((role) => ({ code: role.code, name: role.name })) });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/countries", async (_req, res, next) => {
  try {
    await ensureRegions();
    const [countries, regions] = await Promise.all([
      prisma.country.findMany({ orderBy: { name: "asc" } }),
      prisma.region.findMany({ orderBy: { name: "asc" } }),
    ]);
    res.json({
      countries: countries.map((item) => ({ id: item.id, name: item.name })),
      countryNames: [...new Set([...africanCountries, ...countries.map((item) => item.name)])].sort(),
      regions: regions.map((item) => ({ id: item.id, name: item.name })),
    });
  } catch (error) {
    next(error);
  }
});

const userWrite = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8),
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  phone: z.string().trim().optional(),
  roles: z.array(z.string().trim().min(1)).min(1),
  countryName: z.string().trim().optional(),
  regionName: z.string().trim().optional(),
});

async function resolveCountryId(name?: string) {
  return name ? ((await ensureCountry(name))?.id ?? null) : null;
}

async function resolveRegionId(name?: string, countryName?: string) {
  if (name) return (await findRegion(name))?.id ?? null;
  return countryName ? ((await ensureCountry(countryName))?.regionId ?? null) : null;
}

function guardAdminRole(req: AuthedRequest, codes: string[]) {
  if (codes.includes("super_administrator") && !isPlatformAdmin(req.auth!)) {
    throw new AppError(403, "FORBIDDEN", "Only a Super Admin can manage Super Admin accounts.");
  }
}

async function setUserRoles(userId: string, roleCodes: string[]) {
  const uniqueCodes = [...new Set(roleCodes)];
  const roles = await prisma.role.findMany({ where: { code: { in: uniqueCodes } } });
  if (roles.length !== uniqueCodes.length) {
    throw new AppError(400, "VALIDATION_ERROR", "Choose valid GBTF roles.");
  }
  await prisma.userRole.deleteMany({ where: { userId } });
  await prisma.userRole.createMany({ data: roles.map((role) => ({ userId, roleId: role.id })) });
}

adminRouter.post("/users", async (req: AuthedRequest, res, next) => {
  try {
    const body = userWrite.parse(req.body);
    const email = body.email.toLowerCase();
    guardAdminRole(req, body.roles);
    if (isDemoEmail(email)) throw new AppError(400, "VALIDATION_ERROR", "This email domain is reserved for demo accounts.");
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw new AppError(409, "CONFLICT", "An account with that email already exists.");
    const countryId = await resolveCountryId(body.countryName);
    const regionId = await resolveRegionId(body.regionName, body.countryName);
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(body.password, 12),
        status: "ACTIVE",
        profile: {
          create: {
            firstName: body.firstName,
            lastName: body.lastName,
            phone: body.phone,
            countryId,
            regionId,
          },
        },
      },
    });
    await setUserRoles(user.id, body.roles);
    if (countryId) {
      await prisma.userCountryAssignment.upsert({
        where: { userId_countryId: { userId: user.id, countryId } },
        update: {},
        create: { userId: user.id, countryId },
      });
    }
    if (regionId) {
      await prisma.userRegionAssignment.upsert({
        where: { userId_regionId: { userId: user.id, regionId } },
        update: {},
        create: { userId: user.id, regionId },
      });
    }
    await prisma.auditLog.create({
      data: { userId: req.auth!.sub, action: "admin.user.create", entityId: user.id },
    });
    res.status(201).json({ id: user.id, email: user.email });
  } catch (error) {
    next(error);
  }
});

adminRouter.put("/users/:id", async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        firstName: z.string().trim().min(1).optional(),
        lastName: z.string().trim().min(1).optional(),
        phone: z.string().trim().optional(),
        status: z.enum(["ACTIVE", "INVITED", "SUSPENDED", "DISABLED"]).optional(),
        roles: z.array(z.string().trim().min(1)).min(1).optional(),
        password: z.string().min(8).optional(),
        countryName: z.string().trim().optional(),
        regionName: z.string().trim().optional(),
      })
      .parse(req.body);
    const userId = String(req.params.id);
    const user = await prisma.user.findFirst({ where: { id: userId, deletedAt: null }, include: { roles: { include: { role: true } } } });
    if (!user) throw new AppError(404, "NOT_FOUND", "User not found.");
    guardAdminRole(req, [...user.roles.map((item) => item.role.code), ...(body.roles ?? [])]);
    if (body.roles && user.roles.some((item) => item.role.code === "super_administrator") && !body.roles.includes("super_administrator")) {
      const remaining = await prisma.userRole.count({
        where: { role: { code: "super_administrator" }, user: { deletedAt: null, status: "ACTIVE", id: { not: user.id } } },
      });
      if (!remaining) throw new AppError(400, "VALIDATION_ERROR", "Keep at least one active super administrator.");
    }
    const countryId = body.countryName !== undefined ? await resolveCountryId(body.countryName) : undefined;
    const regionId = body.regionName !== undefined ? await resolveRegionId(body.regionName, body.countryName) : undefined;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        status: body.status ?? user.status,
        passwordHash: body.password ? await bcrypt.hash(body.password, 12) : undefined,
        profile: {
          upsert: {
            create: {
              firstName: body.firstName ?? "GBTF",
              lastName: body.lastName ?? "User",
              phone: body.phone,
              countryId: countryId ?? undefined,
              regionId: regionId ?? undefined,
            },
            update: {
              firstName: body.firstName,
              lastName: body.lastName,
              phone: body.phone,
              countryId,
              regionId,
            },
          },
        },
      },
    });
    if (body.roles) await setUserRoles(user.id, body.roles);
    if (countryId !== undefined) {
      await prisma.userCountryAssignment.deleteMany({ where: { userId: user.id } });
      if (countryId) await prisma.userCountryAssignment.create({ data: { userId: user.id, countryId } });
    }
    if (regionId !== undefined) {
      await prisma.userRegionAssignment.deleteMany({ where: { userId: user.id } });
      if (regionId) await prisma.userRegionAssignment.create({ data: { userId: user.id, regionId } });
    }
    await prisma.auditLog.create({
      data: { userId: req.auth!.sub, action: "admin.user.update", entityId: user.id },
    });
    res.json({ id: user.id });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/reports/:id", async (req: AuthedRequest, res, next) => {
  try {
    const report = await prisma.report.findFirst({
      where: scopedWhere(await reportScope(req.auth!), { id: String(req.params.id) }),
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
      original: report,
      english: report.translatedJson ?? report,
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.put("/reports/:id", async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ status: z.enum(reviewDecisions), notes: z.string().trim().max(2000).optional() }).parse(req.body);
    res.json(await reviewReport(req.auth!, String(req.params.id), body.status, body.notes));
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/events", async (_req, res, next) => {
  try {
    const events = await prisma.event.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: "desc" },
    });
    res.json({ events });
  } catch (error) {
    next(error);
  }
});

adminRouter.put("/travel-requests/:id", async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ status: z.enum(travelDecisions), notes: z.string().trim().max(2000).optional() }).parse(req.body);
    res.json(await reviewTravel(req.auth!, String(req.params.id), body.status, body.notes));
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/migration", async (_req, res, next) => {
  try {
    await rememberKnownForms();
    const [forms, submissions, batches, webhooks, connection] = await Promise.all([
      prisma.jotformForm.findMany({ orderBy: { title: "asc" } }),
      prisma.jotformSubmission.count(),
      prisma.migrationBatch.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
      prisma.webhookEvent.count({ where: { provider: "jotform" } }),
      prisma.integrationConnection.findUnique({ where: { provider: "jotform" } }),
    ]);
    const pending = await prisma.jotformSubmission.count({ where: { mappingStatus: "PENDING" } });
    res.json({
      jotformKeyConfigured: jotformConfigured(),
      syncEnabled: config.jotformSyncEnabled,
      connectionEnabled: connection?.enabled ?? false,
      forms: forms.map((form) => ({ id: form.id, title: form.title })),
      submissionCount: submissions,
      pendingCount: pending,
      webhookCount: webhooks,
      batches,
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/migration/discover", async (req: AuthedRequest, res, next) => {
  try {
    const result = await discoverJotform();
    await prisma.auditLog.create({
      data: { userId: req.auth!.sub, action: "admin.jotform.discover", details: result },
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/migration/map", async (req: AuthedRequest, res, next) => {
  try {
    const { mapPendingJotformSubmissions } = await import("../lib/jotformMap.js");
    const result = await mapPendingJotformSubmissions();
    await prisma.auditLog.create({
      data: { userId: req.auth!.sub, action: "admin.jotform.map", details: result },
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/tables", async (_req, res, next) => {
  try {
    const tables = [
      "users",
      "trainers",
      "reports",
      "faith-acceptances",
      "signed-contracts",
      "contracts",
      "travel-requests",
      "beneficiaries",
    ];
    res.json({ tables });
  } catch (error) {
    next(error);
  }
});
