import { Prisma, type ReportStatus, type ReportType } from "@prisma/client";
import { z } from "zod";
import { AppError } from "./errors.js";
import { shapeFor } from "./worldMap.js";
import { canonicalCountry, regionForArea, regionForCountry } from "./geography.js";
import { answerText, jotformDate, jotformStatus, rawParts } from "./jotformAnswers.js";
import { layouts } from "./jotformSync.js";
import { inDemoWorld, prisma } from "./prisma.js";
import { hasFullDataAccess, reportScope, scopedWhere, type ReportScope } from "./reportAccess.js";
import { detailInclude, reportDetail, reportName } from "./reportFields.js";
import { defaultReportSettings, fillTemplate, periodKinds, reportSettings, snapshotMetrics, sourceKinds, sourceMetrics, type GroupKind, type PeriodKind, type ReportSettings, type SourceKind } from "./reportSettings.js";
import type { AccessClaims } from "./tokens.js";

const DAY = 86_400_000;
export const NOT_SPECIFIED = "Not specified";

// Each compilation adds up one kind of report, because leaders' reports already include their teams' numbers.
const metricsFor = (type: ReportType) => sourceMetrics[type as SourceKind];

export type Grouping = Exclude<GroupKind, "quarter">;

// Anything left out falls back to the defaults chosen by the Super Admin.
export const compileQuery = z.object({
  period: z.enum([...periodKinds, "named"]).optional(),
  named: z.string().trim().max(60).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  source: z.enum(sourceKinds).optional(),
  group: z.enum(["region", "country", "church", "person", "location", "month"]).optional(),
  status: z.enum(["all", "approved"]).optional(),
  area: z.string().trim().max(100).optional(),
  lang: z.string().max(12).optional(),
});
export type CompileQuery = z.infer<typeof compileQuery>;

export function parseCompileQuery(query: Record<string, unknown>) {
  return compileQuery.parse(Object.fromEntries(Object.entries(query).filter(([, value]) => value !== "")));
}

// ---------- reading one report ----------

export type Entry = {
  type: ReportType;
  status: ReportStatus;
  start: number;
  end: number;
  quarterly: boolean;
  submitted?: number;
  person: string;
  emails: string[];
  church: string;
  location: string;
  country: string;
  region: string;
  values: number[];
  extra?: { id: string; contact: string; courses: string; area: string; given: boolean[] };
};

const clean = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");
const keyOf = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function count(value: unknown) {
  const parsed = typeof value === "number" ? value : Number.parseFloat(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
}

const utcDay = (date: Date) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());

// Typed dates are sometimes far off (year 1220 or 6666), so only plausible ones replace the submission date.
function plausible(date: Date | null, submitted: Date) {
  if (!date || Number.isNaN(+date)) return null;
  const gap = +date - +submitted;
  return gap > -366 * DAY && gap < 62 * DAY ? date : null;
}

function span(type: ReportType, get: (field: string) => unknown, date: (field: string) => Date | null, submitted: Date) {
  const single = (value: Date) => ({ start: utcDay(value), end: utcDay(value), quarterly: false });
  if (type === "CHURCH_PLANTER_MONTHLY") return single(plausible(date("reportedOn"), submitted) ?? submitted);
  const fallback = plausible(date("trainingDate"), submitted) ?? submitted;
  const quarter = /[1-4]/.exec(clean(get("quarter")))?.[0];
  if (!quarter) return single(fallback);
  const index = Number(quarter) - 1;
  const typed = Number(/\b(20\d{2})\b/.exec(clean(get("year")))?.[1]);
  let year = typed && Math.abs(typed - fallback.getUTCFullYear()) <= 1 ? typed : fallback.getUTCFullYear();
  // A fourth-quarter report sent in January belongs to the year before.
  if (!typed && Date.UTC(year, index * 3, 1) > +fallback + 62 * DAY) year -= 1;
  return { start: Date.UTC(year, index * 3, 1), end: Date.UTC(year, index * 3 + 3, 0), quarterly: true };
}

