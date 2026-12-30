import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { AppError } from "./errors.js";
import { canonicalCountry, regionForArea, regionForCountry } from "./geography.js";
import { inWorld, prisma } from "./prisma.js";
import { checkTotals, defaultTotalsSettings, inheritedTotals, totalsSchema, totalsTokens, upgradeTotals } from "./totalsSettings.js";

const KEY = "reports.settings";

export const periodKinds = ["month", "quarter", "half", "year", "custom"] as const;
export type PeriodKind = (typeof periodKinds)[number];
export const sourceKinds = ["CHURCH_PLANTER_MONTHLY", "TRAINER_QUARTERLY", "NATIONAL_COORDINATOR", "REGIONAL_DIRECTOR", "CONTINENTAL_DIRECTOR"] as const;
export type SourceKind = (typeof sourceKinds)[number];
export const reportKinds = [...sourceKinds, "OTHER"] as const;
export const groupKinds = ["region", "country", "church", "person", "location", "month", "quarter"] as const;
export type GroupKind = (typeof groupKinds)[number];

export type Metric = { key: string; label: string; field: string; on: boolean };
const metric = (key: string, label: string, field: string, on = true): Metric => ({ key, label, field, on });
const leader = (totalChurches: string, director: boolean): Metric[] => [
  metric("saved", "Saved", "salvations"),
  metric("baptized", "Baptized", "baptisms"),
  metric("newTrainers", "New Trainers", "newTrainers"),
  metric("newChurches", "New Churches/Planters", "newChurchesPlanters"),
  metric("courses", "Courses", "courseCount", false),
  metric("students", "Students", "studentCount", false),
  metric("totalTrainers", "Total Trainers", "totalTrainers", false),
  metric("totalChurches", "Total Churches/Planters", totalChurches, false),
  ...(director ? [metric("coordinators", "National Coordinators", "nationalCoordinatorCount", false)] : []),
];
export const sourceMetrics: Record<SourceKind, Metric[]> = {
  CHURCH_PLANTER_MONTHLY: [metric("saved", "Saved", "peopleSaved"), metric("baptized", "Baptized", "peopleBaptized")],
  TRAINER_QUARTERLY: [metric("courses", "Courses", "courseCount"), metric("students", "Students", "studentCount")],
  NATIONAL_COORDINATOR: leader("totalChurchesPlanters", false),
  REGIONAL_DIRECTOR: leader("churchPlanterCount", true),
  CONTINENTAL_DIRECTOR: leader("churchPlanterCount", true),
};
// Running totals describe one moment, so only the latest value in each group is used.
export const snapshotMetrics = new Set(["totalTrainers", "totalChurches", "coordinators"]);

export const namingTokens = {
  report: ["prefix", "period", "type", "place", "country", "region", "person", "church", "ref"],
  compiled: ["prefix", "period", "document", "area", "source", "group", "status", "date"],
  export: ["prefix", "date", "document"],
};
export const titleTokens = ["year", "period", "area", "source"];
export const emailTokens = ["title", "area", "period", "source", "sender"];

const line = (max = 80) => z.string().trim().max(max, `Use ${max} characters or fewer.`).transform((value) => value.replace(/[\r\n\t]+/g, " "));
const required = (max = 80) => line(max).refine((value) => value.length > 0, "This field is required.");
// File names keep only plain letters and digits.
const fileWord = (max: number) => required(max).refine((value) => /[A-Za-z0-9]/.test(value.normalize("NFKD")), "Use at least one Latin letter or digit.");
const email = z.string().trim().max(200).refine((value) => !value || z.email().safeParse(value).success, "Enter a valid email address.");
const list = z.array(line(200)).max(500).transform((items) => [...new Set(items.filter(Boolean))]);
const template = z.string().trim().min(1).max(200);

const record = <K extends string, V extends z.ZodType>(keys: readonly K[], value: V) =>
  z.object(Object.fromEntries(keys.map((key) => [key, value])) as Record<K, V>);

