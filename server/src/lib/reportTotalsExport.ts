import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import { cell, reportDate, safe } from "./reportExport.js";
import { totalsFilename } from "./reportNames.js";
import type { ReportSettings } from "./reportSettings.js";
import { countingNote, type Totals, type TotalsKey } from "./reportTotals.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const num = (value: number) => value.toLocaleString("en-US");

const filterNames = [["continent", "Continent"], ["region", "Region"], ["country", "Country"], ["person", "Planter / Reporter"], ["church", "Church"]] as const;
const textColumns = [["date", "Date"], ["role", "Role"], ["continent", "Continent"], ["region", "Region"], ["country", "Country"], ["person", "Name"], ["church", "Church"], ["coursesCovered", "Courses Covered"], ["contact", "Contact"]] as const;
const sheetCounts: TotalsKey[] = ["saved", "baptized", "totalTrainers", "newTrainers", "totalChurches", "newChurches", "courses", "students"];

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
      document: view === "sheet" ? "Report Sheet" : "Church Planting Report",
    },
    settings.naming,
  );
}

const labelOf = (data: Totals, key: TotalsKey) => data.metrics.find((item) => item.key === key)!.label;
const sourceLabel = (data: Totals) => data.options.sources.find((item) => item.value === data.source)?.label ?? "";

export function totalsCsv(data: Totals, settings: ReportSettings, view: "summary" | "sheet") {
  const date = (value: string) => reportDate(value, "en", settings.periods.dateFormat);
  const head: string[][] = [
    [data.title],
    [data.subtitle],
    ["Start Date", date(data.period.from)],
    ["End Date", date(data.period.to)],
    ...filterNames.filter(([key]) => data.selected[key]).map(([key, label]) => [label, data.selected[key]]),
    ["Reports from", sourceLabel(data)],
    ...(data.status === "approved" ? [["Status", settings.headings.labels.approved]] : []),
    [],
  ];
  const total = settings.headings.total.toUpperCase();
  const body =
    view === "sheet"
      ? [
          [...textColumns.map(([, label]) => label), ...sheetCounts.map((key) => labelOf(data, key)), ...(data.skipped ? ["Not counted (covered by other reports)"] : [])],
          ...data.sheet.map((row) => [
            ...textColumns.map(([key]) => row[key]),
            ...sheetCounts.map((key) => String((row.values as Record<string, number | undefined>)[key] ?? "")),
            ...(data.skipped ? [row.omitted.map((key) => labelOf(data, key as TotalsKey)).join(", ")] : []),
          ]),
          [total, ...textColumns.slice(1).map(() => ""), ...sheetCounts.map((key) => String(data.totals[key]))],
        ]
      : [
          [data.groupLabel, ...data.metrics.map((item) => item.label), "Reports"],
          ...data.table.map((row) => [row.label || settings.headings.unspecified, ...data.metrics.map((item) => String(row.values[item.key])), String(row.reports)]),
          [total, ...data.metrics.map((item) => String(data.totals[item.key])), String(data.reports)],
        ];
  const tail = [...(data.source === "combined" ? [[], [countingNote]] : []), ...(settings.headings.note ? [[], [settings.headings.note]] : [])];
  return `\ufeff${[...head, ...body, ...tail].map((line) => line.map(cell).join(",")).join("\r\n")}\r\n`;
}

type Shape = { n: string; c: string; b: [number, number, number, number]; d: string };
let shapes: Shape[] | null = null;
function worldMap() {
  if (!shapes) {
    const file = path.join(root, "admin", "world-map.json");
    shapes = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Shape[]) : [];
  }
  return shapes;
}

