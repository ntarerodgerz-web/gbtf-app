import { Prisma } from "@prisma/client";
import { config } from "../config.js";
import { AppError } from "./errors.js";
import { mapPendingJotformSubmissions } from "./jotformMap.js";
import { prisma } from "./prisma.js";

// A different address is only honoured outside production, for local testing.
const jotformBase = (config.nodeEnv !== "production" && process.env.JOTFORM_API_BASE) || "https://api.jotform.com";

export const knownJotformForms = [
  { id: "242433212574046", title: "Trainers Details" },
  { id: "250868164977070", title: "GBTF Reports" },
  { id: "243183627659568", title: "GBTF Calendar" },
  { id: "250985670155565", title: "GBTF Statement of Faith" },
  { id: "260922536232049", title: "GBTF Phone Beneficiary Log Form" },
  { id: "260925632476059", title: "Trainers travel funds request form" },
  { id: "261167512178054", title: "Associates Contract" },
  { id: "263475397243062", title: "Africa Charitable Funds Administrator" },
  { id: "263476130749059", title: "Regional Coordinator Yearly Contract" },
  { id: "263475531574059", title: "Church Planter Yearly Contract" },
  { id: "263475867794075", title: "IT Director/Assistants Yearly Contract" },
  { id: "263475946559072", title: "GBTF Associate Agreement" },
  { id: "263476045802054", title: "National Coordinator Yearly Contract" },
  { id: "263476121364052", title: "African GBTF Director Yearly Contract" },
  { id: "263626110122039", title: "GBTF Payment Initiation Form" },
] as const;

export function jotformConfigured() {
  return Boolean(config.jotformApiKey);
}

export class JotformRejected extends AppError {
  constructor(message: string, public jotformCode: number) {
    super(502, "JOTFORM_ERROR", message);
  }
}

async function jotformCall<T>(path: string, body?: URLSearchParams) {
  if (!config.jotformApiKey) {
    throw new AppError(400, "JOTFORM_KEY_MISSING", "Set JOTFORM_API_KEY on the server before importing Jotform records.");
  }
  const response = await fetch(`${jotformBase}${path}`, {
    method: body ? "POST" : "GET",
    headers: { APIKEY: config.jotformApiKey },
    body,
    signal: AbortSignal.timeout(body ? 30000 : 120000),
  });
  const payload = (await response.json().catch(() => ({}))) as {
    responseCode?: number;
    message?: string;
    content?: T;
  };
  const code = payload.responseCode ?? response.status;
  if (code >= 400 && code < 500) throw new JotformRejected(payload.message || "Jotform refused the request.", code);
  if (!response.ok || code >= 400 || payload.content == null) {
    throw new AppError(502, "JOTFORM_ERROR", payload.message || "Jotform could not be reached.");
  }
  return payload.content;
}

export function jotformGet<T>(path: string) {
  return jotformCall<T>(path);
}

export function jotformPost<T>(path: string, body: URLSearchParams) {
  return jotformCall<T>(path, body);
}

export async function rememberKnownForms() {
  for (const form of knownJotformForms) {
    await prisma.jotformForm.upsert({
      where: { id: form.id },
      update: { title: form.title },
      create: { id: form.id, title: form.title },
    });
  }
}