const schema = z.object({
  naming: z.object({
    prefix: line(20).refine((value) => !value || /[A-Za-z0-9]/.test(value), "Use Latin letters or digits."),
    report: template,
    compiled: template,
    export: template,
    compiledWord: fileWord(30),
    exportWord: fileWord(40),
    separator: z.enum(["_", "-", "."]),
    wordSeparator: z.enum(["-", "_", ""]),
    letterCase: z.enum(["title", "lower", "upper"]),
    dateStyle: z.enum(["iso", "compact", "dmy"]),
    referenceLength: z.number().int().min(4).max(12),
    photoWord: fileWord(20),
    attachmentWord: fileWord(20),
    renameAttachments: z.boolean(),
    types: record(reportKinds, fileWord(40)),
    sources: record(sourceKinds, fileWord(40)),
  }),
  headings: z.object({
    organization: required(100),
    tagline: line(140),
    showLogo: z.boolean(),
    footer: line(120),
    showFooterDate: z.boolean(),
    note: z.string().trim().max(600),
    total: required(30),
    unspecified: required(40),
    showPeriod: z.boolean(),
    showArea: z.boolean(),
    showSource: z.enum(["auto", "always", "never"]),
    showCount: z.boolean(),
    showTop: z.boolean(),
    showReports: z.boolean(),
    sort: z.enum(["name", "highest"]),
    hideEmpty: z.boolean(),
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Choose a valid table color."),
    pageSize: z.enum(["A4", "LETTER"]),
    reportTitles: record(reportKinds, required(80)),
    labels: z.object({ period: required(40), area: required(40), source: required(40), status: required(40), approved: required(60), reports: required(40) }),
    groups: record(groupKinds, z.object({ label: required(40), top: required(50) })),
    continentGroup: required(40),
  }),
  senders: z.object({
    list: z.array(z.object({ id: z.string().trim().min(1).max(40), name: required(80), email, replyTo: email })).max(20),
    notificationSender: z.string().max(40),
    subjectPrefix: line(30),
    preparedBy: z.enum(["none", "user", "fixed"]),
    preparedByLabel: required(40),
    preparedByText: line(120),
    allowEmail: z.boolean(),
    recipients: z.enum(["leaders", "members", "anyone"]),
    emailSubject: required(150),
    emailBody: z.string().trim().min(1).max(1500),
    excluded: list,
  }),
  periods: z.object({
    kinds: record(periodKinds, z.object({ enabled: z.boolean(), label: required(30), title: required(80) })),
    defaultKind: z.enum(periodKinds),
    openOn: z.enum(["current", "previous"]),
    yearStart: z.number().int().min(1).max(12),
    dateBasis: z.enum(["reported", "submitted"]),
    dateFormat: z.enum(["medium", "long", "dmy", "mdy", "iso"]),
    maxCustomDays: z.number().int().min(0).max(36500),
    named: z.array(z.object({ name: required(60), from: z.iso.date(), to: z.iso.date() })).max(30),
  }),
  areas: z.object({
    continentLabel: required(60),
    allLabel: required(60),
    allowNarrowing: z.boolean(),
    defaultGroup: z.object({ all: z.enum(["country", "region", "church", "month"]), region: z.enum(["country", "church", "month"]), country: z.enum(["church", "location", "month"]) }),
    africaOnly: z.boolean(),
    includeUnknown: z.boolean(),
    excluded: list,
    groups: z.array(z.object({ name: required(60), countries: list })).max(30),
    regionOverrides: z.array(z.object({ country: required(80), region: required(60) })).max(100),
  }),
  sources: z.object({
    kinds: record(
      sourceKinds,
      z.object({ enabled: z.boolean(), label: required(50), counted: required(60), columns: z.array(z.object({ key: z.string().max(30), label: required(40), enabled: z.boolean() })).max(12) }),
    ),
    defaultKind: z.enum(sourceKinds),
    channel: z.enum(["both", "app", "jotform"]),
    status: z.enum(["all", "approved"]),
    lockStatus: z.boolean(),
    allowPdf: z.boolean(),
    allowCsv: z.boolean(),
    translateExports: z.boolean(),
  }),
  totals: totalsSchema,
});

