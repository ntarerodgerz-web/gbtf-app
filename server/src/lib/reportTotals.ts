import type { Prisma, ReportType } from "@prisma/client";
import { z } from "zod";
import { continentForCountry, continentNames } from "./continents.js";
import { AppError } from "./errors.js";
import { canonicalCountry, countriesInRegion, regionForArea, regionForCountry } from "./geography.js";
import { inDemoWorld } from "./prisma.js";
import { hasFullDataAccess, reportScope } from "./reportAccess.js";
import { applyRules, availableSources, inPeriod, loadEntries, periodParts, periodRange, scopeWhere, type Entry } from "./reportCompile.js";
import { fillTemplate, reportSettings, snapshotMetrics, sourceKinds, sourceMetrics, type ReportSettings, type SourceKind } from "./reportSettings.js";
import type { AccessClaims } from "./tokens.js";
import { groupKeys, inkOn, metricKeys, paletteOf, totalsMetrics, type Group, type SheetColumn, type TotalsKey, type TotalsSettings } from "./totalsSettings.js";
import { focusOn, mapBands, mapColor, mapViews, shapeFor, worldMap, type MapFocus, type Shape } from "./worldMap.js";

export { groupOptions, totalsMetrics, type TotalsKey } from "./totalsSettings.js";

const DAY = 86_400_000;
const counted = ["saved", "baptized", "totalTrainers", "newTrainers", "totalChurches", "newChurches", "courses", "students"] as const;
type Counted = (typeof counted)[number];

// Figures that belong together are taken from the same level of reporting.
const families: Counted[][] = [["saved", "baptized"], ["totalTrainers", "newTrainers"], ["totalChurches", "newChurches"], ["courses", "students"]];

const roleNames: Record<SourceKind, string> = {
  CHURCH_PLANTER_MONTHLY: "Church Planter",
  TRAINER_QUARTERLY: "Trainer",
  NATIONAL_COORDINATOR: "National Coordinator",
  REGIONAL_DIRECTOR: "Regional Director",
  CONTINENTAL_DIRECTOR: "Continent Director",
};

const textColumns = ["date", "role", "continent", "region", "country", "person", "church", "coursesCovered", "contact"] as const;
const columnKeys = [...textColumns, ...counted] as [string, ...string[]];

const text = z.string().trim().max(200).optional();
export const totalsQuery = z.object({
  period: z.string().max(100).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  continent: text,
  region: text,
  country: text,
  person: text,
  church: text,
  source: z.enum(["combined", ...sourceKinds]).optional(),
  status: z.enum(["all", "approved"]).optional(),
  group: z.enum(groupKeys).optional(),
  metric: z.enum(metricKeys).optional(),
  search: text,
  columns: z.record(z.string().max(30), z.string().trim().max(100)).optional(),
  sort: z.string().max(30).optional(),
  dir: z.enum(["asc", "desc"]).optional(),
});
export type TotalsQuery = z.infer<typeof totalsQuery>;

const keyOf = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
const at = (day: string) => +new Date(`${day}T00:00:00Z`);
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const quarterStart = (time: number) => {
  const date = new Date(time);
  return Date.UTC(date.getUTCFullYear(), Math.floor(date.getUTCMonth() / 3) * 3, 1);
};
const quarterLabel = (time: number) => {
  const date = new Date(time);
  return `Q${Math.floor(date.getUTCMonth() / 3) + 1} ${date.getUTCFullYear()}`;
};

export type TotalsRow = {
  id: string;
  type: SourceKind;
  status: string;
  start: number;
  end: number;
  quarterly: boolean;
  submitted: number;
  continent: string;
  region: string;
  country: string;
  person: string;
  church: string;
  coursesCovered: string;
  contact: string;
  values: Partial<Record<Counted, number>>;
};

const fieldsFor = (type: ReportType) => (sourceMetrics[type as SourceKind] ?? []).map((metric) => metric.field);

