import { Readable } from "node:stream";
import type { ReadableStream } from "node:stream/web";
import { Router, type NextFunction, type Response } from "express";
import type { AuthedRequest } from "../middleware/auth.js";
import { writeAudit } from "../lib/audit.js";
import { AppError } from "../lib/errors.js";
import { fetchJotformFile, jotformConfigured, jotformSyncState, startJotformSync } from "../lib/jotform.js";
import { jotformAnswers } from "../lib/jotformAnswers.js";
import { publicAnswers, storedSubmissions, tableColumns, type StoredSubmission } from "../lib/jotformStore.js";
import { prisma } from "../lib/prisma.js";
import { exportFilename, importedAttachmentNames, namingRules, namingSelect } from "../lib/reportNames.js";
import { listQuery, toCsv } from "../lib/query.js";
import { z } from "zod";
import { autoSyncAvailable, autoSyncStatus, runAutoSync, saveAutoSyncSettings } from "../lib/jotformSync.js";
import { isPlatformAdmin, reportScope, scopedWhere } from "../lib/reportAccess.js";

export const adminJotformRouter = Router();

// These tables hold every imported record, including finance and contract data.
function hasFullAccess(req: AuthedRequest) {
  const auth = req.auth;
  return Boolean(auth && (auth.roles.includes("super_administrator") || auth.permissions.some((item) => item === "platform.manage" || item === "admin.data")));
}

adminJotformRouter.use((req: AuthedRequest, _res: Response, next: NextFunction) => {
  if (hasFullAccess(req) || (req.method === "GET" && req.path.startsWith("/files/"))) {
    next();
    return;
  }
  next(new AppError(403, "FORBIDDEN", "You do not have permission to open Jotform tables."));
});

const imageTypes: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", pdf: "application/pdf" };

function filterRows(rows: StoredSubmission[], search: string) {
  const needle = search.toLowerCase();
  return needle ? rows.filter((row) => row.searchText.includes(needle)) : rows;
}

function csvSafe(value: string) {
  return /^[=@\t\r]|^[+-][^\d\s(]/.test(value) ? `'${value}` : value;
}

adminJotformRouter.get("/forms", async (_req, res, next) => {
  try {
    const [forms, counts, lastSync] = await Promise.all([
      prisma.jotformForm.findMany({ orderBy: { title: "asc" }, select: { id: true, title: true } }),
      prisma.jotformSubmission.groupBy({ by: ["formId"], _count: { _all: true }, _max: { submittedAt: true } }),
      prisma.synchronizationJob.findFirst({ where: { kind: "jotform.discover", status: "COMPLETE" }, orderBy: { createdAt: "desc" } }),
    ]);
    const byId = new Map(counts.map((item) => [item.formId, item]));
    const titles = new Map(forms.map((form) => [form.id, form.title]));
    for (const item of counts) if (!titles.has(item.formId)) titles.set(item.formId, `Jotform ${item.formId}`);
    res.json({
      configured: jotformConfigured(),
      sync: jotformSyncState(),
      autoSync: await autoSyncStatus(),
      lastSyncAt: lastSync?.createdAt ?? null,
      total: counts.reduce((sum, item) => sum + item._count._all, 0),
      forms: [...titles.entries()]
        .map(([id, title]) => ({ id, title, count: byId.get(id)?._count._all ?? 0, latestAt: byId.get(id)?._max.submittedAt ?? null }))
        .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title)),
    });
  } catch (error) {
    next(error);
  }
});

adminJotformRouter.post("/sync", async (req: AuthedRequest, res, next) => {
  try {
    const sync = startJotformSync();
    await writeAudit({ userId: req.auth!.sub, action: "data.jotform.sync", entity: "JotformSubmission" });
    res.status(202).json({ sync });
  } catch (error) {
    next(error);
  }
});

adminJotformRouter.put("/auto-sync", async (req: AuthedRequest, res, next) => {
  try {
    if (!isPlatformAdmin(req.auth!)) throw new AppError(403, "FORBIDDEN", "Only the Super Admin can change automatic sync.");
    const body = z.object({ push: z.boolean().optional(), pull: z.boolean().optional() }).parse(req.body);
    await saveAutoSyncSettings(body);
    await writeAudit({ userId: req.auth!.sub, action: "data.jotform.autosync", entity: "SystemSetting", entityId: "jotform.autosync", details: body });
    res.json({ autoSync: await autoSyncStatus() });
  } catch (error) {
    next(error);
  }
});

