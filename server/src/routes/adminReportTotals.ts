import { Router } from "express";
import { z } from "zod";
import { writeAudit } from "../lib/audit.js";
import { AppError } from "../lib/errors.js";
import { nudgeAutoSync } from "../lib/jotformSync.js";
import { countingNote, reportTotals, totalsQuery } from "../lib/reportTotals.js";
import { totalsCsv, totalsFile, totalsPdf } from "../lib/reportTotalsExport.js";
import type { AuthedRequest } from "../middleware/auth.js";

export const adminReportTotalsRouter = Router();

const body = z.object({ query: totalsQuery.default({}), fresh: z.boolean().default(false), view: z.enum(["summary", "sheet"]).default("summary") });

adminReportTotalsRouter.post("/", async (req: AuthedRequest, res, next) => {
  try {
    const { query, fresh } = body.parse(req.body ?? {});
    nudgeAutoSync();
    const { data, settings } = await reportTotals(req.auth!, query, fresh);
    const { headings, periods } = settings;
    res.json({
      ...data,
      note: data.source === "combined" ? countingNote : "",
      layout: { accent: headings.accent, showLogo: headings.showLogo, total: headings.total, unspecified: headings.unspecified, dateFormat: periods.dateFormat },
    });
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
