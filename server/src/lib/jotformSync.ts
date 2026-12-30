import { createHmac, timingSafeEqual } from "node:crypto";
import { Prisma, type ReportType } from "@prisma/client";
import { config } from "../config.js";
import { jotformConfigured, jotformGet, jotformPost, JotformRejected, jotformSyncState } from "./jotform.js";
import { answerText, jotformDate, rawParts } from "./jotformAnswers.js";
import { mapPendingJotformSubmissions } from "./jotformMap.js";
import { inWorld, isDemoId, prisma } from "./prisma.js";
import { detailInclude, reportDetail } from "./reportFields.js";

export const REPORTS_FORM = "250868164977070";
const SETTINGS_KEY = "jotform.autosync";
const PUSH_JOB = "jotform.push";
const POLL_MS = 2 * 60 * 1000;
const MAX_ATTEMPTS = 8;

type Settings = { push: boolean; pull: boolean };
type Remote = { id: string; form_id?: string; created_at?: string; updated_at?: string | null; status?: string; answers?: unknown };
type PushState = { reportId: string; attempts: number; uncertain?: boolean; error?: string; nextAt?: string };

// ---------- field mapping ----------

type Layout = { role: string; name: string; email: string; phone: string; fullPhone?: boolean; address: string; fields: Record<string, string> };

const ministry = (ids: string[]) =>
  Object.fromEntries(
    ["quarter", "year", "salvations", "baptisms", "newTrainers", "totalTrainers", "newChurchesPlanters"].map((key, index) => [key, ids[index]]),
  );
const courses = (a: string, b: string, c: string) => ({ coursesCovered: a, courseCount: b, studentCount: c });

export const layouts: Partial<Record<ReportType, Layout>> = {
  CHURCH_PLANTER_MONTHLY: {
    role: "Church Planter",
    name: "4",
    email: "5",
    phone: "6",
    address: "9",
    fields: { churchName: "8", continentalDivision: "18", reportedOn: "11", peopleSaved: "12", peopleBaptized: "13", activities: "14", testimony: "15", prayerRequest: "17" },
  },
  TRAINER_QUARTERLY: {
    role: "Trainer",
    name: "74",
    email: "75",
    phone: "76",
    fullPhone: true,
    address: "79",
    fields: { quarter: "105", year: "106", trainingDate: "83", ...courses("80", "81", "129") },
  },
  NATIONAL_COORDINATOR: {
    role: "National Coordinator",
    name: "89",
    email: "90",
    phone: "91",
    address: "92",
    fields: { ...ministry(["97", "104", "95", "131", "132", "123", "107"]), totalChurchesPlanters: "124", ...courses("156", "157", "158") },
  },
  REGIONAL_DIRECTOR: {
    role: "Regional Director",
    name: "109",
    email: "110",
    phone: "111",
    address: "114",
    fields: {
      ...ministry(["112", "113", "133", "134", "115", "127", "126"]),
      areaOfOperation: "119",
      churchPlanterCount: "116",
      nationalCoordinatorCount: "121",
      ...courses("159", "160", "161"),
    },
  },
  CONTINENTAL_DIRECTOR: {
    role: "Continent Director",
    name: "140",
    email: "141",
    phone: "142",
    address: "145",
    fields: {
      ...ministry(["143", "144", "147", "148", "149", "150", "151"]),
      areaOfOperation: "146",
      churchPlanterCount: "152",
      nationalCoordinatorCount: "153",
      ...courses("162", "163", "164"),
    },
  },
};

function str(value: unknown) {
  return value == null ? "" : String(value).trim();
}

// Jotform splits most phone numbers into a country code and the local number.
export function splitPhone(value: string) {
  const phone = value.trim();
  const spaced = /^(\+?\d{1,4})[\s-]+(.+)$/.exec(phone);
  if (spaced && (spaced[1].startsWith("+") || spaced[1].length === 3)) return { area: spaced[1], phone: spaced[2].trim() };
  const joined = /^(?:\+|00)(2\d{2}|27|20)(\d{6,})$/.exec(phone.replace(/[\s()-]/g, ""));
  if (joined) return { area: `+${joined[1]}`, phone: joined[2] };
  return { area: "", phone };
}

