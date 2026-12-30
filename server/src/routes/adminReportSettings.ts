import { Router, type NextFunction, type Response } from "express";
import { z } from "zod";
import { writeAudit } from "../lib/audit.js";
import { AppError } from "../lib/errors.js";
import { africanCountries, regionNames } from "../lib/geography.js";
import { defaultSenderAddress, emailConfigured, sendNotificationEmail } from "../lib/mail.js";
import { inDemoWorld, prisma } from "../lib/prisma.js";
import { isPlatformAdmin } from "../lib/reportAccess.js";
import { compileReports, parseCompileQuery, periodRange, type Compiled } from "../lib/reportCompile.js";
import { compiledCsv, compiledPdf } from "../lib/reportExport.js";
import { attachmentNames, compiledFilename, exportFilename, reportStem, totalsFilename } from "../lib/reportNames.js";
import {
  defaultReportSettings, emailTokens, namingTokens, parseReportSettings, reportSettings, resetReportSettings, saveReportSettings,
  snapshotMetrics, sourceMetrics, titleTokens, type ReportSettings,
} from "../lib/reportSettings.js";
import { countingNote, reportTotals, totalsQuery } from "../lib/reportTotals.js";
import { totalsCsv, totalsFile, totalsPdf } from "../lib/reportTotalsExport.js";
import { groupOptions, mapAreas, mapPalettes, sheetColumns, totalsMetrics, totalsTokens } from "../lib/totalsSettings.js";
import type { AuthedRequest } from "../middleware/auth.js";

export const reportSettingsRouter = Router();

type Handler = (req: AuthedRequest, res: Response) => Promise<unknown>;
const handle = (work: Handler) => async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    await work(req, res);
  } catch (error) {
    next(error);
  }
};

reportSettingsRouter.use((req: AuthedRequest, _res, next) => {
  next(isPlatformAdmin(req.auth!) && !inDemoWorld() ? undefined : new AppError(403, "FORBIDDEN", "Only a Super Admin can change report settings."));
});

const audit = (req: AuthedRequest, action: string, details?: object) =>
  writeAudit({ userId: req.auth!.sub, action, entity: "SystemSetting", entityId: "reports.settings", details });

function examples(settings: ReportSettings) {
  const rules = settings.naming;
  const now = new Date();
  const sample = {
    id: "00000000-0000-4000-8000-000000a1b2c3",
    reportType: "CHURCH_PLANTER_MONTHLY",
    status: "APPROVED",
    submittedAt: now,
    country: { name: "Uganda", region: null },
    region: null,
    churchPlanterReport: { firstName: "Daniel", lastName: "Okello", churchName: "Grace Baptist Church", reportedOn: now, locationJson: {} },
  } as unknown as Parameters<typeof reportStem>[0];
  const stem = reportStem(sample, rules);
  const period = settings.periods.defaultKind === "custom" ? "quarter" : settings.periods.defaultKind;
  const range = periodRange({ period }, now, settings.periods.yearStart);
  const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
  const compiled = {
    period, from: iso(range.from), to: iso(range.to), area: [settings.areas.allLabel], source: settings.sources.defaultKind, status: settings.sources.status,
    group: "country", groupLabel: "", generatedAt: iso(+now), demo: false, layout: { yearStart: settings.periods.yearStart }, options: { defaultGroup: "country", groups: [] },
  } as unknown as Compiled;
  const [photo, attachment] = attachmentNames(stem, [{ name: "IMG_2041.jpg", mime: "image/jpeg" }, { name: "notes.pdf", mime: "application/pdf" }], rules);
  const totals = (document: string) => totalsFilename({ period: "all", named: "All-Time", from: iso(range.from), to: iso(range.to), area: settings.areas.allLabel, source: "", approved: false, yearStart: settings.periods.yearStart, document }, rules);
  return { totals: `${totals(settings.totals.pdf.fileWord)}.pdf`, totalsSheet: `${totals(settings.totals.pdf.sheetWord)}.csv`, report: `${stem}.pdf`, compiled: `${compiledFilename(compiled, rules)}.pdf`, export: exportFilename(rules.exportWord, now, rules), photo, attachment };
}