type Row = {
  id: string;
  reportType: ReportType;
  status: ReportStatus;
  submittedAt: Date;
  country: { name: string; region: { name: string } | null } | null;
  region: { name: string } | null;
  user?: { email?: string } | null;
} & Parameters<typeof reportDetail>[0];

export function toEntry(row: Row, raw?: unknown, keepDeleted = false, fields?: string[], withExtra = false): Entry | null {
  const metrics = metricsFor(row.reportType);
  if (!metrics) return null;
  const detail = reportDetail(row);
  const layout = layouts[row.reportType];
  let get: (field: string) => unknown;
  let date: (field: string) => Date | null;
  let person: string;
  let location: string;
  let typedCountry: string;
  let email: string;
  let contact = "";
  let typedPlaces: string[] = [];

  if (detail) {
    const place = (detail.locationJson ?? detail.addressJson ?? {}) as Record<string, unknown>;
    get = (field) => detail[field];
    date = (field) => (detail[field] instanceof Date ? (detail[field] as Date) : null);
    person = clean(reportName(detail));
    location = clean(place.city) || clean(place.state) || clean(place.subcounty);
    typedCountry = clean(place.country);
    email = clean(detail.email);
    contact = clean(detail.phone);
    typedPlaces = [clean(place.city), clean(place.state)];
  } else if (raw && layout) {
    if (!keepDeleted && jotformStatus(raw) === "DELETED") return null;
    const place = rawParts(raw, layout.address);
    get = (field) => (layout.fields[field] ? answerText(raw, layout.fields[field]) : "");
    date = (field) => (layout.fields[field] ? jotformDate(raw, layout.fields[field]) : null);
    person = clean(answerText(raw, layout.name));
    // The church planter address on Jotform keeps "City / District" in its state part.
    location = row.reportType === "CHURCH_PLANTER_MONTHLY" ? clean(place.state) || clean(place.city) || clean(place.postal) : clean(place.city) || clean(place.state);
    typedCountry = clean(place.country);
    email = clean(answerText(raw, layout.email));
    if (withExtra) contact = clean(answerText(raw, layout.phone));
    typedPlaces = [clean(place.city), clean(place.state)];
  } else return null;

  const area = clean(get("areaOfOperation")) || clean(get("continentalDivision"));
  let country = row.reportType === "CONTINENTAL_DIRECTOR" ? "" : canonicalCountry(row.country?.name ?? typedCountry);
  // Some leaders type their country into the city or province box.
  if (withExtra && !country && row.reportType !== "CONTINENTAL_DIRECTOR") country = canonicalCountry(typedPlaces.find((place) => regionForCountry(place)) ?? typedPlaces.find((place) => shapeFor(place)));
  const region =
    row.reportType === "CONTINENTAL_DIRECTOR"
      ? area || "Africa"
      : row.reportType === "REGIONAL_DIRECTOR"
        ? regionForArea(area) || row.region?.name || regionForCountry(country)
        : row.region?.name || row.country?.region?.name || regionForCountry(country) || regionForArea(area);

  return {
    type: row.reportType,
    status: row.status,
    ...span(row.reportType, get, date, row.submittedAt),
    submitted: utcDay(row.submittedAt),
    person,
    emails: [email, row.user?.email ?? ""].filter(Boolean).map((value) => value.toLowerCase()),
    church: clean(get("churchName")),
    location,
    country,
    region,
    values: (fields ?? metrics.filter((metric) => metric.on).map((metric) => metric.field)).map((field) => count(get(field))),
    ...(withExtra
      ? { extra: { id: row.id, contact, courses: clean(get("coursesCovered")), area, given: (fields ?? []).map((field) => /\d/.test(String(get(field) ?? ""))) } }
      : {}),
  };
}

// ---------- adding up ----------

// A quarterly report counts once the chosen period covers at least half of that quarter.
export function inPeriod(entry: Entry, from: number, to: number) {
  if (!entry.quarterly) return entry.start >= from && entry.start <= to;
  const overlap = Math.min(entry.end, to) - Math.max(entry.start, from) + DAY;
  return overlap >= (entry.end - entry.start + DAY) / 2;
}

function groupName(entry: Entry, group: Grouping) {
  if (group === "month") return new Date(entry.start).toISOString().slice(0, 7);
  if (group === "church") return entry.church || entry.person;
  return entry[group];
}