// Frames the continents that hold most of the reports.
function mapFrame(map: Shape[], counts: Map<string, number>, ratio: number) {
  const weight = new Map<string, number>();
  for (const shape of map) if (counts.has(shape.n)) weight.set(shape.c, (weight.get(shape.c) ?? 0) + counts.get(shape.n)!);
  const all = [...weight.values()].reduce((sum, value) => sum + value, 0);
  const shown = new Set([...weight].filter(([, value]) => value >= all * 0.1).map(([name]) => name));
  if (!shown.size) shown.add("Africa");
  const inside = map.filter((shape) => shown.has(shape.c) && shape.b[2] - shape.b[0] > 20 && shape.b[2] - shape.b[0] < 1200);
  let [x0, y0, x1, y1] = [Math.min(...inside.map((s) => s.b[0])), Math.min(...inside.map((s) => s.b[1])), Math.max(...inside.map((s) => s.b[2])), Math.max(...inside.map((s) => s.b[3]))];
  let w = (x1 - x0) * 1.08;
  let h = (y1 - y0) * 1.08;
  if (w / h < ratio) w = h * ratio;
  else h = w / ratio;
  [x0, y0] = [(x0 + x1 - w) / 2, (y0 + y1 - h) / 2];
  return { x: x0, y: y0, w, h };
}

const mix = (share: number) => {
  const from = [198, 232, 200];
  const to = [16, 130, 40];
  return `#${from.map((value, i) => Math.round(value + (to[i] - value) * share).toString(16).padStart(2, "0")).join("")}`;
};

function niceMax(value: number) {
  if (value <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(value / 4));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((m) => m * 4 >= value && Number.isInteger(m)) ?? Math.ceil(value / 4);
  return step * 4;
}