function continentOf(entry: Entry) {
  if (entry.type === "CONTINENTAL_DIRECTOR") {
    const area = (entry.extra?.area || entry.region).toLowerCase();
    return continentNames.find((name) => area.includes(name.toLowerCase())) ?? "Africa";
  }
  const known = continentForCountry(entry.country) || shapeFor(entry.country)?.c;
  if (known) return known;
  return regionForArea(entry.region) ? "Africa" : "";
}

export function toTotalsRow(entry: Entry, overrides: Set<string> = new Set()): TotalsRow {
  const type = entry.type as SourceKind;
  const values: TotalsRow["values"] = {};
  sourceMetrics[type].forEach((metric, index) => {
    if (!(counted as readonly string[]).includes(metric.key)) return;
    if (entry.extra && !entry.extra.given[index]) return;
    values[metric.key as Counted] = entry.values[index] ?? 0;
  });
  const continent = continentOf(entry);
  const director = type === "REGIONAL_DIRECTOR" || type === "CONTINENTAL_DIRECTOR";
  // A country outside Africa does not belong to an African region unless the Super Admin placed it there.
  const misplaced = !director && continent && continent !== "Africa" && regionForArea(entry.region) && !overrides.has(entry.country.toLowerCase());
  return {
    id: entry.extra?.id ?? "",
    type,
    status: entry.status,
    start: entry.start,
    end: entry.end,
    quarterly: entry.quarterly,
    submitted: entry.submitted ?? entry.start,
    continent,
    region: type === "CONTINENTAL_DIRECTOR" || misplaced ? "" : entry.region,
    // A regional director's figures cover the whole region.
    country: director ? "" : entry.country,
    person: entry.person,
    church: entry.church,
    coursesCovered: entry.extra?.courses ?? "",
    contact: entry.extra?.contact || entry.emails[0] || "",
    values,
  };
}

const rank: Record<SourceKind, number> = { CHURCH_PLANTER_MONTHLY: 0, TRAINER_QUARTERLY: 0, NATIONAL_COORDINATOR: 1, REGIONAL_DIRECTOR: 2, CONTINENTAL_DIRECTOR: 3 };
const countrySlot = (row: TotalsRow) => (row.country ? keyOf(row.country) : `?${keyOf(row.region)}|${keyOf(row.person)}`);

// Leaders' reports already include their teams' numbers. For each place and quarter, only the most direct level counts.
export function withoutOverlap(rows: TotalsRow[]) {
  const kept = rows.map((row) => ({ ...row, values: { ...row.values } }));
  let skipped = 0;
  for (const family of families) {
    const has = (row: TotalsRow) => family.some((key) => row.values[key] !== undefined);
    const covered = new Set<string>();
    const slots = (row: TotalsRow) => {
      const q = quarterStart(row.start);
      return [`c|${q}|${countrySlot(row)}`, `r|${q}|${keyOf(row.region)}`, `w|${q}|${row.continent}`];
    };
    for (const level of [0, 1, 2, 3]) {
      const fresh: string[] = [];
      for (const row of kept) {
        if (rank[row.type] !== level || !has(row)) continue;
        const own = slots(row);
        if (level > 0 && covered.has(own[level - 1])) {
          for (const key of family) delete row.values[key];
          skipped += 1;
        } else fresh.push(...own.slice(Math.max(0, level - 1)));
      }
      for (const slot of fresh) covered.add(slot);
    }
  }
  return { rows: kept, skipped };
}

type Tally = Record<TotalsKey, number>;