type TableOptions = { latest?: boolean[]; sort?: "name" | "highest"; hideEmpty?: boolean };

export function tabulate(entries: Entry[], group: Grouping, width: number, options: TableOptions = {}) {
  const rows = new Map<string, { label: string; country: string; values: number[]; reports: number }>();
  const total = Array<number>(width).fill(0);
  const reporters = new Set<string>();
  const local = group === "church" || group === "location" || group === "person";
  // For running totals, remember each reporter's latest figure in a row and overall.
  const latest = new Map<string, { at: number; value: number }>();
  const keepLatest = (slot: string, at: number, value: number, into: number[], index: number) => {
    const before = latest.get(slot);
    if (before && before.at > at) return;
    into[index] += value - (before?.value ?? 0);
    latest.set(slot, { at, value });
  };
  entries.forEach((entry, position) => {
    const who = keyOf(entry.type === "CHURCH_PLANTER_MONTHLY" ? entry.church || entry.person : entry.person);
    const reporter = `${keyOf(entry.country)}|${who || `#${position}`}`;
    reporters.add(reporter);
    const name = groupName(entry, group);
    const key = local && name ? `${keyOf(entry.country)}|${keyOf(name)}` : keyOf(name);
    let row = rows.get(key);
    if (!row) rows.set(key, (row = { label: name, country: entry.country, values: Array<number>(width).fill(0), reports: 0 }));
    row.reports += 1;
    const owner = `${keyOf(entry.region)}|${reporter}`;
    for (let index = 0; index < entry.values.length; index++) {
      const value = entry.values[index];
      if (options.latest?.[index]) {
        keepLatest(`r${index}|${key}|${owner}`, entry.start, value, row.values, index);
        keepLatest(`t${index}|${owner}`, entry.start, value, total, index);
      } else {
        row.values[index] += value;
        total[index] += value;
      }
    }
  });
  const kept = [...rows.values()].filter((row) => !options.hideEmpty || row.values.some((value) => value > 0));
  const seen = new Map<string, number>();
  for (const row of kept) seen.set(keyOf(row.label), (seen.get(keyOf(row.label)) ?? 0) + 1);
  const highest = options.sort === "highest" && group !== "month";
  const list = kept
    .map(({ country, ...row }) => ({ ...row, label: (seen.get(keyOf(row.label)) ?? 0) > 1 && country ? `${row.label} (${country})` : row.label }))
    .sort((a, b) => (!a.label ? 1 : !b.label ? -1 : (highest ? b.values[0] - a.values[0] : 0) || a.label.localeCompare(b.label, "en", { sensitivity: "base" })));
  const top = list.reduce<(typeof list)[number] | null>((best, row) => (row.label && row.values[0] > (best?.values[0] ?? 0) ? row : best), null);
  return { rows: list, total, reporters: reporters.size, top: top ? { label: top.label, value: top.values[0] } : null };
}

// ---------- scope ----------

export function availableSources(auth: AccessClaims, scope: ReportScope): ReportType[] {
  const field: ReportType[] = ["CHURCH_PLANTER_MONTHLY", "TRAINER_QUARTERLY"];
  if (scope.level === "country") return field;
  if (scope.level === "region") return [...field, "NATIONAL_COORDINATOR"];
  return [...field, "NATIONAL_COORDINATOR", "REGIONAL_DIRECTOR", ...(hasFullDataAccess(auth) ? (["CONTINENTAL_DIRECTOR"] as ReportType[]) : [])];
}

function availableGroups(type: ReportType, level: "all" | "region" | "country", manyCountries: boolean): Grouping[] {
  if (type === "CONTINENTAL_DIRECTOR" || type === "REGIONAL_DIRECTOR") return ["region", "month"];
  const wide: Grouping[] = level === "all" ? ["country", "region"] : level === "region" || manyCountries ? ["country"] : [];
  if (type === "CHURCH_PLANTER_MONTHLY") return [...wide, "church", ...(level === "country" ? (["location"] as Grouping[]) : []), "month"];
  if (type === "TRAINER_QUARTERLY") return [...wide, "person", "month"];
  return [...wide, "month"];
}