export type ReportSettings = z.infer<typeof schema>;

const map = <K extends string, V>(keys: readonly K[], make: (key: K) => V) => Object.fromEntries(keys.map((key) => [key, make(key)])) as Record<K, V>;

const sourceDefaults: Record<SourceKind, [string, string, string]> = {
  CHURCH_PLANTER_MONTHLY: ["Church planters", "Churches Reporting", "Church Planters"],
  TRAINER_QUARTERLY: ["Trainers", "Trainers Reporting", "Trainers"],
  NATIONAL_COORDINATOR: ["National coordinators", "Coordinators Reporting", "National Coordinators"],
  REGIONAL_DIRECTOR: ["Regional directors", "Directors Reporting", "Regional Directors"],
  CONTINENTAL_DIRECTOR: ["Continent directors", "Directors Reporting", "Continent Directors"],
};

export const defaultReportSettings: ReportSettings = {
  naming: {
    prefix: "GBTF",
    report: "{prefix} {period} {type} {place} {person} {ref}",
    compiled: "{prefix} {period} {document} {area} {source} {group} {status}",
    export: "{prefix} {date} {document}",
    compiledWord: "Summary",
    exportWord: "Reports Register",
    separator: "_",
    wordSeparator: "-",
    letterCase: "title",
    dateStyle: "iso",
    referenceLength: 6,
    photoWord: "Photo",
    attachmentWord: "Attachment",
    renameAttachments: true,
    types: {
      CHURCH_PLANTER_MONTHLY: "Church Planter Report",
      TRAINER_QUARTERLY: "Trainer Report",
      NATIONAL_COORDINATOR: "National Coordinator Report",
      REGIONAL_DIRECTOR: "Regional Director Report",
      CONTINENTAL_DIRECTOR: "Continent Director Report",
      OTHER: "Other Report",
    },
    sources: map(sourceKinds, (key) => sourceDefaults[key][2]),
  },
  headings: {
    organization: "Global Baptist Training Foundation",
    tagline: "Taking Biblical Education to Nationals",
    showLogo: true,
    footer: "GBTF Reporting System",
    showFooterDate: true,
    note: "",
    total: "Total",
    unspecified: "Not specified",
    showPeriod: true,
    showArea: true,
    showSource: "auto",
    showCount: true,
    showTop: true,
    showReports: false,
    sort: "name",
    hideEmpty: false,
    accent: "#9111FF",
    pageSize: "A4",
    labels: { period: "Period", area: "Area", source: "Reports from", status: "Status", approved: "Approved reports only", reports: "Reports included" },
    continentGroup: "Area of Operation",
    reportTitles: {
      CHURCH_PLANTER_MONTHLY: "Church Planter Monthly Report",
      TRAINER_QUARTERLY: "Trainer Quarterly Report",
      NATIONAL_COORDINATOR: "National Coordinator Report",
      REGIONAL_DIRECTOR: "Regional Director Report",
      CONTINENTAL_DIRECTOR: "Continent Director Report",
      OTHER: "GBTF Report",
    },
    groups: {
      region: { label: "Region", top: "Top Region" },
      country: { label: "Country", top: "Top Country" },
      church: { label: "Church", top: "Top Church" },
      person: { label: "Name", top: "Top Reporter" },
      location: { label: "Location", top: "Top Location" },
      month: { label: "Month", top: "Top Month" },
      quarter: { label: "Quarter", top: "Top Quarter" },
    },
  },
  senders: {
    list: [{ id: "main", name: "GBTF Reporting System", email: "", replyTo: "" }],
    notificationSender: "",
    subjectPrefix: "GBTF",
    preparedBy: "none",
    preparedByLabel: "Prepared by",
    preparedByText: "",
    allowEmail: true,
    recipients: "leaders",
    emailSubject: "{title} - {area}",
    emailBody: "{sender} shared the {title} for {area} covering {period}. The report is attached.",
    excluded: [],
  },
  periods: {
    kinds: {
      month: { enabled: true, label: "Monthly", title: "GBTF Monthly Report" },
      quarter: { enabled: true, label: "Quarterly", title: "GBTF Quarterly Report" },
      half: { enabled: false, label: "Half-yearly", title: "GBTF Half-Year Report" },
      year: { enabled: true, label: "Yearly", title: "GBTF Annual Report" },
      custom: { enabled: true, label: "Custom", title: "GBTF Compiled Report" },
    },
    defaultKind: "quarter",
    openOn: "current",
    yearStart: 1,
    dateBasis: "reported",
    dateFormat: "medium",
    maxCustomDays: 0,
    named: [],
  },
  areas: {
    continentLabel: "Africa",
    allLabel: "All countries",
    allowNarrowing: true,
    defaultGroup: { all: "country", region: "country", country: "church" },
    africaOnly: false,
    includeUnknown: true,
    excluded: [],
    groups: [],
    regionOverrides: [],
  },
  sources: {
    kinds: map(sourceKinds, (key) => ({
      enabled: true,
      label: sourceDefaults[key][0],
      counted: sourceDefaults[key][1],
      columns: sourceMetrics[key].map((item) => ({ key: item.key, label: item.label, enabled: item.on })),
    })),
    defaultKind: "CHURCH_PLANTER_MONTHLY",
    channel: "both",
    status: "all",
    lockStatus: false,
    allowPdf: true,
    allowCsv: true,
    translateExports: true,
  },
  totals: defaultTotalsSettings,
};

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