adminJotformRouter.post("/auto-sync/run", async (req: AuthedRequest, res, next) => {
  try {
    if (!autoSyncAvailable()) throw new AppError(400, "VALIDATION_ERROR", "Automatic sync only runs on the live server with Jotform sync enabled.");
    await writeAudit({ userId: req.auth!.sub, action: "data.jotform.autosync.run", entity: "JotformSubmission" });
    await Promise.race([runAutoSync(true), new Promise((resolve) => setTimeout(resolve, 20000))]);
    res.json({ autoSync: await autoSyncStatus() });
  } catch (error) {
    next(error);
  }
});

adminJotformRouter.get("/forms/:formId", async (req, res, next) => {
  try {
    const formId = String(req.params.formId);
    const query = listQuery(req.query as Record<string, unknown>);
    const [form, byForm] = await Promise.all([prisma.jotformForm.findUnique({ where: { id: formId } }), storedSubmissions()]);
    const all = byForm.get(formId) ?? [];
    if (!form && !all.length) throw new AppError(404, "NOT_FOUND", "Jotform form not found.");
    const rows = filterRows(all, query.search);
    res.json({
      form: { id: formId, title: form?.title ?? `Jotform ${formId}` },
      total: rows.length,
      page: query.page,
      pageSize: query.pageSize,
      columns: tableColumns(all),
      records: rows.slice(query.skip, query.skip + query.pageSize).map((row) => ({
        id: row.id,
        submittedAt: row.submittedAt,
        jotformStatus: row.jotformStatus,
        answers: publicAnswers(row.id, row.answers),
      })),
    });
  } catch (error) {
    next(error);
  }
});

adminJotformRouter.get("/forms/:formId/export", async (req: AuthedRequest, res, next) => {
  try {
    const formId = String(req.params.formId);
    const [form, byForm] = await Promise.all([prisma.jotformForm.findUnique({ where: { id: formId } }), storedSubmissions()]);
    const all = byForm.get(formId) ?? [];
    const rows = filterRows(all, String(req.query.search ?? "").trim());
    const columns = tableColumns(all);
    const csv = toCsv(
      ["Submission ID", "Submission Date", "Jotform Status", ...columns.map((column) => csvSafe(column.label))],
      rows.map((row) => {
        const values = new Map(row.answers.map((answer) => [answer.key, answer.files.length ? answer.files.map((file) => file.url).join(" ") : answer.value]));
        return [row.id, row.submittedAt?.toISOString() ?? "", row.jotformStatus, ...columns.map((column) => csvSafe(values.get(column.key) ?? ""))];
      }),
    );
    await writeAudit({ userId: req.auth!.sub, action: "data.jotform.export", entity: "JotformForm", entityId: formId });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${exportFilename(form?.title || formId, new Date(), await namingRules())}"`);
    res.send(`\uFEFF${csv}`);
  } catch (error) {
    next(error);
  }
});

adminJotformRouter.get("/files/:id/:key/:index", async (req: AuthedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    const item = hasFullAccess(req)
      ? (await prisma.jotformSubmission.findUnique({ where: { id }, select: { rawJson: true } })) ??
        (await prisma.report.findUnique({ where: { jotformSubmissionId: id }, select: { rawJson: true } }))
      : await prisma.report.findFirst({ where: scopedWhere(await reportScope(req.auth!), { jotformSubmissionId: id }), select: { rawJson: true } });
    const file = item ? jotformAnswers(item.rawJson).find((answer) => answer.key === String(req.params.key))?.files[Number(req.params.index)] : undefined;
    if (!file) throw new AppError(404, "NOT_FOUND", "File not found.");
    const upstream = await fetchJotformFile(file.url);
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    const report = await prisma.report.findUnique({ where: { jotformSubmissionId: id }, select: namingSelect });
    const downloadName = (report && importedAttachmentNames(report, await namingRules()).get(`${req.params.key}-${Number(req.params.index)}`)) || file.name;
    res.setHeader("Content-Type", imageTypes[extension] ?? "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(downloadName)}`);
    res.setHeader("Cache-Control", "private, max-age=3600");
    const stream = Readable.fromWeb(upstream.body as ReadableStream);
    stream.on("error", () => res.destroy());
    res.on("close", () => stream.destroy());
    stream.pipe(res);
  } catch (error) {
    next(error);
  }
});