export function jotformPayload(reportType: ReportType, detail: Record<string, unknown> | null) {
  const body = new URLSearchParams();
  const put = (key: string, value: unknown, part?: string) => {
    const text = str(value);
    if (text) body.set(part ? `submission[${key}][${part}]` : `submission[${key}]`, text);
  };
  const layout = layouts[reportType];
  if (!layout || !detail) {
    put("70", "Other");
    return body;
  }
  put("70", layout.role);
  put(layout.name, detail.firstName, "first");
  put(layout.name, detail.lastName, "last");
  put(layout.email, detail.email);
  const phone = str(detail.phone);
  if (phone && layout.fullPhone) put(layout.phone, phone, "full");
  else if (phone) {
    const parts = splitPhone(phone);
    put(layout.phone, parts.area, "area");
    put(layout.phone, parts.phone, "phone");
  }
  const place = ((detail.locationJson ?? detail.addressJson) ?? {}) as Record<string, unknown>;
  // The church planter address on Jotform relabels its parts, so each value goes under the matching label.
  const address =
    reportType === "CHURCH_PLANTER_MONTHLY"
      ? { addr_line1: place.street, addr_line2: place.cell || place.line2, city: place.subcounty, state: place.city, postal: place.state || place.postal, country: place.country }
      : { addr_line1: place.street, addr_line2: place.line2, city: place.city, state: place.state, postal: place.postal, country: place.country };
  for (const [part, value] of Object.entries(address)) put(layout.address, value, part);
  for (const [key, id] of Object.entries(layout.fields)) {
    const value = detail[key];
    if (value instanceof Date) {
      const [year, month, day] = value.toISOString().slice(0, 10).split("-");
      put(id, month, "month");
      put(id, day, "day");
      put(id, year, "year");
    } else put(id, value);
  }
  return body;
}

const normalize = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();

export function matchesRemote(reportType: ReportType, detail: Record<string, unknown> | null, remote: unknown) {
  const layout = layouts[reportType];
  if (!layout || !detail) return normalize(answerText(remote, "70")) === "other";
  if (normalize(answerText(remote, "70")) !== normalize(layout.role)) return false;
  const name = rawParts(remote, layout.name);
  if (normalize(name.first ?? "") !== normalize(str(detail.firstName)) || normalize(name.last ?? "") !== normalize(str(detail.lastName))) return false;
  // Jotform may reformat some answers, so a clear majority of matching fields is enough.
  let compared = 0;
  let matched = 0;
  for (const [key, id] of Object.entries(layout.fields)) {
    const value = detail[key];
    const expected = value instanceof Date ? value.toISOString().slice(0, 10) : str(value);
    if (!expected) continue;
    compared += 1;
    const actual = value instanceof Date ? (jotformDate(remote, id)?.toISOString().slice(0, 10) ?? "") : answerText(remote, id);
    if (normalize(actual) === normalize(expected)) matched += 1;
  }
  return matched >= Math.ceil(compared * 0.8);
}

// ---------- settings ----------

export function autoSyncAvailable() {
  if (!jotformConfigured() || !config.jotformSyncEnabled) return false;
  // Local servers share the live database, so only production syncs on its own.
  return config.nodeEnv === "production" || Boolean(process.env.JOTFORM_API_BASE);
}

export async function autoSyncSettings(): Promise<Settings> {
  const saved = (await prisma.systemSetting.findUnique({ where: { key: SETTINGS_KEY } }))?.value as Partial<Settings> | undefined;
  return { push: saved?.push !== false, pull: saved?.pull !== false };
}

export async function saveAutoSyncSettings(next: Partial<Settings>) {
  const value = { ...(await autoSyncSettings()), ...next };
  await prisma.systemSetting.upsert({ where: { key: SETTINGS_KEY }, update: { value }, create: { key: SETTINGS_KEY, value } });
  if (autoSyncAvailable()) void runAutoSync();
  return value;
}

export async function initialSyncStatus() {
  if (!autoSyncAvailable()) return "LOCAL_ONLY" as const;
  return (await autoSyncSettings()).push ? ("PENDING" as const) : ("LOCAL_ONLY" as const);
}

