import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import { cell, reportDate, safe } from "./reportExport.js";
import { totalsFilename } from "./reportNames.js";
import type { ReportSettings } from "./reportSettings.js";
import { defaultTotalsSettings, inkOn } from "./totalsSettings.js";
import { fade, focusOn, mapColor, shortName, worldMap } from "./worldMap.js";
import { countingNote, type Totals, type TotalsKey } from "./reportTotals.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const num = (value: number) => value.toLocaleString("en-US");

const filterKeys = ["continent", "region", "country", "person", "church"] as const;

export function totalsFile(data: Totals, settings: ReportSettings, view: "summary" | "sheet") {
  const { selected, period } = data;
  return totalsFilename(
    {
      period: period.kind,
      named: period.label,
      from: period.from,
      to: period.to,
      area: selected.church || selected.person || selected.country || selected.region || selected.continent || data.home,
      source: data.source === "combined" ? "" : settings.naming.sources[data.source],
      approved: data.status === "approved",
      yearStart: settings.periods.yearStart,
      document: view === "sheet" ? settings.totals.pdf.sheetWord : settings.totals.pdf.fileWord,
    },
    settings.naming,
  );
}


const labelOf = (data: Totals, key: TotalsKey) => data.metrics.find((item) => item.key === key)!.label;
const sourceLabel = (data: Totals) => data.options.sources.find((item) => item.value === data.source)?.label ?? "";

export function totalsCsv(data: Totals, settings: ReportSettings, view: "summary" | "sheet") {
  const look = settings.totals;
  const { csv, labels } = look;
  const date = (value: string) => reportDate(value, "en", settings.periods.dateFormat);
  const count = (value: number | undefined) => (value === undefined || (csv.blankZeros && value === 0) ? "" : String(value));
  const head: string[][] = !csv.showHeader ? [] : [
    [data.title],
    [data.subtitle],
    ["Start Date", date(data.period.from)],
    ["End Date", date(data.period.to)],
    ...filterKeys.filter((key) => data.selected[key]).map((key) => [look.groups[key], data.selected[key]]),
    [labels.source, sourceLabel(data)],
    ...(data.status === "approved" ? [[labels.status, settings.headings.labels.approved]] : []),
    [],
  ];
  const total = labels.total.toUpperCase();
  const reports = (value: number | string) => (look.showReports ? [String(value)] : []);
  const body =
    view === "sheet"
      ? [
          [...data.columns.map((item) => item.label), ...data.counts.map((key) => labelOf(data, key)), ...(data.skipped ? ["Not counted (covered by other reports)"] : [])],
          ...data.sheet.map((row) => [
            ...data.columns.map((item) => row[item.key]),
            ...data.counts.map((key) => count((row.values as Record<string, number | undefined>)[key])),
            ...(data.skipped ? [row.omitted.filter((key) => data.counts.includes(key as TotalsKey)).map((key) => labelOf(data, key as TotalsKey)).join(", ")] : []),
          ]),
          ...(csv.showTotal ? [[total, ...data.columns.slice(1).map(() => ""), ...data.counts.map((key) => String(data.totals[key]))]] : []),
        ]
      : [
          [data.groupLabel, ...data.metrics.map((item) => item.label), ...reports(labels.reports)],
          ...data.table.map((row) => [row.label || labels.unspecified, ...data.metrics.map((item) => count(row.values[item.key])), ...reports(row.reports)]),
          ...(csv.showTotal ? [[total, ...data.metrics.map((item) => String(data.totals[item.key])), ...reports(data.reports)]] : []),
        ];
  const tail = [...(csv.showNote && data.source === "combined" ? [[], [countingNote]] : []), ...(look.pdf.note ? [[], [look.pdf.note]] : [])];
  const between = { comma: ",", semicolon: ";", tab: "\t" }[csv.separator];
  return `\ufeff${[...head, ...body, ...tail].map((line) => line.map(cell).join(between)).join("\r\n")}\r\n`;
}

function niceMax(value: number) {
  if (value <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(value / 4));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((m) => m * 4 >= value && Number.isInteger(m)) ?? Math.ceil(value / 4);
  return step * 4;
}