function merge(base: unknown, saved: unknown): unknown {
  if (saved === undefined || saved === null) return base;
  if (!isObject(base)) return saved;
  if (!isObject(saved)) return base;
  return Object.fromEntries(Object.entries(base).map(([key, value]) => [key, merge(value, saved[key])]));
}

const fail = (message: string): never => {
  throw new AppError(400, "VALIDATION_ERROR", message);
};

function checkTemplate(value: string, allowed: string[], name: string, needOne = true) {
  const used = [...value.matchAll(/\{([^}]*)\}/g)].map((match) => match[1]);
  const unknown = used.find((token) => !allowed.includes(token));
  if (unknown !== undefined) fail(`${name}: {${unknown}} is not available. Use ${allowed.map((token) => `{${token}}`).join(", ")}.`);
  if (needOne && !used.length) fail(`${name}: include at least one part such as {${allowed[1]}}.`);
}

export const fillTemplate = (value: string, vars: Record<string, string>) => value.replace(/\{(\w+)\}/g, (whole, key: string) => vars[key] ?? whole);

const sectionNames: Record<string, string> = { naming: "File naming", headings: "Headings", senders: "Senders", periods: "Periods", areas: "Areas", sources: "Sources", totals: "Totals Report" };
const readable = (part: string) =>
  /^[A-Z_]+$/.test(part) ? defaultReportSettings.headings.reportTitles[part as keyof ReportSettings["headings"]["reportTitles"]] ?? part : part.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

