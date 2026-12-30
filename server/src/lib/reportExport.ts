import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import { normalizeLanguage } from "./languages.js";
import { appLinks, documentLink, stampAppLink } from "./appLinks.js";
import { prisma } from "./prisma.js";
import type { Compiled } from "./reportCompile.js";
import { translateShared, withTranslationBudget } from "./translate.js";

const asset = (name: string) => path.join(path.dirname(fileURLToPath(import.meta.url)), "../../assets", name);

// The built-in PDF fonts cover Western European characters only.
const printable = /^[\u0000-\u00ff\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u2013\u2014\u2018-\u201e\u2022\u2026\u20ac]*$/;

export function safe(text: string) {
  const value = text.replace(/[\u00a0\u2000-\u200b\u202f]/g, " ").replace(/[\u200e\u200f]/g, "");
  if (printable.test(value)) return value;
  return [...value]
    .map((char) => (printable.test(char) ? char : char.normalize("NFD").replace(/[\u0300-\u036f]/g, "")))
    .join("")
    .replace(/[^\u0000-\u00ff\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u2013\u2014\u2018-\u201e\u2022\u2026\u20ac]/g, "?");
}

export async function exportLanguage(code: string | undefined, pdf: boolean) {
  const lang = normalizeLanguage(code);
  if (lang === "en") return "en";
  const known = await prisma.appLanguage.findFirst({ where: { code: lang, enabled: true }, select: { rtl: true } });
  if (!known || (pdf && known.rtl)) return "en";
  return lang;
}

function formatDate(value: string, lang: string, options: Intl.DateTimeFormatOptions = { year: "numeric", month: "short", day: "numeric" }) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  try {
    return new Intl.DateTimeFormat(lang, { ...options, timeZone: "UTC", calendar: "gregory" }).format(date);
  } catch {
    return value;
  }
}

export function reportDate(value: string, lang: string, style: Compiled["layout"]["dateFormat"]) {
  const [year, month, day] = value.slice(0, 10).split("-");
  if (style === "iso") return `${year}-${month}-${day}`;
  if (style === "dmy") return `${day}/${month}/${year}`;
  if (style === "mdy") return `${month}/${day}/${year}`;
  return formatDate(value, lang, { year: "numeric", month: style === "long" ? "long" : "short", day: "numeric" });
}

export const reportSpan = (data: Compiled, lang: string) => {
  const span = `${reportDate(data.from, lang, data.layout.dateFormat)} - ${reportDate(data.to, lang, data.layout.dateFormat)}`;
  return data.named ? `${data.named} (${span})` : span;
};

function monthLabel(value: string, quarterly: boolean, lang: string) {
  if (quarterly) return `Q${Math.floor((Number(value.slice(5, 7)) - 1) / 3) + 1} ${value.slice(0, 4)}`;
  return formatDate(`${value}-01`, lang, { year: "numeric", month: "long" });
}

async function sheet(data: Compiled, lang: string) {
  const { layout } = data;
  const places = data.group === "country" || data.group === "region";
  const fixed = [layout.tagline, layout.footer, layout.note, data.title, data.groupLabel, layout.total, layout.unspecified, "Demo account with sample data", ...data.columns.map((column) => column.label)];
  const wanted = new Set(
    [
      ...fixed,
      ...data.area,
      ...data.facts.flatMap((fact) => (fact.kind === "text" ? [fact.label, fact.value] : [fact.label])),
      ...(places ? data.rows.map((row) => row.label) : []),
    ].filter(Boolean),
  );
  const words = new Map<string, string>();
  if (lang !== "en") {
    const list = [...wanted];
    const result = await withTranslationBudget(() => Promise.all(list.map((text) => translateShared("UiString", text, "en", lang))), 5000);
    result.value.forEach((item, index) => words.set(list[index], item.text));
  }
  const t = (text: string) => words.get(text) ?? text;
  const name = (label: string) => (!label ? t(layout.unspecified) : data.group === "month" ? monthLabel(label, data.quarterly, lang) : places ? t(label) : label);

  const lines = data.facts.map((fact) => ({
    label: t(fact.label),
    value:
      fact.kind === "period" ? reportSpan(data, lang)
      : fact.kind === "area" ? data.area.map(t).join(", ")
      : fact.kind === "text" ? t(fact.value)
      : fact.kind === "top" && data.top ? `${name(data.top.label)} (${data.top.value})`
      : fact.value,
  }));
  return {
    tagline: t(layout.tagline),
    title: t(data.title),
    note: data.demo ? t("Demo account with sample data") : "",
    lines,
    header: [t(data.groupLabel), ...data.columns.map((column) => t(column.label))],
    rows: data.rows.map((row) => [name(row.label), ...row.values.map(String)]),
    total: [t(layout.total).toLocaleUpperCase(lang), ...data.total.map(String)],
    closing: t(layout.note),
    footer: [t(layout.footer), layout.showFooterDate ? reportDate(data.generatedAt, lang, layout.dateFormat) : ""].filter(Boolean).join(" | "),
  };
}
type Sheet = Awaited<ReturnType<typeof sheet>>;

// ---------- CSV ----------