reportSettingsRouter.get(
  "/",
  handle(async (_req, res) => {
    const [settings, countries, regions, last] = await Promise.all([
      reportSettings(),
      prisma.country.findMany({ select: { name: true } }),
      prisma.region.findMany({ select: { name: true } }),
      prisma.auditLog.findFirst({
        where: { entityId: "reports.settings", action: { in: ["admin.report-settings.update", "admin.report-settings.reset"] } },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true, user: { select: { email: true } } },
      }),
    ]);
    const sorted = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b));
    res.json({
      settings,
      defaults: defaultReportSettings,
      examples: examples(settings),
      tokens: { ...namingTokens, title: titleTokens, email: emailTokens, totals: totalsTokens },
      totals: {
        metrics: Object.fromEntries(totalsMetrics.map((item) => [item.key, item.label])),
        groups: groupOptions,
        columns: sheetColumns,
        areas: mapAreas,
        palettes: Object.fromEntries(Object.entries(mapPalettes).map(([key, item]) => [key, item.colors])),
      },
      metrics: Object.fromEntries(Object.entries(sourceMetrics).map(([kind, list]) => [kind, list.map(({ key, label }) => ({ key, label, latest: snapshotMetrics.has(key) }))])),
      countries: sorted([...africanCountries, ...countries.map((item) => item.name)]),
      regions: sorted([...regionNames, ...regions.map((item) => item.name)]),
      mail: { configured: emailConfigured(), address: defaultSenderAddress() },
      lastChange: last && { at: last.createdAt, by: last.user?.email ?? "" },
    });
  }),
);

reportSettingsRouter.put(
  "/",
  handle(async (req, res) => {
    const before = await reportSettings();
    const settings = await saveReportSettings(req.body);
    const changed = (Object.keys(settings) as (keyof ReportSettings)[]).filter((key) => JSON.stringify(before[key]) !== JSON.stringify(settings[key]));
    if (changed.length) await audit(req, "admin.report-settings.update", { changed });
    res.json({ settings, examples: examples(settings) });
  }),
);

reportSettingsRouter.delete(
  "/",
  handle(async (req, res) => {
    const settings = await resetReportSettings();
    await audit(req, "admin.report-settings.reset");
    res.json({ settings, examples: examples(settings) });
  }),
);

// Previews use unsaved settings so changes can be checked first.
reportSettingsRouter.post(
  "/examples",
  handle(async (req, res) => {
    res.json({ examples: examples(parseReportSettings(req.body)) });
  }),
);

reportSettingsRouter.post(
  "/preview",
  handle(async (req, res) => {
    const body = z.object({ settings: z.unknown(), query: z.record(z.string(), z.string()).default({}), format: z.enum(["json", "pdf", "csv"]).default("json") }).parse(req.body);
    const settings = parseReportSettings(body.settings);
    const data = await compileReports(req.auth!, parseCompileQuery(body.query), settings);
    const filename = compiledFilename(data, settings.naming);
    if (body.format === "json") return res.json({ ...data, filename });
    if (!data.rows.length) throw new AppError(404, "NOT_FOUND", "No reports found for this period.");
    res.setHeader("Content-Type", body.format === "pdf" ? "application/pdf" : "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}.${body.format}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(body.format === "pdf" ? await compiledPdf(data) : await compiledCsv(data));
  }),
);

reportSettingsRouter.post(
  "/totals-preview",
  handle(async (req, res) => {
    const body = z.object({ settings: z.unknown(), query: totalsQuery.default({}), format: z.enum(["json", "pdf", "csv"]).default("json"), view: z.enum(["summary", "sheet"]).default("summary") }).parse(req.body);
    const settings = parseReportSettings(body.settings);
    const { data } = await reportTotals(req.auth!, body.query, false, settings);
    if (body.format === "json") return res.json({ ...data, sheet: data.sheet.slice(0, settings.totals.screen.sheetRows), note: data.source === "combined" && settings.totals.screen.showNote ? countingNote : "" });
    if (!data.reports) throw new AppError(404, "NOT_FOUND", "No reports found for the selected filters.");
    const shown = body.format === "pdf" ? "summary" : body.view;
    res.setHeader("Content-Type", body.format === "pdf" ? "application/pdf" : "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${totalsFile(data, settings, shown)}.${body.format}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(body.format === "pdf" ? await totalsPdf(data, settings) : totalsCsv(data, settings, shown));
  }),
);

// Test messages only go to the signed-in Super Admin.
reportSettingsRouter.post(
  "/test-email",
  handle(async (req, res) => {
    const { sender: id } = z.object({ sender: z.string().max(40) }).parse(req.body);
    const { senders } = await reportSettings();
    const sender = senders.list.find((item) => item.id === id);
    if (!sender) throw new AppError(404, "NOT_FOUND", "Save your changes before sending a test email.");
    if (!emailConfigured()) throw new AppError(400, "VALIDATION_ERROR", "Email is not set up on this server.");
    const result = await sendNotificationEmail({
      to: req.auth!.email,
      title: "Test email for report settings",
      body: `Report emails sent as "${sender.name}" will look like this.`,
      language: "en",
      sender,
      subjectPrefix: senders.subjectPrefix,
    });
    if (result.status !== "SENT") throw new AppError(502, "EMAIL_FAILED", `The test email failed: ${result.detail}`);
    res.json({ to: req.auth!.email });
  }),
);