// ---------- one task at a time ----------

let chain: Promise<unknown> = Promise.resolve();
function serial<T>(work: () => Promise<T>): Promise<T> {
  const run = chain.then(() => inWorld(false, work));
  chain = run.catch(() => undefined);
  return run;
}

// ---------- inbound ----------

const state = { lastPullAt: null as Date | null, lastError: "", webhook: false, imported: 0 };

async function storeRemote(remote: Remote) {
  const id = String(remote.id);
  const data = {
    formId: String(remote.form_id ?? REPORTS_FORM),
    submittedAt: remote.created_at ? new Date(remote.created_at) : null,
    modifiedAt: remote.updated_at ? new Date(remote.updated_at) : null,
    rawJson: remote as Prisma.InputJsonValue,
    mappingStatus: "PENDING",
  };
  await prisma.jotformSubmission.upsert({ where: { id }, update: data, create: { id, ...data } });
}

async function recentRemote(offset = 0) {
  return jotformGet<Remote[]>(`/form/${REPORTS_FORM}/submissions?limit=50&offset=${offset}&orderby=created_at`);
}

async function pullRecent() {
  await prisma.jotformForm.upsert({ where: { id: REPORTS_FORM }, update: {}, create: { id: REPORTS_FORM, title: "GBTF Reports" } });
  // Give reports that failed to import another chance.
  await prisma.jotformSubmission.updateMany({ where: { formId: REPORTS_FORM, mappingStatus: "FAILED" }, data: { mappingStatus: "PENDING" } });
  for (let offset = 0; offset < 1000; offset += 50) {
    const page = await recentRemote(offset);
    const known = new Map(
      (await prisma.jotformSubmission.findMany({ where: { id: { in: page.map((item) => String(item.id)) } }, select: { id: true, modifiedAt: true } })).map((item) => [item.id, item.modifiedAt]),
    );
    let fresh = 0;
    for (const item of page) {
      const id = String(item.id);
      const modified = item.updated_at ? +new Date(item.updated_at) : 0;
      if (known.has(id) && +(known.get(id) ?? 0) === modified) continue;
      if (known.has(id) && (await prisma.jotformSubmission.count({ where: { id, mappingStatus: "ARCHIVED" } }))) continue;
      if (!known.has(id) && item.status === "DELETED") continue;
      if (!known.has(id)) fresh += 1;
      await storeRemote(item.answers ? item : await jotformGet<Remote>(`/submission/${id}`));
    }
    state.imported += fresh;
    if (page.length < 50 || !fresh) break;
  }
  await mapPendingJotformSubmissions();
  state.lastPullAt = new Date();
}

// ---------- outbound ----------

async function pushJob(reportId: string) {
  const job = await prisma.synchronizationJob.findUnique({ where: { id: `push-${reportId}` } });
  return (job?.details as PushState | undefined) ?? { reportId, attempts: 0 };
}

async function savePushJob(status: string, details: PushState) {
  const id = `push-${details.reportId}`;
  await prisma.synchronizationJob.upsert({ where: { id }, update: { status, details }, create: { id, kind: PUSH_JOB, status, details } });
}

async function link(reportId: string, submissionId: string) {
  // If an import picked up this submission first, drop that untouched copy.
  const copy = await prisma.report.findUnique({ where: { jotformSubmissionId: submissionId }, select: { id: true, userId: true, approvals: { select: { id: true } } } });
  if (copy && copy.id !== reportId) {
    if (copy.userId || copy.approvals.length) throw new Error("This Jotform submission is already linked to another report.");
    await prisma.reportStatusHistory.deleteMany({ where: { reportId: copy.id } });
    await prisma.report.delete({ where: { id: copy.id } });
  }
  await prisma.report.update({
    where: { id: reportId },
    data: { jotformFormId: REPORTS_FORM, jotformSubmissionId: submissionId, syncStatus: "SYNCED_WITH_JOTFORM" },
  });
  await prisma.externalRecordMapping.upsert({
    where: { provider_externalId_gbtfEntity: { provider: "jotform", externalId: submissionId, gbtfEntity: "Report" } },
    update: { gbtfId: reportId },
    create: { provider: "jotform", externalId: submissionId, gbtfEntity: "Report", gbtfId: reportId },
  });
  try {
    const remote = await jotformGet<Remote>(`/submission/${submissionId}`);
    const data = {
      formId: REPORTS_FORM,
      submittedAt: remote.created_at ? new Date(remote.created_at) : new Date(),
      modifiedAt: remote.updated_at ? new Date(remote.updated_at) : null,
      rawJson: remote as Prisma.InputJsonValue,
      mappingStatus: "MAPPED",
      importedAt: new Date(),
    };
    await prisma.jotformSubmission.upsert({ where: { id: submissionId }, update: data, create: { id: submissionId, ...data } });
    await prisma.report.update({ where: { id: reportId }, data: { jotformSubmittedAt: data.submittedAt } });
  } catch {
    // The next import stores the Jotform copy.
  }
}