export async function totalsPdf(data: Totals, settings: ReportSettings) {
  const { headings } = settings;
  const date = (value: string) => reportDate(value, "en", settings.periods.dateFormat);
  const doc = new PDFDocument({ size: headings.pageSize, layout: "landscape", margin: 28, info: { Title: `${data.title} - ${data.subtitle}`, Author: headings.organization } });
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
    doc.font(o.bold ? "Helvetica-Bold" : "Helvetica").fontSize(size).fillColor(o.color ?? ink);
    doc.text(safe(text), x, y, { width: w, align: o.align ?? "left", height: size * 1.25 * (o.lines ?? 1), ellipsis: true });
  };

  // Header
  let y = 26;
  const datesW = 150;
  const headW = width - datesW - 12;
  doc.rect(left, y, 70, 34).fill("#0B5394");
  doc.rect(left + 70, y, headW - 70, 34).fill(headings.accent);
  const logo = path.join(root, "admin", "logo.png");
  if (headings.showLogo && existsSync(logo)) {
    doc.circle(left + 35, y + 17, 14).fill("#FFFFFF");
    doc.image(logo, left + 23, y + 5, { fit: [24, 24], align: "center", valign: "center" });
  }
  write(data.title, left + 76, y + 10, headW - 82, { size: 16, bold: true, color: "#FFFFFF", align: "center" });
  doc.lineWidth(0.6).rect(left, y + 34, headW, 20).strokeColor("#999999").stroke();
  write(data.subtitle, left + 6, y + 40, headW - 12, { size: 11, bold: true, align: "center" });
  [["Start Date", date(data.period.from)], ["End Date", date(data.period.to)], ["Reports", num(data.reports)]].forEach(([label, value], i) => {
    const top = y + i * 18;
    doc.rect(left + width - 92, top, 92, 17).fill("#D9D9D9");
    write(label, left + width - datesW, top + 5, 54, { size: 8, align: "right" });
    write(value, left + width - 90, top + 5, 86, { size: 8, align: "right" });
  });
  y += 54;

  // Filters
  const filters: [string, string][] = [["Period", data.period.label], ...filterNames.map(([key, label]): [string, string] => [label, data.selected[key] || "All"]), ["Reports from", sourceLabel(data)]];
  if (data.status === "approved") filters.push(["Status", "Approved only"]);
  doc.rect(left, y, width, 34).fill("#999999");
  const fw = width / filters.length;
  filters.forEach(([label, value], i) => {
    write(label, left + i * fw + 4, y + 5, fw - 8, { size: 7.5, color: "#FFFFFF", align: "center" });
    doc.rect(left + i * fw + 6, y + 16, fw - 12, 13).fill("#434343");
    write(value, left + i * fw + 9, y + 19.5, fw - 18, { size: 7.5, color: "#FFFFFF", align: "center" });
  });
  y += 34;

  // Totals
  const mw = width / data.metrics.length;
  data.metrics.forEach((item, i) => {
    const x = left + i * mw;
    doc.rect(x, y, mw, 44).fill(item.color);
    write(item.label, x + 3, y + 5, mw - 6, { size: 7.5, color: "#FFFFFF", align: "center", lines: 2 });
    write(num(data.totals[item.key]), x + 2, y + 26, mw - 4, { size: 12, bold: true, color: "#FFFFFF", align: "center" });
  });
  y += 54;

  const name = (label: string) => label || headings.unspecified;
  const series: { key: TotalsKey; label: string; color: string }[] = [{ key: "saved", label: "Saved", color: "#4285F4" }, { key: "baptized", label: "Baptized", color: "#EA4335" }];

  // Chart
  const chartH = 170;
  const bars = data.table.slice(0, 14);
  doc.lineWidth(0.6).rect(left, y, width, chartH).fillAndStroke("#F1F1F1", "#CCCCCC");
  write(`Salvations and Baptisms by ${data.groupLabel.toLowerCase()}${data.table.length > bars.length ? ` (first ${bars.length} of ${data.table.length})` : ""}`, left + 10, y + 9, 400, { size: 10, bold: true, color: "#666666" });
  series.forEach((item, i) => {
    const x = left + width - 130 + i * 60;
    doc.rect(x, y + 10, 7, 7).fill(item.color);
    write(item.label, x + 10, y + 10, 48, { size: 8, color: "#555555" });
  });
  const plot = { x: left + 44, y: y + 34, w: width - 58, h: chartH - 62 };
  const max = niceMax(Math.max(0, ...bars.flatMap((row) => series.map((item) => row.values[item.key]))));
  for (let i = 0; i <= 4; i++) {
    const gy = plot.y + plot.h - (plot.h * i) / 4;
    doc.moveTo(plot.x, gy).lineTo(plot.x + plot.w, gy).lineWidth(0.5).strokeColor(i ? "#D5D5D5" : "#555555").stroke();
    write(num((max * i) / 4), left + 4, gy - 3, 35, { size: 7, align: "right" });
  }
  const slot = plot.w / Math.max(bars.length, 1);
  const bw = Math.min(22, slot * 0.34);
  bars.forEach((row, i) => {
    const cx = plot.x + slot * (i + 0.5);
    series.forEach((item, j) => {
      const value = row.values[item.key];
      const h = (plot.h * value) / max;
      const bx = cx - bw + j * bw;
      if (h > 0) doc.rect(bx, plot.y + plot.h - h, bw - 1, h).fill(item.color);
      write(num(value), bx - 6, plot.y + plot.h - h - 9, bw + 11, { size: 6.5, color: item.color, align: "center" });
    });
    write(name(row.label), cx - slot / 2 + 2, plot.y + plot.h + 5, slot - 4, { size: 7, align: "center", lines: 2 });
  });
  y += chartH + 12;

  // Ranked table and map
  const half = width * 0.52;
  const lowH = bottom - y - 16;
  write(`Salvations and Baptisms by ${data.groupLabel.toLowerCase()}`, left, y, half, { size: 10, bold: true });
  write("Map", left + half + 14, y, 200, { size: 10, bold: true });
  const rowH = 13;
  const fit = Math.max(1, Math.floor(lowH / rowH) - 1);
  const listed = data.table.slice(0, fit);
  const cols = [22, half - 22 - 150, 75, 75];
  const mini = (cells: string[], top: number, head: boolean, shade: boolean) => {
    if (head || shade) doc.rect(left, top, half, rowH).fill(head ? "#E3E3E3" : "#F5F5F5");
    let x = left;
    cells.forEach((text, i) => {
      write(text, x + 4, top + 3.5, cols[i] - 8, { size: 7.5, bold: head, align: i > 1 ? "right" : "left" });
      x += cols[i];
    });
  };
  mini(["", data.groupLabel, "Saved", "Baptized"], y + 16, true, false);
  listed.forEach((row, i) => mini([String(i + 1), name(row.label), num(row.values.saved), num(row.values.baptized)], y + 16 + rowH * (i + 1), false, i % 2 === 1));
  doc.lineWidth(0.6).rect(left, y + 16, half, rowH * (listed.length + 1)).strokeColor("#CCCCCC").stroke();
  if (data.table.length > fit && y + 16 + rowH * (listed.length + 1) + 12 < bottom + 6) {
    write(`${data.table.length - fit} more on the next page`, left, y + 20 + rowH * (listed.length + 1), half, { size: 7.5, color: "#666666" });
  }

  const map = worldMap();
  const box = { x: left + half + 14, y: y + 16, w: width - half - 14, h: lowH };
  if (map.length) {
    const values = new Map(data.map.map((item) => [item.country, item.values.saved]));
    const top = Math.max(1, ...values.values());
    const frame = mapFrame(map, new Map(data.map.map((item) => [item.country, item.reports])), box.w / box.h);
    const scale = box.w / frame.w;
    doc.save();
    doc.rect(box.x, box.y, box.w, box.h).fill("#FBFBFB");
    doc.rect(box.x, box.y, box.w, box.h).clip();
    doc.translate(box.x, box.y).scale(scale).translate(-frame.x, -frame.y);
    for (const shape of map) {
      const value = values.get(shape.n);
      doc.path(shape.d).lineWidth(0.4 / scale).fillAndStroke(value === undefined ? "#E6E6E6" : mix(0.15 + (0.85 * value) / top), "#FFFFFF");
    }
    doc.restore();
    doc.lineWidth(0.6).rect(box.x, box.y, box.w, box.h).strokeColor("#CCCCCC").stroke();
    doc.rect(box.x + 4, box.y + box.h - 18, 150, 14).fill("#FFFFFF");
    write("Saved  0", box.x + 8, box.y + box.h - 14, 40, { size: 7 });
    for (let i = 0; i < 10; i++) doc.rect(box.x + 42 + i * 7, box.y + box.h - 14, 7, 6).fill(mix(0.15 + (0.85 * i) / 9));
    write(num(top), box.x + 114, box.y + box.h - 14, 38, { size: 7 });
  }

  const footer = [headings.footer, headings.showFooterDate ? date(new Date().toISOString()) : ""].filter(Boolean).join(" | ");
  const stamp = () => footer && write(footer, left, doc.page.height - 22, width, { size: 7.5, color: "#777777", align: "center" });
  stamp();

  // Full breakdown
  const newPage = () => {
    doc.addPage();
    doc.page.margins.bottom = 0;
    y = 28;
    stamp();
  };
  newPage();
  write(`${data.title} - ${data.subtitle}`, left, y, width, { size: 11, bold: true });
  y += 20;
  const first = 130;
  const cw = (width - first) / (data.metrics.length + 1);
  const widths = [first, ...data.metrics.map(() => cw), cw];
  const header = [data.groupLabel, ...data.metrics.map((item) => item.label), "Reports"];
  const line = (cells: string[], kind: "head" | "body" | "total", shade = false) => {
    const h = kind === "head" ? 32 : 15;
    if (y + h > bottom) {
      newPage();
      line(header, "head");
    }
    let x = left;
    cells.forEach((text, i) => {
      const fill = kind === "head" ? (data.metrics[i - 1]?.color ?? "#434343") : kind === "total" ? "#E3E3E3" : shade ? "#F5F5F5" : "#FFFFFF";
      doc.lineWidth(0.5).rect(x, y, widths[i], h).fillAndStroke(fill, "#D0D0D0");
      write(text, x + 3, y + (kind === "head" ? 6 : 4.5), widths[i] - 6, { size: kind === "head" ? 7 : 8, bold: kind !== "body", color: kind === "head" ? "#FFFFFF" : ink, align: !i ? "left" : kind === "head" ? "center" : "right", lines: kind === "head" ? 3 : 1 });
      x += widths[i];
    });
    y += h;
  };
  line(header, "head");
  data.table.forEach((row, i) => line([name(row.label), ...data.metrics.map((item) => num(row.values[item.key])), num(row.reports)], "body", i % 2 === 1));
  line([headings.total.toUpperCase(), ...data.metrics.map((item) => num(data.totals[item.key])), num(data.reports)], "total");
  for (const note of [data.source === "combined" ? countingNote : "", headings.note].filter(Boolean)) {
    doc.font("Helvetica").fontSize(8);
    if (y + 12 + doc.heightOfString(safe(note), { width }) > bottom) newPage();
    doc.fillColor("#666666").text(safe(note), left, y + 10, { width });
    y = doc.y;
  }
  doc.end();
  return done;
}