export function cell(value: string) {
  // A leading apostrophe stops spreadsheets from running typed names as formulas.
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n;]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export async function compiledCsv(data: Compiled, code?: string) {
  const doc = await sheet(data, await exportLanguage(code, false));
  const lines = [[doc.title], ...(doc.note ? [[doc.note]] : []), ...doc.lines.map((line) => [line.label, line.value]), [], doc.header, ...doc.rows, doc.total, ...(doc.closing ? [[], [doc.closing]] : []), ...(doc.footer ? [[], [doc.footer]] : [])];
  const links = await appLinks();
  lines.push([], [links.name, documentLink(links)]);
  return `\ufeff${lines.map((line) => line.map(cell).join(",")).join("\r\n")}\r\n`;
}

// ---------- PDF ----------

async function pdfSheet(data: Compiled, code?: string): Promise<Sheet> {
  const lang = await exportLanguage(code, true);
  const doc = await sheet(data, lang);
  if (lang === "en") return doc;
  const wording = [doc.title, ...doc.header, ...doc.lines.map((line) => line.label), doc.footer].join(" ");
  return safe(wording).includes("?") && !wording.includes("?") ? sheet(data, "en") : doc;
}

export async function compiledPdf(data: Compiled, code?: string) {
  const [content, links] = await Promise.all([pdfSheet(data, code), appLinks()]);
  const { layout } = data;
  const doc = new PDFDocument({ size: layout.pageSize, layout: content.header.length > 7 ? "landscape" : "portrait", margin: 50, bufferPages: true, info: { Title: content.title, Author: layout.organization } });
  const done = new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(chunk as Buffer));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const left = 50;
  const width = doc.page.width - 100;
  const bottom = doc.page.height - 60;
  const ink = "#1D1F27";
  const muted = "#646977";
  const rule = "#C9CCD3";

  const logo = asset("gbtf-wordmark.jpg");
  let y = 44;
  if (layout.showLogo && existsSync(logo)) {
    doc.image(logo, (doc.page.width - 190) / 2, y, { width: 190 });
    y += 78;
  }
  doc.font("Helvetica-Bold").fontSize(18).fillColor(ink).text(safe(layout.organization), left, y, { width, align: "center" });
  if (content.tagline) doc.font("Helvetica").fontSize(11).fillColor(muted).text(safe(content.tagline), left, doc.y + 6, { width, align: "center" });

  doc.font("Helvetica-Bold").fontSize(18).fillColor(ink).text(safe(content.title), left, doc.y + 32, { width });
  if (content.note) doc.font("Helvetica-Oblique").fontSize(10).fillColor("#8A5A00").text(safe(content.note), left, doc.y + 4, { width });
  y = doc.y + 12;
  for (const line of content.lines) {
    doc.font("Helvetica-Bold").fontSize(11).fillColor(ink).text(`${safe(line.label)}: `, left, y, { width, continued: true });
    doc.font("Helvetica").text(safe(line.value));
    y = doc.y + 8;
  }
  y += 10;

  const count = content.header.length - 1;
  const first = count > 5 ? width * 0.24 : count > 2 ? width * 0.36 : width * 0.56;
  const widths = [first, ...Array<number>(count).fill((width - first) / count)];
  const size = count > 5 ? 9 : count > 2 ? 10 : 11;

  const drawRow = (cells: string[], kind: "head" | "body" | "total") => {
    const texts = cells.map(safe);
    doc.font(kind === "body" ? "Helvetica" : "Helvetica-Bold").fontSize(size);
    const height = Math.max(24, ...texts.map((text, index) => doc.heightOfString(text, { width: widths[index] - 14 }) + 12));
    if (y + height > bottom) {
      doc.addPage();
      y = 50;
      if (kind !== "head") drawRow(content.header, "head");
      doc.font(kind === "body" ? "Helvetica" : "Helvetica-Bold").fontSize(size);
    }
    if (kind !== "body") doc.rect(left, y, width, height).fill(kind === "head" ? (layout.tint || "#F4EEFC") : "#F0F1F4");
    let x = left;
    texts.forEach((text, index) => {
      doc.lineWidth(0.7).rect(x, y, widths[index], height).strokeColor(rule).stroke();
      const inner = doc.heightOfString(text, { width: widths[index] - 14 });
      doc.fillColor(ink).text(text, x + 7, y + (height - inner) / 2 + 1, { width: widths[index] - 14, align: index ? "right" : "left" });
      x += widths[index];
    });
    y += height;
  };

  drawRow(content.header, "head");
  for (const row of content.rows) drawRow(row, "body");
  drawRow(content.total, "total");

  if (content.closing) {
    const text = safe(content.closing);
    doc.font("Helvetica").fontSize(10).fillColor(muted);
    if (y + 14 + doc.heightOfString(text, { width }) > bottom) {
      doc.addPage();
      y = 36;
    }
    doc.text(text, left, y + 14, { width });
    y = doc.y;
  }
  if (!content.footer) {
    stampAppLink(doc, links, safe);
    doc.end();
    return done;
  }
  if (y + 40 > doc.page.height - 40) {
    doc.addPage();
    y = 40;
  }
  doc.page.margins.bottom = 0;
  doc.moveTo(left, y + 18).lineTo(left + width, y + 18).lineWidth(0.7).strokeColor("#E4E6EB").stroke();
  doc.font("Helvetica").fontSize(9).fillColor(muted).text(safe(content.footer), left, y + 26, { width, align: "center" });
  stampAppLink(doc, links, safe);
  doc.end();
  return done;
}