export function parseReportSettings(input: unknown): ReportSettings {
  const given = isObject(input) && !input.totals && isObject(input.headings) ? { ...input, totals: inheritedTotals(input.headings) } : isObject(input) && input.totals ? { ...input, totals: upgradeTotals(input.totals) } : input;
  const result = schema.safeParse(merge(defaultReportSettings, given));
  if (!result.success) {
    const issue = result.error.issues[0];
    const [section, ...rest] = issue.path.map((part) => (typeof part === "number" ? `row ${part + 1}` : String(part)));
    const where = [sectionNames[section] ?? section, ...rest.filter((part) => part !== "kinds").map(readable)].join(" > ");
    return fail(`${where}: ${issue.message}`);
  }
  const settings = result.data;
  const { naming, senders, periods, areas, sources } = settings;

  checkTemplate(naming.report, namingTokens.report, "Report file name");
  checkTemplate(naming.compiled, namingTokens.compiled, "Compiled report file name");
  checkTemplate(naming.export, namingTokens.export, "Export file name");
  for (const kind of periodKinds) checkTemplate(periods.kinds[kind].title, titleTokens, `${periods.kinds[kind].label} title`, false);
  checkTemplate(senders.emailSubject, emailTokens, "Email subject", false);
  checkTemplate(senders.emailBody, emailTokens, "Email message", false);

  const distinct = (values: string[]) => new Set(values.map((value) => value.toLowerCase())).size === values.length;
  if (!distinct(senders.list.map((item) => item.id)) || !distinct(senders.list.map((item) => item.name))) fail("Each sender needs a different name.");
  if (senders.notificationSender && !senders.list.some((item) => item.id === senders.notificationSender)) senders.notificationSender = "";
  if (senders.preparedBy === "fixed" && !senders.preparedByText) fail("Enter the text for the fixed sender line.");

  if (!periods.kinds[periods.defaultKind].enabled) fail("The default period must be one of the enabled periods.");
  if (!distinct(periods.named.map((item) => item.name))) fail("Each saved period needs a different name.");
  for (const item of periods.named) if (item.to < item.from) fail(`The period "${item.name}" ends before it starts.`);

  if (!distinct(areas.groups.map((group) => group.name))) fail("Each area group needs a different name.");
  for (const group of areas.groups) {
    if (!group.countries.length) fail(`Add at least one country to the area group "${group.name}".`);
    const taken = [group.name].find((name) => regionForCountry(name) || regionForArea(name) || ["whole area", areas.allLabel.toLowerCase(), areas.continentLabel.toLowerCase()].includes(name.toLowerCase()));
    if (taken) fail(`"${taken}" is already the name of a country or region. Choose another name for the area group.`);
  }
  if (!distinct(areas.regionOverrides.map((item) => canonicalCountry(item.country)))) fail("Each country can be moved to only one region.");

  if (!sources.kinds[sources.defaultKind].enabled) fail("The default source must be one of the enabled sources.");
  for (const kind of sourceKinds) {
    const source = sources.kinds[kind];
    const known = new Map(sourceMetrics[kind].map((item) => [item.key, item]));
    const seen = new Set<string>();
    source.columns = source.columns.filter((column) => known.has(column.key) && !seen.has(column.key) && seen.add(column.key));
    for (const item of known.values()) if (!seen.has(item.key)) source.columns.push({ key: item.key, label: item.label, enabled: false });
    if (source.enabled && !source.columns.some((column) => column.enabled)) fail(`Choose at least one column for ${source.label}.`);
  }
  if (!sources.allowPdf && !sources.allowCsv) fail("Allow PDF or CSV downloads, or both.");

  const { totals } = settings;
  for (const key of ["chart", "ranked", "full"] as const) checkTemplate(totals.headings[key], totalsTokens, "Totals Report heading", false);
  const problem = checkTotals(totals);
  if (problem) fail(problem);
  return settings;
}

let cache: { at: number; value: ReportSettings } | null = null;

export async function reportSettings(): Promise<ReportSettings> {
  if (cache && Date.now() - cache.at < 15_000) return cache.value;
  const saved = await inWorld(false, async () => await prisma.systemSetting.findUnique({ where: { key: KEY } }));
  let value = defaultReportSettings;
  if (saved) {
    try {
      value = parseReportSettings(saved.value);
    } catch (error) {
      console.error("Saved report settings are invalid; using defaults.", error);
    }
  }
  cache = { at: Date.now(), value };
  return value;
}

export async function saveReportSettings(input: unknown) {
  const value = parseReportSettings(input);
  const json = value as unknown as Prisma.InputJsonValue;
  await prisma.systemSetting.upsert({ where: { key: KEY }, update: { value: json }, create: { key: KEY, value: json } });
  cache = { at: Date.now(), value };
  return value;
}

export async function resetReportSettings() {
  await prisma.systemSetting.deleteMany({ where: { key: KEY } });
  cache = null;
  return defaultReportSettings;
}