export async function totalsPdf(data: Totals, settings: ReportSettings) {
  const { headings, totals: look } = settings;
  const { pdf, labels } = look;
  const [plain, heavy] = look.font === "serif" ? ["Times-Roman", "Times-Bold"] : ["Helvetica", "Helvetica-Bold"];
  const date = (value: string) => reportDate(value, "en", settings.periods.dateFormat);
  const doc = new PDFDocument({ size: pdf.pageSize, layout: pdf.orientation, margin: 28, bufferPages: true, info: { Title: `${data.title} - ${data.subtitle}`, Author: headings.organization } });
  const done = new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(chunk as Buffer));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.page.margins.bottom = 0;
  const left = 28;
  const width = doc.page.width - 56;
  const bottom = doc.page.height - 34;
  const ink = "#222222";
  const write = (text: string, x: number, y: number, w: number, o: { size?: number; bold?: boolean; color?: string; align?: "left" | "center" | "right"; lines?: number } = {}) => {
    const size = o.size ?? 9;
    doc.font(o.bold ? heavy : plain).fontSize(size).fillColor(o.color ?? ink);
    doc.text(safe(text), x, y, { width: w, align: o.align ?? "left", height: size * 1.25 * (o.lines ?? 1), ellipsis: true });
  };
  const measure = (text: string, size: number, bold = false) => doc.font(bold ? heavy : plain).fontSize(size).widthOfString(safe(text));
  // Shrinks text that would not fit on one line.
  const fitted = (text: string, w: number, size: number, least: number) => Math.max(least, Math.min(size, (size * w) / Math.max(1, measure(text, size, true))));
  const newPage = () => {
    doc.addPage();
    doc.page.margins.bottom = 0;
    y = 28;
  };

  // Header
  let y = 26;
  const datesW = 150;
  const headW = pdf.showDates ? width - datesW - 12 : width;
  const logo = path.join(root, "admin", "logo.png");
  const logoW = look.showLogo && existsSync(logo) ? 70 : 0;
  doc.rect(left + logoW, y, headW - logoW, 34).fill(look.accent);
  if (logoW) {
    doc.rect(left, y, logoW, 34).fill(look.logoColor);
    doc.circle(left + 35, y + 17, 14).fill("#FFFFFF");
    doc.image(logo, left + 23, y + 5, { fit: [24, 24], align: "center", valign: "center" });
  }
  const titleSize = fitted(data.title, headW - logoW - 12, 16, 9);
  write(data.title, left + logoW + 6, y + 18 - titleSize / 2, headW - logoW - 12, { size: titleSize, bold: true, color: inkOn(look.accent), align: "center" });
  doc.lineWidth(0.6).rect(left, y + 34, headW, 20).strokeColor("#999999").stroke();
  write(data.subtitle, left + 6, y + 40, headW - 12, { size: 11, bold: true, align: "center" });
  if (pdf.showDates) [["Start Date", date(data.period.from)], ["End Date", date(data.period.to)], [labels.reports, num(data.reports)]].forEach(([label, value], i) => {
    const top = y + i * 18;
    doc.rect(left + width - 92, top, 92, 17).fill("#D9D9D9");
    write(label, left + width - datesW, top + 5, 54, { size: 8, align: "right" });
    write(value, left + width - 90, top + 5, 86, { size: 8, align: "right" });
  });
  y += 54;

  // Filters
  if (pdf.showFilters) {
    const filters: [string, string][] = [[labels.period, data.period.label], ...filterKeys.map((key): [string, string] => [look.groups[key], data.selected[key] || "All"]), [labels.source, sourceLabel(data)]];
    if (data.status === "approved") filters.push([labels.status, "Approved only"]);
    // The standard gray prints a little lighter than it looks on screen.
    const band = look.filterColor.toUpperCase() === "#8C8C8C" ? "#999999" : look.filterColor;
    const perRow = width < 700 ? Math.ceil(filters.length / 2) : filters.length;
    const bandH = 34 * Math.ceil(filters.length / perRow);
    doc.rect(left, y, width, bandH).fill(band);
    const fw = width / perRow;
    filters.forEach(([label, value], i) => {
      const x = left + (i % perRow) * fw;
      const top = y + Math.floor(i / perRow) * 34;
      write(label, x + 4, top + 5, fw - 8, { size: 7.5, color: inkOn(band), align: "center" });
      doc.rect(x + 6, top + 16, fw - 12, 13).fill(look.filterBoxColor);
      write(value, x + 9, top + 19.5, fw - 18, { size: 7.5, color: inkOn(look.filterBoxColor), align: "center" });
    });
    y += bandH;
  }

  // Totals
  if (pdf.showMetrics && pdf.cards === "compact") {
    // Even rows of small cards, each with a strip in its own color.
    const count = data.metrics.length;
    const gap = 4;
    const perRow = Math.ceil(count / Math.ceil(count / Math.max(1, Math.floor((width + gap) / 60))));
    const cw = (width + gap) / perRow - gap;
    const extra = data.metrics.some((item) => measure(item.label, 6.5) > cw - 6) ? 6 : 0;
    const ch = 30 + extra;
    y += 8;
    data.metrics.forEach((item, i) => {
      const x = left + (i % perRow) * (cw + gap);
      const top = y + Math.floor(i / perRow) * (ch + gap);
      const value = num(data.totals[item.key]);
      doc.lineWidth(0.5).rect(x, top, cw, ch).fillAndStroke("#F7F7F8", "#DDDDE0");
      doc.rect(x, top, cw, 2.5).fill(item.color);
      write(item.label, x + 3, top + 6.5, cw - 6, { size: 6.5, color: "#555555", align: "center", lines: 2 });
      write(value, x + 2, top + 16.5 + extra, cw - 4, { size: fitted(value, cw - 4, 10.5, 7), bold: true, align: "center" });
    });
    y += (ch + gap) * Math.ceil(count / perRow) - gap;
  } else if (pdf.showMetrics) {
    const perRow = Math.ceil(data.metrics.length / Math.ceil(data.metrics.length / Math.max(1, Math.floor(width / 55))));
    const mw = width / perRow;
    data.metrics.forEach((item, i) => {
      const x = left + (i % perRow) * mw;
      const top = y + Math.floor(i / perRow) * 44;
      const value = num(data.totals[item.key]);
      doc.rect(x, top, mw, 44).fill(item.color);
      write(item.label, x + 3, top + 5, mw - 6, { size: 7.5, color: item.ink, align: "center", lines: 2 });
      write(value, x + 2, top + 26, mw - 4, { size: fitted(value, mw - 4, 12, 7), bold: true, color: item.ink, align: "center" });
    });
    y += 44 * Math.ceil(data.metrics.length / perRow);
  }
  y += 10;

  const name = (label: string) => label || labels.unspecified;
  const chart = data.pdfChart;
  const series = chart.series;
  const map = pdf.showMap ? worldMap() : [];
  const lower = pdf.showRanked || map.length > 0;

  // Chart
  if (pdf.showChart) {
    const chartH = lower ? Math.max(170, (bottom - y) * (width < 700 ? 0.34 : 0.42)) : Math.min(bottom - y, 340);
    const bars = data.table.slice(0, pdf.chartBars);
    const chartInk = inkOn(look.chartColor) === "#FFFFFF" ? "#FFFFFF" : "";
    doc.lineWidth(0.6).rect(left, y, width, chartH).fillAndStroke(look.chartColor, "#CCCCCC");
    let lx = left + width - 10;
    for (const item of [...series].reverse()) {
      const lw = Math.max(40, Math.min(110, measure(item.label, 8) + 2));
      lx -= lw + 20;
      doc.rect(lx, y + 10, 7, 7).fill(item.color);
      write(item.label, lx + 10, y + 10, lw, { size: 8, color: chartInk || "#555555" });
    }
    write(`${chart.title}${data.table.length > bars.length ? ` (first ${bars.length} of ${data.table.length})` : ""}`, left + 10, y + 9, lx - left - 20, { size: 10, bold: true, color: chartInk || "#666666" });
    const plot = { x: left + 44, y: y + 34, w: width - 58, h: chartH - 62 };
    const max = niceMax(Math.max(0, ...bars.flatMap((row) => series.map((item) => row.values[item.key]))));
    for (let i = 0; i <= 4; i++) {
      const gy = plot.y + plot.h - (plot.h * i) / 4;
      doc.moveTo(plot.x, gy).lineTo(plot.x + plot.w, gy).lineWidth(0.5).strokeColor(i ? "#D5D5D5" : chartInk || "#555555").stroke();
      write(num((max * i) / 4), left + 4, gy - 3, 35, { size: 7, align: "right", color: chartInk || ink });
    }
    const slot = plot.w / Math.max(bars.length, 1);
    const bw = series.length > 1 ? Math.min(22, slot * 0.34) : Math.min(34, slot * 0.6);
    bars.forEach((row, i) => {
      const cx = plot.x + slot * (i + 0.5);
      series.forEach((item, j) => {
        const value = row.values[item.key];
        const h = (plot.h * value) / max;
        const bx = cx - (bw * series.length) / 2 + j * bw;
        if (h > 0) doc.rect(bx, plot.y + plot.h - h, Math.max(1, bw - 1), h).fill(item.color);
        if (look.chart.values) write(num(value), bx - 6, plot.y + plot.h - h - 9, bw + 11, { size: 6.5, color: item.color, align: "center" });
      });
      write(name(row.label), cx - slot / 2 + 2, plot.y + plot.h + 5, slot - 4, { size: 7, align: "center", lines: 2, color: chartInk || ink });
    });
    y += chartH + 12;
  }

  // Ranked table and map
  if (lower) {
    if (bottom - y < 150) newPage();
    const both = pdf.showRanked && map.length > 0;
    // Upright pages stack the two when there is room.
    const stacked = both && pdf.orientation === "portrait" && bottom - y > 340;
    const beside = both && !stacked;
    const half = beside ? width * 0.52 : width;
    const room = bottom - y - 16;
    const lowH = stacked ? room * 0.4 : room;
    const tableX = beside && pdf.mapSide === "left" ? left + width - half : left;
    const mapX = beside && pdf.mapSide === "right" ? left + half + 14 : left;
    const mapW = beside ? width - half - 14 : width;
    const mapY = stacked ? y + lowH + 32 : y;
    const mapH = stacked ? bottom - mapY - 16 : room;

    if (pdf.showRanked) {
      write(look.headings.ranked === defaultTotalsSettings.headings.ranked ? `${chart.what} by ${data.groupLabel.toLowerCase()}` : chart.ranked, tableX, y, half, { size: 10, bold: true });
      const rowH = 13;
      const fit = Math.max(1, Math.floor(lowH / rowH) - 1);
      const listed = data.table.slice(0, fit);
      const vw = Math.min(beside ? 75 : 110, (half * 0.45) / series.length);
      const cols = [22, half - 22 - vw * series.length, ...series.map(() => vw)];
      const mini = (cells: string[], top: number, head: boolean, shade: boolean) => {
        if (head || shade) doc.rect(tableX, top, half, rowH).fill(head ? "#E3E3E3" : "#F5F5F5");
        let x = tableX;
        cells.forEach((text, i) => {
          write(text, x + 4, top + 3.5, cols[i] - 8, { size: 7.5, bold: head, align: i > 1 ? "right" : "left" });
          x += cols[i];
        });
      };
      mini(["", data.groupLabel, ...series.map((item) => item.label)], y + 16, true, false);
      listed.forEach((row, i) => mini([String(i + 1), name(row.label), ...series.map((item) => num(row.values[item.key]))], y + 16 + rowH * (i + 1), false, look.stripes && i % 2 === 1));
      const end = y + 16 + rowH * (listed.length + 1);
      doc.lineWidth(0.6).rect(tableX, y + 16, half, rowH * (listed.length + 1)).strokeColor("#CCCCCC").stroke();
      if (data.table.length > fit && end + 12 < bottom + 6) {
        write(`${data.table.length - fit} more${pdf.showFull ? " on the next page" : " not shown"}`, tableX, end + 4, half, { size: 7.5, color: "#666666" });
      }
    }

    if (map.length) {
      const { none, zero, views } = data.mapKey;
      const what = labelOf(data, chart.metric);
      const values = new Map<string, number>();
      const names = new Map<string, string>();
      for (const item of data.map) {
        if (!item.shape) continue;
        values.set(item.shape, (values.get(item.shape) ?? 0) + item.values[chart.metric]);
        names.set(item.shape, item.country);
      }
      const shown = map.filter((shape) => values.has(shape.n));
      const fixed = pdf.mapArea === "auto" || pdf.mapArea === "World" ? "" : pdf.mapArea;
      const focus = pdf.mapArea === "auto" ? data.mapKey.focus : fixed ? focusOn(fixed, map.filter((s) => s.c === fixed), shown.filter((s) => s.c === fixed), fixed) : null;
      write(`Map${focus ? ` of ${focus.name}` : ""}: ${what} by ${look.groups.country.toLowerCase()}`, mapX, mapY, mapW, { size: 10, bold: true });
      const keys = look.map.legend ? [...chart.bands.map((band) => [band.color, band.label]), [zero, `Reports, but 0 ${what.toLowerCase()}`], [none, "No reports"]] : [];
      let kx = 0;
      let ky = 0;
      const placed = keys.map(([color, label]) => {
        const w = Math.min(mapW, measure(label, 7) + 18);
        if (kx && kx + w > mapW) {
          kx = 0;
          ky += 11;
        }
        const spot = { color, label, w, x: kx, y: ky };
        kx += w;
        return spot;
      });
      const legendH = keys.length ? Math.max(34, ky + 23) : 0;
      const [x0, y0, x1, y1] = focus ? focus.box : views.World;
      const inside = new Set(focus?.inside ?? []);
      const outside = fade(none);
      const box = { x: mapX, y: mapY + 16, w: mapW, h: mapH - legendH };
      if (!beside) box.h = Math.min(box.h, (box.w * (y1 - y0)) / (x1 - x0) + 10);
      const scale = Math.min(box.w / (x1 - x0), box.h / (y1 - y0));
      const small = focus ? 6 / scale : 60;
      const ox = box.x + (box.w - (x1 - x0) * scale) / 2 - x0 * scale;
      const oy = box.y + (box.h - (y1 - y0) * scale) / 2 - y0 * scale;
      const dotted = (shape: (typeof map)[number]) => !shape.d || (look.map.dots && (focus ? Math.max(shape.b[2] - shape.b[0], shape.b[3] - shape.b[1]) : shape.b[2] - shape.b[0]) < small);
      doc.save();
      doc.rect(box.x, box.y, box.w, box.h).fill("#FBFBFB");
      doc.rect(box.x, box.y, box.w, box.h).clip();
      doc.translate(ox, oy).scale(scale);
      const edge = (focus ? 0.5 : 0.25) / scale;
      // Colored countries go last so their outlines stay whole.
      for (const shape of map) {
        if (!shape.d || values.has(shape.n)) continue;
        doc.path(shape.d).lineWidth(edge).fillAndStroke(focus && !inside.has(shape.n) ? outside : none, "#FFFFFF");
      }
      for (const shape of shown) {
        if (shape.d) doc.path(shape.d).lineWidth(edge).fillAndStroke(mapColor(values.get(shape.n)!, chart.bands, zero), focus ? "#777777" : "#FFFFFF");
      }
      for (const shape of shown) {
        if (dotted(shape)) doc.circle(shape.p[0], shape.p[1], 2 / scale).lineWidth(0.4 / scale).fillAndStroke(mapColor(values.get(shape.n)!, chart.bands, zero), "#333333");
      }
      doc.restore();
      if (focus && look.map.names) {
        const taken: number[][] = [];
        const size = 6.5;
        for (const shape of [...shown].sort((a, b) => values.get(b.n)! - values.get(a.n)!)) {
          const text = shortName(names.get(shape.n)!);
          const w = measure(text, size) + 4;
          const h = 8;
          const cx = ox + shape.p[0] * scale;
          const cy = oy + shape.p[1] * scale;
          if (cx < box.x || cx > box.x + box.w || cy < box.y || cy > box.y + box.h) continue;
          // Names go on countries big enough to hold them, so they do not hide the colors.
          const sw = (shape.b[2] - shape.b[0]) * scale, sh = (shape.b[3] - shape.b[1]) * scale;
          const fits = !dotted(shape) && sw >= w * 1.1 && sh >= h * 1.8;
          if (!fits && shown.length > 1) continue;
          const spots = fits ? [[cx - w / 2, cy - h / 2]] : [[ox + shape.b[2] * scale + 4, cy - h / 2], [ox + shape.b[0] * scale - w - 4, cy - h / 2]];
          const spot = spots
            .map(([x, top]) => [Math.min(Math.max(x, box.x + 2), box.x + box.w - w - 2), Math.min(Math.max(top, box.y + 2), box.y + box.h - h - 2)])
            .find(([x, top]) => !taken.some((t) => x < t[2] && x + w > t[0] && top < t[3] && top + h > t[1]));
          if (!spot) continue;
          taken.push([spot[0], spot[1], spot[0] + w, spot[1] + h]);
          const color = fits ? inkOn(mapColor(values.get(shape.n)!, chart.bands, zero)) : ink;
          write(text, spot[0] - 2, spot[1] + 1.3, w + 4, { size, align: "center", color });
        }
      }
      doc.lineWidth(0.6).rect(box.x, box.y, box.w, box.h).strokeColor("#CCCCCC").stroke();
      for (const spot of placed) {
        const top = box.y + box.h + 6 + spot.y;
        doc.lineWidth(0.4).rect(box.x + spot.x, top, 7, 7).fillAndStroke(spot.color, "#999999");
        write(spot.label, box.x + spot.x + 10, top + 0.5, spot.w, { size: 7, color: "#444444" });
      }
    }
  }

  // Full breakdown
  if (pdf.showFull) {
    if (pdf.showChart || lower || bottom - y < 120) {
      newPage();
      write(`${data.title} - ${data.subtitle}`, left, y, width, { size: 11, bold: true });
      y += 20;
    }
    if (look.headings.full !== defaultTotalsSettings.headings.full) {
      write(chart.full, left, y, width, { size: 10, bold: true });
      y += 16;
    }
    const columns = data.metrics.length + (look.showReports ? 1 : 0);
    const first = Math.min(130, width * 0.2);
    const cw = (width - first) / columns;
    const widths = [first, ...Array<number>(columns).fill(cw)];
    const header = [data.groupLabel, ...data.metrics.map((item) => item.label), ...(look.showReports ? [labels.reports] : [])];
    const line = (cells: string[], kind: "head" | "body" | "total", shade = false) => {
      const h = kind === "head" ? 32 : 15;
      if (y + h > bottom) {
        newPage();
        line(header, "head");
      }
      let x = left;
      cells.forEach((text, i) => {
        const fill = kind === "head" ? (data.metrics[i - 1]?.color ?? look.headerColor) : kind === "total" ? "#E3E3E3" : shade ? "#F5F5F5" : "#FFFFFF";
        doc.lineWidth(0.5).rect(x, y, widths[i], h).fillAndStroke(fill, "#D0D0D0");
        const size = kind === "head" ? 7 : i ? fitted(text, widths[i] - 6, 8, 5.5) : 8;
        write(text, x + 3, y + (kind === "head" ? 6 : 4.5), widths[i] - 6, { size, bold: kind !== "body", color: kind === "head" ? inkOn(fill) : ink, align: !i ? "left" : kind === "head" ? "center" : "right", lines: kind === "head" ? 3 : 1 });
        x += widths[i];
      });
      y += h;
    };
    line(header, "head");
    data.table.forEach((row, i) => line([name(row.label), ...data.metrics.map((item) => num(row.values[item.key])), ...(look.showReports ? [num(row.reports)] : [])], "body", look.stripes && i % 2 === 1));
    line([labels.total.toUpperCase(), ...data.metrics.map((item) => num(data.totals[item.key])), ...(look.showReports ? [num(data.reports)] : [])], "total");
  }
  const notes = [pdf.showNote && data.source === "combined" ? countingNote : "", pdf.note].filter(Boolean);
  if (notes.length && !pdf.showFull && lower) newPage();
  for (const note of notes) {
    doc.font(plain).fontSize(8);
    if (y + 12 + doc.heightOfString(safe(note), { width }) > bottom) newPage();
    doc.fillColor("#666666").text(safe(note), left, y + 10, { width });
    y = doc.y;
  }

  const footer = [pdf.footer, pdf.showFooterDate ? date(new Date().toISOString()) : ""].filter(Boolean).join(" | ");
  const pages = doc.bufferedPageRange().count;
  for (let i = 0; i < pages; i++) {
    doc.switchToPage(i);
    if (footer) write(footer, left + (pdf.showPageNumbers ? 70 : 0), doc.page.height - 22, width - (pdf.showPageNumbers ? 140 : 0), { size: 7.5, color: "#777777", align: "center" });
    if (pdf.showPageNumbers) write(`Page ${i + 1} of ${pages}`, left + width - 70, doc.page.height - 22, 70, { size: 7.5, color: "#777777", align: "right" });
  }
  doc.end();
  return done;
}
