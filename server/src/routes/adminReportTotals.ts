import { Router } from "express";
import { z } from "zod";
import { writeAudit } from "../lib/audit.js";
import { AppError } from "../lib/errors.js";
import { nudgeAutoSync } from "../lib/jotformSync.js";
import { approveAllBody, approveAllReports, countApprovable, reportScope } from "../lib/reportAccess.js";
import { countingNote, forgetTotals, reportTotals, totalsQuery, type Totals } from "../lib/reportTotals.js";
import { totalsCsv, totalsFile, totalsPdf } from "../lib/reportTotalsExport.js";
import type { AuthedRequest } from "../middleware/auth.js";

export const adminReportTotalsRouter = Router();

const body = z.object({ query: totalsQuery.default({}), fresh: z.boolean().default(false), view: z.enum(["summary", "sheet"]).default("summary") });

const waitingIds = (data: Totals) => data.sheet.filter((row) => row.id && (row.status === "SUBMITTED" || row.status === "UNDER_REVIEW")).map((row) => row.id);

adminReportTotalsRouter.post("/", async (req: AuthedRequest, res, next) => {
  try {
    const { query, fresh } = body.parse(req.body ?? {});
    nudgeAutoSync();
    const { data, settings } = await reportTotals(req.auth!, query, fresh);
    const { headings, periods } = settings;
    const approvable = await countApprovable(req.auth!, await reportScope(req.auth!), { id: { in: waitingIds(data) } });
    res.json({
      ...data,
      approvable,
      note: data.source === "combined" ? countingNote : "",
      layout: { accent: headings.accent, showLogo: headings.showLogo, total: headings.total, unspecified: headings.unspecified, dateFormat: periods.dateFormat },
    });
  } catch (error) {
    next(error);
  }
});

adminReportTotalsRouter.post("/approve-all", async (req: AuthedRequest, res, next) => {
  try {
    const { query } = body.parse(req.body ?? {});
    const { expected, notes } = approveAllBody.parse(req.body);
    const { data } = await reportTotals(req.auth!, query);
    const result = await approveAllReports(req.auth!, { id: { in: waitingIds(data) } }, expected, notes);
    forgetTotals();
    res.json(result);
  } catch (error) {
    next(error);
  }
});

adminReportTotalsRouter.post("/export/:format", async (req: AuthedRequest, res, next) => {
  try {
    const format = z.enum(["pdf", "csv"]).parse(req.params.format);
    const { query, view } = body.parse(req.body ?? {});
    const { data, settings } = await reportTotals(req.auth!, query);
    if (!data.options[format]) throw new AppError(403, "FORBIDDEN", `${format.toUpperCase()} downloads are turned off in Report Settings.`);
    if (!data.reports) throw new AppError(404, "NOT_FOUND", "No reports found for the selected filters.");
    const shown = format === "pdf" ? "summary" : view;
    const content = format === "pdf" ? await totalsPdf(data, settings) : totalsCsv(data, settings, shown);
    await writeAudit({ userId: req.auth!.sub, action: "data.reports.totals-export", entity: "Report", details: { format, view: shown, period: data.period.label } });
    res.setHeader("Content-Type", format === "pdf" ? "application/pdf" : "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${totalsFile(data, settings, shown)}.${format}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(content);
  } catch (error) {
    next(error);
  }
});