export async function discoverJotform() {
  await rememberKnownForms();
  if (!jotformConfigured()) {
    throw new AppError(400, "JOTFORM_KEY_MISSING", "Set JOTFORM_API_KEY on the server before importing Jotform records.");
  }

  const forms: { id: string; title: string }[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await jotformGet<{ id: string; title: string }[]>(`/user/forms?limit=100&offset=${offset}`);
    forms.push(...page);
    if (page.length < 100) break;
  }
  let discovered = 0;
  for (const form of forms) {
    await prisma.jotformForm.upsert({
      where: { id: String(form.id) },
      update: { title: form.title },
      create: { id: String(form.id), title: form.title },
    });
    const submissions: { id: string; form_id?: string; created_at?: string; updated_at?: string }[] = [];
    for (let offset = 0; ; offset += 1000) {
      const page = await jotformGet<{ id: string; form_id?: string; created_at?: string; updated_at?: string }[]>(
        `/form/${form.id}/submissions?limit=1000&offset=${offset}`,
      );
      submissions.push(...page);
      if (page.length < 1000) break;
    }
    const known = new Map(
      (await prisma.jotformSubmission.findMany({ where: { formId: String(form.id) }, select: { id: true, modifiedAt: true } })).map((item) => [item.id, item.modifiedAt]),
    );
    for (const submission of submissions) {
      discovered += 1;
      const id = String(submission.id);
      const modifiedAt = submission.updated_at ? new Date(submission.updated_at) : null;
      if (known.has(id) && +(known.get(id) ?? 0) === +(modifiedAt ?? 0)) continue;
      const full = (submission as { answers?: unknown }).answers
        ? (submission as Record<string, unknown>)
        : await jotformGet<Record<string, unknown>>(`/submission/${submission.id}`);
      await prisma.jotformSubmission.upsert({
        where: { id: String(submission.id) },
        update: {
          formId: String(submission.form_id ?? form.id),
          submittedAt: submission.created_at ? new Date(submission.created_at) : null,
          modifiedAt: submission.updated_at ? new Date(submission.updated_at) : null,
          rawJson: full as Prisma.InputJsonValue,
          ...(String(form.id) === "250868164977070" ? { mappingStatus: "PENDING" } : {}),
        },
        create: {
          id: String(submission.id),
          formId: String(submission.form_id ?? form.id),
          submittedAt: submission.created_at ? new Date(submission.created_at) : null,
          modifiedAt: submission.updated_at ? new Date(submission.updated_at) : null,
          rawJson: full as Prisma.InputJsonValue,
          mappingStatus: "PENDING",
        },
      });
    }
    await prisma.migrationBatch.create({
      data: {
        formId: String(form.id),
        status: "DISCOVERED",
        discovered: submissions.length,
      },
    });
  }

  await prisma.synchronizationJob.create({
    data: {
      kind: "jotform.discover",
      status: "COMPLETE",
      details: { forms: forms.length, submissions: discovered },
    },
  });

  const mapping = await mapPendingJotformSubmissions();
  return { forms: forms.length, submissions: discovered, mapped: mapping.mapped };
}

let runningSync: Promise<unknown> | null = null;
let lastSyncError = "";

export function jotformSyncState() {
  return { running: Boolean(runningSync), error: lastSyncError };
}

export function startJotformSync() {
  if (runningSync) return jotformSyncState();
  if (!jotformConfigured()) {
    throw new AppError(400, "JOTFORM_KEY_MISSING", "Set JOTFORM_API_KEY on the server before importing Jotform records.");
  }
  lastSyncError = "";
  runningSync = discoverJotform()
    .catch((error) => {
      lastSyncError = error instanceof AppError ? error.message : "Jotform sync failed. Try again.";
      console.error("Jotform sync failed", error instanceof Error ? error.message : error);
    })
    .finally(() => {
      runningSync = null;
    });
  return jotformSyncState();
}

function isJotformHost(url: URL) {
  return url.protocol === "https:" && (url.hostname === "jotform.com" || url.hostname.endsWith(".jotform.com"));
}

// Jotform uploads are private, so the server fetches them with its own key.
export async function fetchJotformFile(fileUrl: string) {
  if (!config.jotformApiKey) {
    throw new AppError(400, "JOTFORM_KEY_MISSING", "Set JOTFORM_API_KEY on the server to open Jotform files.");
  }
  let url = new URL(fileUrl);
  if (!isJotformHost(url) || !url.pathname.startsWith("/uploads/")) {
    throw new AppError(400, "VALIDATION_ERROR", "This file is not stored on Jotform.");
  }
  for (let hop = 0; hop < 4; hop += 1) {
    const response = await fetch(url, {
      redirect: "manual",
      headers: hop === 0 ? { APIKEY: config.jotformApiKey } : {},
      signal: AbortSignal.timeout(60000),
    });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      url = new URL(location, url);
      if (!isJotformHost(url) || url.pathname.startsWith("/login")) break;
      continue;
    }
    if (response.ok && response.body) return response;
    break;
  }
  throw new AppError(502, "JOTFORM_ERROR", "Jotform could not provide this file.");
}