async function findEarlierAttempt(reportType: ReportType, detail: Record<string, unknown> | null, createdAt: Date) {
  const page = await recentRemote();
  // Jotform reports times in its own zone, so allow a margin of several hours.
  const candidates = page.filter((item) => item.created_at && +new Date(item.created_at) > +createdAt - 8 * 3600_000 && matchesRemote(reportType, detail, item));
  for (const item of candidates) {
    const owner = await prisma.report.findUnique({ where: { jotformSubmissionId: String(item.id) }, select: { userId: true } });
    if (!owner?.userId) return String(item.id);
  }
  return null;
}

async function push(reportId: string, force = false) {
  if (isDemoId(reportId)) return;
  const report = await prisma.report.findFirst({
    where: { id: reportId, deletedAt: null, userId: { not: null }, jotformSubmissionId: null, syncStatus: { in: ["PENDING", "SYNC_FAILED"] } },
    include: detailInclude,
  });
  if (!report) return;
  const job = await pushJob(reportId);
  if (!force && (job.attempts >= MAX_ATTEMPTS || (job.nextAt && +new Date(job.nextAt) > Date.now()))) return;
  const detail = reportDetail(report);
  const attempts = job.attempts + 1;
  let sent = false;
  try {
    let submissionId = job.uncertain ? await findEarlierAttempt(report.reportType, detail, report.createdAt) : null;
    if (!submissionId) {
      // Marked before sending, so a crash or timeout is checked against Jotform before any resend.
      await savePushJob("SENDING", { reportId, attempts, uncertain: true });
      sent = true;
      const created = await jotformPost<{ submissionID?: string }>(`/form/${REPORTS_FORM}/submissions`, jotformPayload(report.reportType, detail));
      if (!created.submissionID) throw new Error("Jotform did not return a submission number.");
      submissionId = String(created.submissionID);
    }
    await link(reportId, submissionId);
    await savePushJob("COMPLETE", { reportId, attempts });
  } catch (error) {
    const rejected = error instanceof JotformRejected;
    const message =
      rejected && (error.jotformCode === 401 || error.jotformCode === 403)
        ? "The Jotform API key needs Full Access permission to add reports."
        : error instanceof Error
          ? error.message
          : "Jotform could not be reached.";
    state.lastError = message;
    await savePushJob("FAILED", {
      reportId,
      attempts,
      uncertain: sent ? !rejected : Boolean(job.uncertain),
      error: message,
      nextAt: new Date(Date.now() + Math.min(2 ** attempts, 240) * 60_000).toISOString(),
    });
    await prisma.report.updateMany({ where: { id: reportId, jotformSubmissionId: null }, data: { syncStatus: "SYNC_FAILED" } });
  }
}

export function queueReportPush(reportId: string) {
  if (!autoSyncAvailable() || isDemoId(reportId)) return;
  serial(async () => {
    if ((await autoSyncSettings()).push) await push(reportId);
  }).catch((error) => console.error("Could not send report to Jotform", error instanceof Error ? error.message : error));
}

async function pushWaiting(force = false) {
  const waiting = await prisma.report.findMany({
    where: { deletedAt: null, userId: { not: null }, jotformSubmissionId: null, syncStatus: { in: ["PENDING", "SYNC_FAILED"] } },
    orderBy: { createdAt: "desc" },
    select: { id: true },
    take: 100,
  });
  for (const item of waiting.reverse()) await push(item.id, force);
}