export function scopeWhere(auth: AccessClaims, scope: ReportScope, where: Prisma.ReportWhereInput) {
  // The review scope also holds the reviewer's own reports, which may lie outside the assigned area.
  const filters: Prisma.ReportWhereInput[] = [where];
  if (scope.level !== "all") filters.push({ OR: [{ userId: null }, { userId: { not: auth.sub } }] });
  return scopedWhere(scope, { AND: filters });
}

const keysFor = (withExtra: boolean) => [
  ...new Set(
    Object.values(layouts).flatMap((layout) => [
      layout.name,
      layout.email,
      layout.address,
      ...(withExtra ? [layout.phone] : []),
      ...Object.entries(layout.fields)
        .filter(([field]) => !["activities", "testimony", "prayerRequest", ...(withExtra ? [] : ["coursesCovered"])].includes(field))
        .map(([, id]) => id),
    ]),
  ),
];

const importedKeys = keysFor(false);
const extraKeys = keysFor(true);

export async function loadEntries(where: Prisma.ReportWhereInput, fields: string[] | ((type: ReportType) => string[]), withExtra = false) {
  const rows = await prisma.report.findMany({
    where,
    orderBy: { submittedAt: "asc" },
    select: {
      id: true,
      reportType: true,
      status: true,
      submittedAt: true,
      country: { select: { name: true, region: { select: { name: true } } } },
      region: { select: { name: true } },
      user: { select: { email: true } },
      ...detailInclude,
    },
  });
  const imported = inDemoWorld() ? [] : rows.filter((row) => !reportDetail(row)).map((row) => row.id);
  const raw = new Map<string, unknown>();
  if (imported.length) {
    // Only the answers needed for totals are read; the ids already passed the access check above.
    const found = await prisma.$queryRaw<{ id: string; raw: unknown }[]>`
      SELECT r.id, jsonb_build_object('status', r."rawJson"->'status', 'answers', (
        SELECT coalesce(jsonb_object_agg(k, jsonb_build_object('type', v->'type', 'answer', v->'answer')), '{}'::jsonb)
        FROM jsonb_each(r."rawJson"->'answers') x(k, v) WHERE k = ANY(${withExtra ? extraKeys : importedKeys}::text[]) AND v->'answer' IS NOT NULL)) AS raw
      FROM "Report" r WHERE r.id = ANY(${imported}::text[]) AND jsonb_typeof(r."rawJson"->'answers') = 'object'`;
    for (const item of found) raw.set(item.id, item.raw);
  }
  return rows.map((row) => toEntry(row, raw.get(row.id), false, typeof fields === "function" ? fields(row.reportType) : fields, withExtra)).filter((entry): entry is Entry => Boolean(entry));
}

const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
const at = (day: string) => +new Date(`${day}T00:00:00Z`);

export const periodMonths: Partial<Record<string, number>> = { month: 1, quarter: 3, half: 6, year: 12 };

// Quarters, half-years, and years follow the month in which the reporting year starts.
export function periodRange(query: Pick<CompileQuery, "period" | "from" | "to">, now = new Date(), yearStart = 1, step = 0) {
  const anchor = query.from ? new Date(at(query.from)) : now;
  const year = anchor.getUTCFullYear();
  const month = anchor.getUTCMonth();
  const size = periodMonths[query.period ?? "quarter"];
  if (size) {
    const offset = (((month - (yearStart - 1)) % 12) + 12) % 12;
    const first = month - (offset % size) + step * size;
    return { from: Date.UTC(year, first, 1), to: Date.UTC(year, first + size, 0) };
  }
  if (!query.from || !query.to) throw new AppError(400, "VALIDATION_ERROR", "Choose a start date and an end date.");
  const from = +anchor;
  const to = at(query.to);
  if (to < from) throw new AppError(400, "VALIDATION_ERROR", "The end date must be after the start date.");
  return { from, to };
}

