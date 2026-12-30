import type { Prisma } from "@prisma/client";
import { canonicalCountry, regionForCountry } from "./geography.js";
import { jotformAnswers, jotformCountry, jotformSubmitter } from "./jotformAnswers.js";
import { isDemoId, prisma } from "./prisma.js";
import { periodParts, toEntry, type Compiled } from "./reportCompile.js";
import { detailInclude } from "./reportFields.js";
import { defaultReportSettings, reportSettings, type ReportSettings, type SourceKind } from "./reportSettings.js";

// Default naming convention for every report file (the Super Admin can change it):
//   GBTF_<period>_<document>_<place>_<person>_<reference>[_<attachment>].<ext>
// The ISO 8601 period comes first so files sort by date. Underscores separate parts, hyphens join words,
// and only plain ASCII is used so names survive email, phones, and every operating system.

export type Naming = ReportSettings["naming"];
const standard = defaultReportSettings.naming;

export const namingRules = async () => (await reportSettings()).naming;

const extensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "application/pdf": "pdf",
};

export function namePart(value: string | null | undefined, max = 32, rules: Naming = standard) {
  const words = String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (rules.letterCase === "lower") return lower;
      if (rules.letterCase === "upper") return word.toUpperCase();
      if (index && ["and", "of", "the"].includes(lower)) return lower;
      // Keep deliberate capitals such as "eSwatini" or "McKay".
      if (/[a-z]/.test(word) && /[A-Z]/.test(word.slice(1))) return word;
      return lower[0].toUpperCase() + lower.slice(1);
    });
  let part = "";
  for (const word of words) {
    const next = part ? `${part}${rules.wordSeparator}${word}` : word;
    if (next.length > max) return part || word.slice(0, max);
    part = next;
  }
  return part;
}

const cased = (value: string, rules: Naming) => (rules.letterCase === "lower" ? value.toLowerCase() : rules.letterCase === "upper" ? value.toUpperCase() : value);
const glue = (rules: Naming, ...words: string[]) => cased(words.filter(Boolean).join(rules.wordSeparator), rules);

function build(template: string, parts: Record<string, string>, rules: Naming, demo = false) {
  const pieces = [...template.matchAll(/\{(\w+)\}|([^{}_\s.]+)/g)].map(([, token, literal]) => (token ? (parts[token] ?? "") : namePart(literal, 32, rules)));
  // Demo files stay marked whatever the template says.
  if (demo) pieces.splice(template.trimStart().startsWith("{prefix}") ? 1 : 0, 0, "DEMO");
  const name = pieces.filter(Boolean).join(rules.separator);
  return name ? name.slice(0, 180) : "Report";
}

const prefixOf = (rules: Naming) => cased(rules.prefix.replace(/[^A-Za-z0-9]+/g, rules.wordSeparator).replace(/^[-_]+|[-_]+$/g, ""), rules);
const isoDay = (time: number | Date) => new Date(time).toISOString().slice(0, 10);
const quarterOf = (day: string) => `${day.slice(0, 4)}-Q${Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1}`;

function dayPart(day: string, rules: Naming) {
  if (rules.dateStyle === "compact") return day.replaceAll("-", "");
  return rules.dateStyle === "dmy" ? day.split("-").reverse().join("-") : day;
}

// Demo ids share a prefix, so the reference comes from the end.
export const reportReference = (id: string, length = 6) => id.replace(/[^A-Za-z0-9]/g, "").slice(-length).toUpperCase();