// ---------- webhook ----------

function webhookToken() {
  return createHmac("sha256", config.jwtRefreshSecret).update("jotform-webhook").digest("hex").slice(0, 40);
}

export function validWebhookToken(value: unknown) {
  const given = Buffer.from(String(value ?? ""));
  const expected = Buffer.from(webhookToken());
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function ensureWebhook() {
  if (state.webhook || config.nodeEnv !== "production" || !config.appPublicUrl.startsWith("https://")) return;
  const path = `${config.appPublicUrl.replace(/\/$/, "")}/integrations/jotform/webhook`;
  const url = `${path}?token=${webhookToken()}`;
  const existing = Object.values((await jotformGet<Record<string, string>>(`/form/${REPORTS_FORM}/webhooks`)) ?? {});
  if (!existing.includes(url)) await jotformPost(`/form/${REPORTS_FORM}/webhooks`, new URLSearchParams({ webhookURL: url }));
  state.webhook = true;
}

// The webhook only signals that something arrived. The answers themselves are always read back from Jotform.
export function receiveWebhook(submissionId: string, formId: string) {
  return serial(async () => {
    if (!autoSyncAvailable() || !(await autoSyncSettings()).pull) return;
    if (formId && formId !== REPORTS_FORM) return;
    const known = await prisma.jotformSubmission.findUnique({ where: { id: submissionId }, select: { id: true } });
    if (known) return;
    const remote = await jotformGet<Remote>(`/submission/${submissionId}`);
    if (String(remote.form_id) !== REPORTS_FORM) return;
    await storeRemote(remote);
    await mapPendingJotformSubmissions();
    state.imported += 1;
    state.lastPullAt = new Date();
  });
}

// ---------- schedule ----------

let running: Promise<void> | null = null;
let webhookTried = false;

export function runAutoSync(force = false) {
  running ??= serial(async () => {
    const settings = await autoSyncSettings();
    state.lastError = "";
    if (settings.push) await pushWaiting(force);
    if (settings.pull && !jotformSyncState().running) {
      try {
        await pullRecent();
      } catch (error) {
        state.lastError = error instanceof Error ? error.message : "Jotform could not be reached.";
      }
      if (!webhookTried) {
        webhookTried = true;
        await ensureWebhook().catch((error) => console.error("Could not register the Jotform webhook", error instanceof Error ? error.message : error));
      }
    }
  })
    .catch((error) => {
      state.lastError = error instanceof Error ? error.message : "Jotform sync failed.";
    })
    .finally(() => {
      running = null;
    });
  return running;
}

// Hosting may pause idle servers, so opening the reports list also checks for new submissions.
let lastNudge = 0;
export function nudgeAutoSync() {
  if (!autoSyncAvailable() || running || Date.now() - lastNudge < POLL_MS) return;
  if (state.lastPullAt && Date.now() - +state.lastPullAt < POLL_MS) return;
  lastNudge = Date.now();
  void runAutoSync();
}

export function startAutoSync() {
  if (!autoSyncAvailable()) return;
  setTimeout(() => void runAutoSync(), 5000).unref();
  setInterval(() => void runAutoSync(), POLL_MS).unref();
}

export async function autoSyncStatus() {
  const [settings, pending, failed, sent, lastFailure] = await Promise.all([
    autoSyncSettings(),
    prisma.report.count({ where: { deletedAt: null, syncStatus: "PENDING" } }),
    prisma.report.count({ where: { deletedAt: null, syncStatus: "SYNC_FAILED" } }),
    prisma.report.count({ where: { userId: { not: null }, jotformSubmissionId: { not: null } } }),
    prisma.synchronizationJob.findFirst({ where: { kind: PUSH_JOB, status: "FAILED" }, orderBy: { updatedAt: "desc" } }),
  ]);
  return {
    available: autoSyncAvailable(),
    ...settings,
    webhook: state.webhook,
    lastPullAt: state.lastPullAt,
    pending,
    failed,
    sent,
    error: state.lastError || (failed ? ((lastFailure?.details as PushState | undefined)?.error ?? "") : ""),
  };
}