export function periodParts(from: number, yearStart = 1) {
  const date = new Date(from);
  const shifted = date.getUTCMonth() - (yearStart - 1);
  const year = date.getUTCFullYear() - (shifted < 0 ? 1 : 0);
  const index = (shifted + 12) % 12;
  return { year: yearStart === 1 ? String(year) : `${year}-${year + 1}`, quarter: Math.floor(index / 3) + 1, half: Math.floor(index / 6) + 1 };
}

function periodWords(period: PeriodKind, from: number, to: number, yearStart: number) {
  const parts = periodParts(from, yearStart);
  if (period === "month") return new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(from);
  if (period === "quarter") return `Q${parts.quarter} ${parts.year}`;
  if (period === "half") return `H${parts.half} ${parts.year}`;
  if (period === "year") return parts.year;
  return `${iso(from)} - ${iso(to)}`;
}

export function choosePeriod(query: CompileQuery, periods: ReportSettings["periods"], now = new Date()) {
  const named = query.period === "named" ? periods.named.find((item) => item.name === query.named) : undefined;
  if (named) return { period: "named" as const, named: named.name, from: at(named.from), to: at(named.to) };
  const asked = query.period && query.period !== "named" && periods.kinds[query.period].enabled ? query.period : null;
  const period = asked ?? periods.defaultKind;
  const step = periods.openOn === "previous" ? -1 : 0;
  if (period === "custom") {
    if (!asked || !query.from || !query.to) return { period, named: "", ...periodRange({ period: "quarter" }, now, periods.yearStart, step) };
    const range = periodRange({ period, from: query.from, to: query.to });
    if (periods.maxCustomDays && (range.to - range.from) / DAY + 1 > periods.maxCustomDays) {
      throw new AppError(400, "VALIDATION_ERROR", "This date range is too long. Choose a shorter period.");
    }
    return { period, named: "", ...range };
  }
  const from = asked ? query.from : undefined;
  return { period, named: "", ...periodRange({ period, from }, now, periods.yearStart, from ? 0 : step) };
}

const countryKey = (value: string) => canonicalCountry(value).toLowerCase();

// Applies the Super Admin's exclusions and region changes. This can only remove reports the reviewer may already see.
export function applyRules(entries: Entry[], settings: ReportSettings, level: "all" | "region" | "country") {
  const { areas, senders, periods } = settings;
  const excludedCountries = new Set(areas.excluded.map(countryKey));
  const excludedEmails = new Set(senders.excluded.filter((item) => item.includes("@")).map((item) => item.toLowerCase()));
  const excludedNames = new Set(senders.excluded.filter((item) => !item.includes("@")).map(keyOf).filter(Boolean));
  // A regional director's table keeps the region their access is based on.
  const moved = new Map(level === "region" ? [] : areas.regionOverrides.map((item) => [countryKey(item.country), item.region]));
  return entries.flatMap((original) => {
    const key = original.country.toLowerCase();
    const director = original.type === "REGIONAL_DIRECTOR" || original.type === "CONTINENTAL_DIRECTOR";
    if (original.emails.some((email) => excludedEmails.has(email)) || (excludedNames.size && excludedNames.has(keyOf(original.person)))) return [];
    const entry = { ...original };
    if (!director) {
      if (moved.has(key)) entry.region = moved.get(key)!;
      if (key ? excludedCountries.has(key) : !areas.includeUnknown) return [];
      if (key && areas.africaOnly && !regionForCountry(entry.country) && !areas.regionOverrides.some((item) => countryKey(item.country) === key)) return [];
    }
    if (periods.dateBasis === "submitted" && entry.submitted !== undefined) Object.assign(entry, { start: entry.submitted, end: entry.submitted, quarterly: false });
    return [entry];
  });
}

async function preparedBy(auth: AccessClaims, senders: ReportSettings["senders"]) {
  if (senders.preparedBy === "none") return null;
  let value = senders.preparedByText;
  if (senders.preparedBy === "user") {
    const profile = await prisma.userProfile.findUnique({ where: { userId: auth.sub }, select: { firstName: true, lastName: true } });
    value = profile ? clean(`${profile.firstName} ${profile.lastName}`) : "";
  }
  return value ? { label: senders.preparedByLabel, value } : null;
}