export function tally(rows: TotalsRow[]): Tally {
  const total = Object.fromEntries(metricKeys.map((key) => [key, 0])) as Tally;
  const sets = { churches: new Set<string>(), countries: new Set<string>(), regions: new Set<string>(), continents: new Set<string>() };
  const latest = new Map<string, { row: TotalsRow; value: number }>();
  for (const row of rows) {
    const place = keyOf(row.country);
    if (row.church) sets.churches.add(`${place}|${keyOf(row.church)}`);
    if (place) sets.countries.add(place);
    if (row.region) sets.regions.add(keyOf(row.region));
    if (row.continent) sets.continents.add(row.continent);
    for (const key of counted) {
      const value = row.values[key];
      if (value === undefined) continue;
      if (!snapshotMetrics.has(key)) {
        total[key] += value;
        continue;
      }
      const slot = `${key}|${row.type}|${row.continent}|${keyOf(row.region)}|${place}|${keyOf(row.person) || row.id}`;
      const before = latest.get(slot);
      if (!before || row.start > before.row.start || (row.start === before.row.start && row.submitted >= before.row.submitted)) latest.set(slot, { row, value });
    }
  }
  for (const [slot, { value }] of latest) total[slot.split("|")[0] as TotalsKey] += value;
  for (const key of ["churches", "countries", "regions", "continents"] as const) total[key] = sets[key].size;
  return total;
}