export const namingSelect = {
  id: true,
  reportType: true,
  status: true,
  submittedAt: true,
  rawJson: true,
  country: { select: { name: true, region: { select: { name: true } } } },
  region: { select: { name: true } },
  user: { select: { email: true, profile: { select: { firstName: true, lastName: true } } } },
  attachments: { select: { fileId: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
  ...detailInclude,
} satisfies Prisma.ReportSelect;

type Named = Parameters<typeof toEntry>[0] & {
  rawJson?: unknown;
  user?: { profile?: { firstName: string; lastName: string } | null } | null;
};

export function reportStem(report: Named, rules: Naming = standard) {
  const entry = toEntry(report, report.rawJson, true);
  const profile = report.user?.profile;
  const day = isoDay(entry?.start ?? report.submittedAt);
  const period = entry?.quarterly ? cased(quarterOf(day), rules) : dayPart(day, rules);
  const director = report.reportType === "REGIONAL_DIRECTOR" || report.reportType === "CONTINENTAL_DIRECTOR";
  const country = entry ? entry.country : canonicalCountry(report.country?.name ?? jotformCountry(report.rawJson));
  const region = entry ? entry.region : report.region?.name || report.country?.region?.name || regionForCountry(country);
  const place = entry ? (director ? entry.region || entry.country : entry.country || entry.region) : country || report.region?.name || "";
  const author = entry?.person || (report.rawJson ? jotformSubmitter(report.rawJson) : "");
  const person = (author.includes("@") ? "" : namePart(author, 32, rules)) || (profile ? namePart(`${profile.firstName} ${profile.lastName}`, 32, rules) : "");
  return build(
    rules.report,
    {
      prefix: prefixOf(rules),
      period,
      type: namePart(rules.types[report.reportType], 48, rules),
      place: namePart(place, 36, rules),
      country: namePart(country, 36, rules),
      region: namePart(region, 36, rules),
      person,
      church: namePart(entry?.church, 32, rules),
      ref: cased(reportReference(report.id, rules.referenceLength), rules),
    },
    rules,
    isDemoId(report.id),
  );
}

export const reportPdfName = (report: Named, rules: Naming = standard) => `${reportStem(report, rules)}.pdf`;

function extensionOf(original: string, mime?: string) {
  if (mime && extensions[mime]) return extensions[mime];
  const found = /\.([A-Za-z0-9]{1,5})$/.exec(original)?.[1].toLowerCase() ?? "";
  return found === "jpeg" ? "jpg" : found;
}

const imageExtensions = new Set(["jpg", "png", "gif", "webp", "heic", "heif"]);

// Numbers photos and other attachments separately, in the order they were attached.
export function attachmentNames(stem: string, files: { name: string; mime?: string }[], rules: Naming = standard) {
  const counts = { photo: 0, attachment: 0 };
  return files.map((file) => {
    const extension = extensionOf(file.name, file.mime);
    const suffix = extension ? `.${extension}` : "";
    const kind = (file.mime ? file.mime.startsWith("image/") : imageExtensions.has(extension)) ? "photo" : "attachment";
    counts[kind] += 1;
    if (!rules.renameAttachments) {
      // Original names go into download headers, so only safe characters are kept.
      const kept = file.name.replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/[^A-Za-z0-9 ._()\-]+/g, "_").replace(/^[\s._]+/, "").slice(0, 120).trim();
      if (kept) return `${kept}${suffix}`;
    }
    const word = namePart(kind === "photo" ? rules.photoWord : rules.attachmentWord, 24, rules);
    return `${stem}${rules.separator}${word}${rules.wordSeparator}${String(counts[kind]).padStart(2, "0")}${suffix}`;
  });
}

// Maps "<question>-<index>" to the standard name of each file in an imported report.
export function importedAttachmentNames(report: Named, rules: Naming = standard) {
  const files = jotformAnswers(report.rawJson).flatMap((answer) => answer.files.map((file, index) => ({ key: `${answer.key}-${index}`, name: file.name })));
  const names = attachmentNames(reportStem(report, rules), files, rules);
  return new Map(files.map((file, index) => [file.key, names[index]]));
}

export async function storedAttachmentNames(report: Named & { attachments: { fileId: string }[] }) {
  const ids = report.attachments.map((item) => item.fileId);
  const found = new Map((await prisma.uploadedFile.findMany({ where: { id: { in: ids } } })).map((file) => [file.id, file]));
  const files = ids.flatMap((id) => found.get(id) ?? []);
  const rules = await namingRules();
  const names = attachmentNames(reportStem(report, rules), files.map((file) => ({ name: file.originalName, mime: file.mimeType })), rules);
  return new Map(files.map((file, index) => [file.id, { file, name: names[index] }]));
}

// Standard names for uploaded files that belong to a report. The uploaded name stays stored unchanged.
export async function namesForFiles(fileIds: string[]) {
  const names = new Map<string, string>();
  if (!fileIds.length) return names;
  const reports = await prisma.report.findMany({
    where: { attachments: { some: { fileId: { in: fileIds } } } },
    orderBy: { createdAt: "asc" },
    select: namingSelect,
  });
  for (const report of reports) {
    for (const [id, item] of await storedAttachmentNames(report)) if (!names.has(id)) names.set(id, item.name);
  }
  return names;
}

function compiledPeriod(data: Compiled, rules: Naming) {
  const parts = periodParts(+new Date(`${data.from}T00:00:00Z`), data.layout?.yearStart ?? 1);
  const span = `${dayPart(data.from, rules)}-to-${dayPart(data.to, rules)}`;
  if (data.period === "month") return rules.dateStyle === "compact" ? data.from.slice(0, 7).replace("-", "") : rules.dateStyle === "dmy" ? `${data.from.slice(5, 7)}-${data.from.slice(0, 4)}` : data.from.slice(0, 7);
  if (data.period === "quarter") return cased(`${parts.year}-Q${parts.quarter}`, rules);
  if (data.period === "half") return cased(`${parts.year}-H${parts.half}`, rules);
  if (data.period === "year") return parts.year;
  return (data.period === "named" && namePart(data.named, 40, rules)) || cased(span, rules);
}

export function compiledFilename(data: Compiled, rules: Naming = standard) {
  const area = data.area.length > 1 ? glue(rules, namePart(data.area[0], 28, rules), "and", String(data.area.length - 1), "More") : namePart(data.area[0], 36, rules);
  const regrouped = (data.options.defaultGroup ?? data.options.groups[0]?.value) !== data.group;
  return build(
    rules.compiled,
    {
      prefix: prefixOf(rules),
      period: compiledPeriod(data, rules),
      document: namePart(rules.compiledWord, 32, rules),
      area,
      source: namePart(rules.sources[data.source as SourceKind], 48, rules),
      group: regrouped ? glue(rules, "By", namePart(data.groupLabel, 32, rules)) : "",
      status: data.status === "approved" ? namePart("Approved", 32, rules) : "",
      date: dayPart(data.generatedAt ?? isoDay(Date.now()), rules),
    },
    rules,
    data.demo,
  );
}

// The totals report in the admin portal follows the same naming pattern as compiled reports.
export function totalsFilename(input: { period: string; named: string; from: string; to: string; area: string; source: string; approved: boolean; yearStart: number; document: string }, rules: Naming = standard) {
  const data = { period: input.period, named: input.named, from: input.from, to: input.to, layout: { yearStart: input.yearStart } } as unknown as Compiled;
  return build(
    rules.compiled,
    {
      prefix: prefixOf(rules),
      period: input.period === "all" ? cased("All-Time", rules) : compiledPeriod(data, rules),
      document: namePart(input.document, 32, rules),
      area: namePart(input.area, 36, rules),
      source: namePart(input.source, 48, rules),
      status: input.approved ? namePart("Approved", 32, rules) : "",
      date: dayPart(isoDay(Date.now()), rules),
    },
    rules,
    false,
  );
}

export function exportFilename(document: string, now = new Date(), rules: Naming = standard) {
  return `${build(rules.export, { prefix: prefixOf(rules), date: dayPart(isoDay(now), rules), document: namePart(document.replace(/^\s*gbtf\b/i, ""), 48, rules) || "Export" }, rules)}.csv`;
}