export type Compiled = Awaited<ReturnType<typeof compileReports>>;

export async function compileReports(auth: AccessClaims, query: CompileQuery, override?: ReportSettings) {
  const scope = await reportScope(auth);
  if (!scope.canReview || (scope.level !== "all" && scope.level !== "region" && scope.level !== "country")) {
    throw new AppError(403, "FORBIDDEN", "You do not have permission to compile reports.");
  }
  const settings = override ?? (await reportSettings());
  const { headings, periods, areas: areaRules, sources } = settings;
  const level = scope.level;
  const types = (availableSources(auth, scope) as SourceKind[]).filter((item) => sources.kinds[item].enabled);
  if (!types.length) throw new AppError(403, "FORBIDDEN", "No report sources are turned on for your role.");
  const type = query.source && types.includes(query.source) ? query.source : types.includes(sources.defaultKind) ? sources.defaultKind : types[0];
  const source = sources.kinds[type];
  const columns = source.columns.filter((column) => column.enabled);
  const fields = columns.map((column) => sourceMetrics[type].find((metric) => metric.key === column.key)!.field);
  const { period, named, from, to } = choosePeriod(query, periods);

  // Reports are often sent a while after the period they cover.
  const margin = periods.dateBasis === "submitted" ? 0 : 800 * DAY;
  const channel: Prisma.ReportWhereInput =
    sources.channel === "both" || inDemoWorld() ? {} : sources.channel === "app" ? { userId: { not: null } } : { userId: null };
  const loaded = applyRules(
    await loadEntries(
      scopeWhere(auth, scope, {
        ...channel,
        reportType: type,
        status: { in: ["SUBMITTED", "UNDER_REVIEW", "APPROVED"] },
        submittedAt: { gte: new Date(from - margin), lt: new Date(to + margin + DAY) },
      }),
      fields,
    ),
    settings,
    level,
  );
  const inRange = loaded.filter((entry) => inPeriod(entry, from, to));

  // Leaders can narrow the table to one part of their own area. Choices only come from reports they may already see.
  const sorted = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const director = type === "REGIONAL_DIRECTOR" || type === "CONTINENTAL_DIRECTOR";
  const narrow = areaRules.allowNarrowing;
  const regions = narrow && level === "all" && type !== "CONTINENTAL_DIRECTOR" ? sorted(loaded.map((entry) => entry.region)) : [];
  const countries =
    !narrow || director ? [] : level === "country" ? (scope.places.length > 1 ? sorted(scope.places) : []) : sorted(loaded.map((entry) => entry.country));
  const visible = new Set(countries.map(countryKey));
  const custom = new Map(
    areaRules.groups
      .map((item) => [item.name, new Set(item.countries.map(countryKey))] as const)
      .filter(([name, members]) => !regions.includes(name) && !countries.includes(name) && [...members].some((member) => visible.has(member))),
  );
  const areas = [...custom.keys(), ...regions, ...countries];
  const area = query.area && areas.includes(query.area) ? query.area : "";
  const members = custom.get(area);
  const byRegion = regions.includes(area);
  const narrowed = !area
    ? inRange
    : inRange.filter((entry) => (members ? members.has(entry.country.toLowerCase()) : (byRegion ? entry.region : entry.country) === area));

  const tableLevel = !area ? level : byRegion || members ? "region" : "country";
  const groups = availableGroups(type, tableLevel, !area && scope.places.length > 1);
  const preferred = areaRules.defaultGroup[tableLevel] as Grouping;
  const fallback = groups.includes(preferred) ? preferred : preferred === "church" && groups.includes("person") ? "person" : groups[0];
  const group = query.group && groups.includes(query.group) ? query.group : fallback;
  const quarterly = type !== "CHURCH_PLANTER_MONTHLY" && periods.dateBasis === "reported";
  const names = (value: Grouping) =>
    value === "month" && quarterly
      ? headings.groups.quarter
      : value === "region" && type === "CONTINENTAL_DIRECTOR"
        ? { label: headings.continentGroup, top: headings.groups.region.top }
        : headings.groups[value];

  const status = sources.lockStatus ? sources.status : (query.status ?? sources.status);
  const chosen = status === "approved" ? narrowed.filter((entry) => entry.status === "APPROVED") : narrowed;
  const table = tabulate(chosen, group, columns.length, { latest: columns.map((column) => snapshotMetrics.has(column.key)), sort: headings.sort, hideEmpty: headings.hideEmpty });
  const home = level === "all" ? [hasFullDataAccess(auth) ? areaRules.allLabel : areaRules.continentLabel] : scope.places;
  const shownArea = area ? [area] : home;
  const title = fillTemplate(periods.kinds[period === "named" ? "custom" : period].title, {
    year: periodParts(from, periods.yearStart).year,
    period: named || periodWords(period === "named" ? "custom" : period, from, to, periods.yearStart),
    area: shownArea.join(", "),
    source: source.label,
  }).trim();

  const facts: Fact[] = [];
  const { labels } = headings;
  if (headings.showPeriod) facts.push({ kind: "period", label: labels.period, value: named });
  if (headings.showArea && shownArea.length) facts.push({ kind: "area", label: labels.area, value: shownArea.join(", ") });
  if (headings.showSource === "always" || (headings.showSource === "auto" && type !== "CHURCH_PLANTER_MONTHLY")) facts.push({ kind: "text", label: labels.source, value: source.label });
  if (status === "approved") facts.push({ kind: "text", label: labels.status, value: labels.approved });
  const author = await preparedBy(auth, settings.senders);
  if (author) facts.push({ kind: "plain", ...author });
  if (headings.showCount) facts.push({ kind: "plain", label: source.counted, value: String(table.reporters) });
  if (headings.showReports) facts.push({ kind: "plain", label: labels.reports, value: String(chosen.length) });
  const top = headings.showTop && table.top && table.rows.length > 1 ? { title: names(group).top, ...table.top } : null;
  if (top) facts.push({ kind: "top", label: top.title, value: String(top.value) });

  return {
    level,
    title,
    period,
    named,
    from: iso(from),
    to: iso(to),
    area: shownArea,
    source: type as ReportType,
    sourceLabel: source.label,
    status,
    group,
    groupLabel: names(group).label,
    quarterly,
    counted: { label: source.counted, value: table.reporters },
    reports: chosen.length,
    waiting: narrowed.filter((entry) => entry.status !== "APPROVED").length,
    top,
    columns: columns.map(({ key, label }) => ({ key, label })),
    rows: table.rows,
    total: table.total,
    generatedAt: iso(Date.now()),
    demo: inDemoWorld(),
    facts,
    layout: {
      organization: headings.organization,
      tagline: headings.tagline,
      showLogo: headings.showLogo,
      footer: headings.footer,
      showFooterDate: headings.showFooterDate,
      note: headings.note,
      total: headings.total,
      unspecified: headings.unspecified,
      dateFormat: periods.dateFormat,
      yearStart: periods.yearStart,
      pageSize: headings.pageSize,
      tint: headings.accent.toUpperCase() === defaultReportSettings.headings.accent ? "" : tint(headings.accent),
    },
    options: {
      sources: types.map((value) => ({ value: value as ReportType, label: sources.kinds[value].label })),
      groups: groups.map((value) => ({ value, label: names(value).label })),
      defaultGroup: fallback,
      areas,
      area,
      periods: periodKinds.filter((value) => periods.kinds[value].enabled).map((value) => ({ value, label: periods.kinds[value].label })),
      namedPeriods: periods.named,
      maxCustomDays: periods.maxCustomDays,
      statusLocked: sources.lockStatus,
      formats: (["pdf", "csv"] as const).filter((format) => (format === "pdf" ? sources.allowPdf : sources.allowCsv)),
    },
  };
}

// One line above the table. The app and the exports each format it in the reader's language.
export type Fact = { kind: "period" | "area" | "text" | "plain" | "top"; label: string; value: string };

// A pale version of the chosen color keeps dark header text readable.
function tint(hex: string) {
  return `#${[1, 3, 5].map((start) => Math.round(255 - (255 - Number.parseInt(hex.slice(start, start + 2), 16)) * 0.1).toString(16).padStart(2, "0")).join("")}`;
}