function groupRows(rows: TotalsRow[], group: Group) {
  const groups = new Map<string, { label: string; country: string; order: number; rows: TotalsRow[] }>();
  for (const row of rows) {
    let label: string;
    let key: string;
    let order = 0;
    if (group === "quarter" || group === "month") {
      const date = new Date(row.start);
      order = group === "quarter" ? quarterStart(row.start) : Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
      label = group === "quarter" ? quarterLabel(order) : `${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
      key = String(order);
    } else {
      label = row[group];
      key = group === "church" || group === "person" ? `${keyOf(row.country)}|${keyOf(label)}` : keyOf(label);
    }
    let found = groups.get(key);
    if (!found) groups.set(key, (found = { label, country: row.country, order, rows: [] }));
    found.rows.push(row);
  }
  const list = [...groups.values()];
  const seen = new Map<string, number>();
  for (const item of list) seen.set(keyOf(item.label), (seen.get(keyOf(item.label)) ?? 0) + 1);
  return list
    .map((item) => ({
      value: item.label,
      label: (seen.get(keyOf(item.label)) ?? 0) > 1 && item.country && item.label ? `${item.label} (${item.country})` : item.label,
      country: item.country,
      order: item.order,
      reports: item.rows.length,
      values: tally(item.rows),
    }))
    .sort((a, b) => a.order - b.order || (!a.label ? 1 : !b.label ? -1 : 0) || b.values.saved - a.values.saved || b.values.baptized - a.values.baptized || b.reports - a.reports || a.label.localeCompare(b.label));
}

// ---------- periods ----------

type Period = { id: string; label: string; kind: string; from: number; to: number };

function spanLabel(from: number, to: number) {
  const a = new Date(from);
  const b = new Date(to);
  if (a.getUTCFullYear() === b.getUTCFullYear()) return `${months[a.getUTCMonth()]} - ${months[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
  return `${months[a.getUTCMonth()]} ${a.getUTCFullYear()} - ${months[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
}

export function periodChoices(periods: ReportSettings["periods"], earliest: number, now = new Date()): Period[] {
  const list: Period[] = periods.named.map((item) => ({ id: `named:${item.name}`, label: item.name, kind: "named", from: at(item.from), to: at(item.to) }));
  for (const kind of ["quarter", "half", "year", "month"] as const) {
    if (!periods.kinds[kind].enabled) continue;
    for (let step = 0; step > -240; step--) {
      const range = periodRange({ period: kind }, now, periods.yearStart, step);
      if (step < 0 && range.to < earliest) break;
      const date = new Date(range.from);
      const label = kind === "month" ? `${months[date.getUTCMonth()]} ${date.getUTCFullYear()}` : kind === "year" ? periodParts(range.from, periods.yearStart).year : spanLabel(range.from, range.to);
      list.push({ id: `${kind}:${iso(range.from)}`, label, kind, ...range });
    }
  }
  return list;
}

// ---------- column filters ----------

export const dateText = (row: TotalsRow) => (row.quarterly ? quarterLabel(row.start) : iso(row.start));

const longMonths = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// Dates can be filtered in any of the styles the sheet may show.
function dateWords(row: TotalsRow) {
  if (row.quarterly) return dateText(row);
  const day = iso(row.start);
  const [y, m, d] = day.split("-");
  return `${day} ${longMonths[Number(m) - 1]} ${Number(d)}, ${y} ${d}/${m}/${y} ${m}/${d}/${y} ${quarterLabel(row.start)}`;
}

function cellText(row: TotalsRow, column: string) {
  if (column === "date") return dateWords(row);
  if (column === "role") return roleNames[row.type];
  return String(row[column as "country"] ?? "");
}

// Numbers accept "5", ">5", ">=5", "<5", "<=5", "=5" or "5-10".
export function numberTest(input: string): ((value: number | undefined) => boolean) | null {
  const value = input.replace(/[,\s]/g, "");
  const range = /^(\d+)-(\d+)$/.exec(value);
  if (range) return (n) => n !== undefined && n >= Number(range[1]) && n <= Number(range[2]);
  const match = /^(>=|<=|>|<|=)?(\d+)$/.exec(value);
  if (!match) return null;
  const limit = Number(match[2]);
  const op = match[1] ?? ">=";
  return (n) => n !== undefined && (op === ">" ? n > limit : op === ">=" ? n >= limit : op === "<" ? n < limit : op === "<=" ? n <= limit : n === limit);
}

const isCount = (column: string): column is Counted => (counted as readonly string[]).includes(column);

function columnFilter(query: TotalsQuery) {
  const tests: ((row: TotalsRow) => boolean)[] = [];
  const search = query.search?.toLowerCase();
  if (search) tests.push((row) => textColumns.some((column) => cellText(row, column).toLowerCase().includes(search)));
  for (const [column, value] of Object.entries(query.columns ?? {})) {
    if (!value || !columnKeys.includes(column)) continue;
    if (isCount(column)) {
      const test = numberTest(value);
      if (test) tests.push((row) => test(row.values[column]));
    } else {
      const needle = value.toLowerCase();
      tests.push((row) => cellText(row, column).toLowerCase().includes(needle));
    }
  }
  return (row: TotalsRow) => tests.every((test) => test(row));
}

function sortRows(rows: TotalsRow[], query: TotalsQuery) {
  const column = query.sort && columnKeys.includes(query.sort) ? query.sort : "date";
  const sign = (query.dir ?? (column === "date" || isCount(column) ? "desc" : "asc")) === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (column === "date") return sign * (a.start - b.start || a.submitted - b.submitted);
    if (isCount(column)) return sign * ((a.values[column] ?? -1) - (b.values[column] ?? -1));
    const x = cellText(a, column);
    const y = cellText(b, column);
    if (!x !== !y) return x ? -1 : 1;
    return sign * x.localeCompare(y, "en", { sensitivity: "base" });
  });
}

// ---------- building the sheet ----------

const dimensions = ["continent", "region", "country", "person", "church"] as const;

function choices(rows: TotalsRow[], dimension: (typeof dimensions)[number]) {
  const found = new Map<string, string>();
  for (const row of rows) if (row[dimension] && !found.has(keyOf(row[dimension]))) found.set(keyOf(row[dimension]), row[dimension]);
  return [...found.values()].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}

const chartPairs: TotalsKey[][] = [["saved", "baptized"], ["totalTrainers", "newTrainers"], ["totalChurches", "newChurches"]];

function totalsLayout(look: TotalsSettings, dateFormat: string) {
  const { screen, labels, groups } = look;
  return {
    ...screen,
    // A change here makes an open report start again from the new defaults.
    opens: [screen.tab, screen.period, screen.source, screen.group, screen.metric, screen.mapArea].join("|"),
    labels,
    groups,
    mapTitle: look.headings.map,
    total: labels.total,
    unspecified: labels.unspecified,
    dateFormat,
    showLogo: look.showLogo,
    accent: look.accent,
    accentInk: inkOn(look.accent),
    logoColor: look.logoColor,
    filterColor: look.filterColor,
    filterInk: inkOn(look.filterColor),
    filterBoxColor: look.filterBoxColor,
    filterBoxInk: inkOn(look.filterBoxColor),
    headerColor: look.headerColor,
    headerInk: inkOn(look.headerColor),
    chartColor: look.chartColor,
    font: look.font,
    stripes: look.stripes,
    showReports: look.showReports,
    chartValues: look.chart.values,
  };
}

const shapesOf = (names: string[]) => [...new Set(names.map((name) => shapeFor(name)).filter((shape): shape is Shape => Boolean(shape)))];

// Zooms the map to the narrowest place the report is limited to.
function mapFocus(all: TotalsRow[], used: TotalsRow[], selected: Record<string, string>, context: TotalsContext): MapFocus | null {
  const reported = shapesOf(used.map((row) => row.country));
  const moved = new Map(context.level === "region" ? [] : context.settings.areas.regionOverrides.map((item) => [canonicalCountry(item.country).toLowerCase(), item.region]));
  const inRegions = (regions: string[]) => {
    const keys = new Set(regions.map(keyOf));
    const known = regions.flatMap((region) => countriesInRegion(region)).filter((country) => !moved.has(country.toLowerCase()));
    const added = [...moved].filter(([, region]) => keys.has(keyOf(region))).map(([country]) => country);
    const seen = all.filter((row) => row.country && keys.has(keyOf(row.region))).map((row) => row.country);
    // Custom regions are drawn around the countries reported in them.
    return known.length || added.length ? focusOn(regions.join(", "), shapesOf([...known, ...added, ...seen]), reported) : focusOn(regions.join(", "), [], shapesOf(seen));
  };
  if (selected.country) return focusOn(selected.country, [], shapesOf([selected.country]));
  if (selected.person || selected.church) {
    const name = selected.church || selected.person;
    if (reported.length) return focusOn(reported.length === 1 ? used.find((row) => shapeFor(row.country))!.country : name, [], reported);
  }
  if (selected.region) return inRegions([selected.region]);
  if (selected.continent) return focusOn(selected.continent, worldMap().filter((shape) => shape.c === selected.continent), reported, selected.continent);
  if (context.level === "region" && context.places.length) return inRegions(context.places);
  if (context.level === "country" && context.places.length) return focusOn(context.places.join(", "), [], shapesOf(context.places));
  if (context.settings.areas.africaOnly) return focusOn("Africa", worldMap().filter((shape) => shape.c === "Africa" || regionForCountry(shape.n)), reported, "Africa");
  return null;
}

export type TotalsContext = { settings: ReportSettings; types: SourceKind[]; level: "all" | "region" | "country"; places: string[]; home: string; now?: Date };

export function buildTotals(all: TotalsRow[], query: TotalsQuery, context: TotalsContext) {
  const { settings, types, level } = context;
  const now = context.now ?? new Date();
  const { periods, sources, totals: look } = settings;
  const earliest = all.reduce((min, row) => Math.min(min, row.start), +now);
  const latest = all.reduce((max, row) => Math.max(max, row.start), 0);
  const options = periodChoices(periods, earliest, now);
  const custom = periods.kinds.custom.enabled;

  let period: Period | undefined = options.find((item) => item.id === query.period);
  const everything: Period = { id: "all", label: "All-Time", kind: "all", from: earliest, to: all.reduce((max, row) => Math.max(max, row.end), latest || +now) };
  if ((query.period || look.screen.period) === "all") period = everything;
  else if (query.period === "custom" && custom && query.from && query.to) {
    const range = periodRange({ period: "custom", from: query.from, to: query.to });
    if (periods.maxCustomDays && (range.to - range.from) / DAY + 1 > periods.maxCustomDays) throw new AppError(400, "VALIDATION_ERROR", "This date range is too long. Choose a shorter period.");
    period = { id: "custom", label: `${query.from} - ${query.to}`, kind: "custom", ...range };
  }
  if (!period) {
    const wanted = look.screen.period === "default" || look.screen.period === "all" ? periods.defaultKind : look.screen.period;
    const kind = wanted === "custom" ? "quarter" : wanted;
    const range = periodRange({ period: kind }, now, periods.yearStart, periods.openOn === "previous" ? -1 : 0);
    period = options.find((item) => item.kind === kind && item.from === range.from) ?? options.find((item) => item.kind !== "named") ?? everything;
    // Early in a new period there may be nothing to show yet, so open on the latest period with reports.
    const inside = (item: Period) => all.some((row) => inPeriod(row as unknown as Entry, item.from, item.to));
    if (all.length && !inside(period)) period = options.find((item) => item.kind === period!.kind && inside(item)) ?? everything;
  }
  const chosenPeriod = period;

  const status = sources.lockStatus ? sources.status : (query.status ?? sources.status);
  const asked = query.source ?? look.screen.source;
  const source: SourceKind | "combined" = asked !== "combined" && types.includes(asked) ? asked : "combined";
  const base = all.filter(
    (row) =>
      (status === "all" || row.status === "APPROVED") &&
      (source === "combined" || row.type === source) &&
      (chosenPeriod.kind === "all" || inPeriod(row as unknown as Entry, chosenPeriod.from, chosenPeriod.to)),
  );

  const narrow = settings.areas.allowNarrowing;
  const selected = { continent: "", region: "", country: "", person: "", church: "" };
  const lists = {} as Record<(typeof dimensions)[number], string[]>;
  let rows = base;
  for (const dimension of dimensions) {
    const locked = !narrow && (dimension === "continent" || dimension === "region" || dimension === "country");
    lists[dimension] = locked ? [] : choices(rows, dimension);
    const wanted = locked ? "" : keyOf(query[dimension] ?? "");
    const match = wanted ? lists[dimension].find((item) => keyOf(item) === wanted) : undefined;
    if (!match) continue;
    selected[dimension] = match;
    rows = rows.filter((row) => keyOf(row[dimension]) === wanted);
  }
  rows = rows.filter(columnFilter(query));

  const { rows: used, skipped } = source === "combined" ? withoutOverlap(rows) : { rows, skipped: 0 };
  const groups = groupKeys.filter((group) => !(group === "continent" && level !== "all") && !(group === "region" && level === "country"));
  const usual: Group = groups.includes(look.screen.group) ? look.screen.group : "country";
  const fallback: Group = selected.church || selected.person ? "month" : selected.country || level === "country" ? "church" : usual;
  const group = query.group && groups.includes(query.group) ? query.group : fallback;
  const metrics = look.metrics.filter((item) => item.enabled).map((item) => {
    const known = totalsMetrics.find((m) => m.key === item.key)!;
    return { key: known.key, label: item.label, color: item.color, ink: inkOn(item.color), pair: "pair" in known ? known.pair : "" };
  });
  const visible = (key: string | undefined): key is TotalsKey => metrics.some((item) => item.key === key);
  const metric: TotalsKey = visible(query.metric) ? query.metric : look.screen.metric;
  const pdfMetric: TotalsKey = visible(look.pdf.metric) ? look.pdf.metric : metric;
  let table = groupRows(used, group);
  if (look.hideEmpty) {
    const figures = metrics.filter((item) => (counted as readonly string[]).includes(item.key));
    if (figures.length) table = table.filter((row) => figures.some((item) => row.values[item.key] > 0));
  }
  if (group !== "quarter" && group !== "month") {
    const blank = (a: { label: string }, b: { label: string }) => (!a.label ? 1 : !b.label ? -1 : 0);
    if (look.sort === "name") table.sort((a, b) => blank(a, b) || a.label.localeCompare(b.label, "en", { sensitivity: "base" }));
    else if (look.sort === "reports") table.sort((a, b) => blank(a, b) || b.reports - a.reports);
    else if (metric !== "saved") table.sort((a, b) => blank(a, b) || b.values[metric] - a.values[metric]);
  }

  const byId = new Map(used.map((row, index) => [rows[index], row]));
  const places = groupRows(used.filter((row) => row.country), "country");
  const palette = paletteOf(look.map);
  const bands = mapBands(places.map((row) => row.values[metric]), palette.colors);
  const pdfBands = mapBands(places.map((row) => row.values[pdfMetric]), palette.colors);
  const groupLabel = look.groups[group];
  const chartFor = (key: TotalsKey) => {
    const one = (k: TotalsKey) => metrics.find((item) => item.key === k)!;
    const pair = look.chart.pairs ? chartPairs.find((p) => p.includes(key) && p.every(visible)) : undefined;
    const series = pair
      ? pair.map((k, i) => ({
          key: k,
          color: pair[0] === "saved" ? (i ? look.chart.second : look.chart.first) : i ? "#F1A208" : one(k).color,
          label: k === "saved" || k === "baptized" ? look.chart[k] : one(k).label,
        }))
      : [{ key, color: one(key).color, label: one(key).label }];
    const what = series.map((item) => one(item.key).label).join(" and ");
    const fill = (text: string) => fillTemplate(text, { what, by: groupLabel.toLowerCase() });
    return { what, series, title: fill(look.headings.chart), ranked: fill(look.headings.ranked), full: fill(look.headings.full) };
  };
  // Countries that only reported outside the chosen period.
  const present = new Set(base.map((row) => keyOf(row.country)));
  const passes = columnFilter(query);
  const elsewhere =
    chosenPeriod.kind === "all" || !narrow
      ? []
      : choices(
          all.filter(
            (row) =>
              (status === "all" || row.status === "APPROVED") &&
              (source === "combined" || row.type === source) &&
              dimensions.every((dimension) => !selected[dimension] || keyOf(row[dimension]) === keyOf(selected[dimension])) &&
              passes(row),
          ),
          "country",
        ).filter((name) => !present.has(keyOf(name)));
  const filters = dimensions.map((dimension) => selected[dimension]).filter(Boolean);
  const subtitle = [chosenPeriod.kind === "all" ? "" : chosenPeriod.label, ...filters, source === "combined" ? "" : sources.kinds[source].label].filter(Boolean).join(" | ") || look.allTime;

  return {
    title: look.title,
    subtitle,
    period: { id: chosenPeriod.id, label: chosenPeriod.label, kind: chosenPeriod.kind, from: iso(chosenPeriod.from), to: iso(chosenPeriod.to) },
    selected,
    source,
    status,
    group,
    groupLabel,
    metric,
    home: context.home,
    metrics,
    chart: chartFor(metric),
    pdfChart: { metric: pdfMetric, bands: pdfBands, ...chartFor(pdfMetric) },
    columns: look.sheet.filter((item) => item.enabled).map((item) => ({ key: item.key as SheetColumn, label: item.label })),
    counts: metrics.map((item) => item.key).filter((key) => (counted as readonly string[]).includes(key)),
    layout: totalsLayout(look, periods.dateFormat),
    totals: tally(used),
    reports: rows.length,
    skipped,
    table: table.map(({ order: _order, ...row }) => row),
    map: places.map((row) => ({ country: row.label, reports: row.reports, values: row.values, shape: shapeFor(row.country)?.n ?? "", color: mapColor(row.values[metric], bands, look.map.zero) })),
    mapKey: { bands, none: look.map.none, zero: look.map.zero, shade: palette.name, dots: look.map.dots, names: look.map.names, legend: look.map.legend, views: mapViews, focus: mapFocus(all, used, selected, context), elsewhere },
    sheet: sortRows(rows, query).map((row) => ({
      id: row.id,
      date: dateText(row),
      role: roleNames[row.type],
      continent: row.continent,
      region: row.region,
      country: row.country,
      person: row.person,
      church: row.church,
      coursesCovered: row.coursesCovered,
      contact: row.contact,
      status: row.status,
      values: row.values,
      // Figures already covered by more direct reports stay visible but are left out of the totals.
      omitted: counted.filter((key) => row.values[key] !== undefined && byId.get(row)!.values[key] === undefined) as string[],
    })),
    options: {
      periods: options.map(({ id, label, kind }) => ({ id, label, kind })),
      custom,
      ...lists,
      sources: [{ value: "combined", label: look.labels.combined }, ...types.map((value) => ({ value: value as string, label: sources.kinds[value].label }))],
      groups: groups.map((value) => ({ value, label: look.groups[value] })),
      statusLocked: sources.lockStatus,
      pdf: sources.allowPdf,
      csv: sources.allowCsv,
    },
  };
}
export type Totals = ReturnType<typeof buildTotals>;

export const countingNote =
  "Churches counts each church named in church planter reports once. Salvations and baptisms come from church planter reports, courses and students from trainer reports, and trainer and church figures from national coordinator reports. " +
  "A leader's figures fill in only where no lower level reported them for that place and quarter, so nothing is counted twice. Total trainers and total churches use each leader's latest figure in the period.";

// ---------- loading ----------

const cache = new Map<string, { at: number; rows: Promise<Entry[]> }>();

export function forgetTotals() {
  cache.clear();
}

export async function reportTotals(auth: AccessClaims, query: TotalsQuery, fresh = false, override?: ReportSettings) {
  const scope = await reportScope(auth);
  if (!scope.canViewOthers || (scope.level !== "all" && scope.level !== "region" && scope.level !== "country")) {
    throw new AppError(403, "FORBIDDEN", "You do not have permission to view report totals.");
  }
  const level = scope.level;
  const settings = override ?? (await reportSettings());
  const { sources, areas } = settings;
  const types = (availableSources(auth, scope) as SourceKind[]).filter((type) => sources.kinds[type].enabled);
  const channel: Prisma.ReportWhereInput = sources.channel === "both" || inDemoWorld() ? {} : sources.channel === "app" ? { userId: { not: null } } : { userId: null };
  const where = scopeWhere(auth, scope, { ...channel, reportType: { in: types }, status: { in: ["SUBMITTED", "UNDER_REVIEW", "APPROVED"] } });

  // Filtering reloads often, so the parsed reports are kept briefly.
  const key = `${inDemoWorld()}|${JSON.stringify(where)}`;
  let hit = cache.get(key);
  if (fresh || !hit || Date.now() - hit.at > 60_000) {
    for (const [name, item] of cache) if (Date.now() - item.at > 60_000) cache.delete(name);
    hit = { at: Date.now(), rows: loadEntries(where, fieldsFor, true) };
    hit.rows.catch(() => cache.delete(key));
    cache.set(key, hit);
  }
  const overrides = new Set(level === "region" ? [] : areas.regionOverrides.map((item) => canonicalCountry(item.country).toLowerCase()));
  const rows = applyRules(await hit.rows, settings, level).map((entry) => toTotalsRow(entry, overrides));
  const home = level === "all" ? (hasFullDataAccess(auth) ? areas.allLabel : areas.continentLabel) : scope.places.join(", ");
  return { data: buildTotals(rows, query, { settings, types, level, places: scope.places, home }), settings };
}
