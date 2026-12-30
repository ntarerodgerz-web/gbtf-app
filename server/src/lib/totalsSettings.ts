import { z } from "zod";

// How the Totals Report looks on screen and in downloads.

export const totalsMetrics = [
  { key: "saved", label: "Salvations", color: "#38761D" },
  { key: "baptized", label: "Baptisms", color: "#1C4587" },
  { key: "churches", label: "Churches", color: "#B45F06" },
  { key: "totalTrainers", label: "Total Trainers", color: "#674EA7", pair: "Trainers" },
  { key: "newTrainers", label: "New Trainers", color: "#7F6BB8", pair: "Trainers" },
  { key: "totalChurches", label: "Total Churches", color: "#A64D79", pair: "Churches/Planters" },
  { key: "newChurches", label: "New Churches", color: "#B5658E", pair: "Churches/Planters" },
  { key: "courses", label: "Total Courses Covered", color: "#0B6E7F" },
  { key: "students", label: "Students", color: "#134F5C" },
  { key: "countries", label: "Countries", color: "#434343" },
  { key: "regions", label: "Regions", color: "#595959" },
  { key: "continents", label: "Continents", color: "#6F6F6F" },
] as const;
export type TotalsKey = (typeof totalsMetrics)[number]["key"];
export const metricKeys = totalsMetrics.map((item) => item.key) as [TotalsKey, ...TotalsKey[]];

export const groupOptions = { country: "Country", region: "Region", continent: "Continent", church: "Church", person: "Planter / Reporter", quarter: "Quarter", month: "Month" } as const;
export type Group = keyof typeof groupOptions;
export const groupKeys = Object.keys(groupOptions) as [Group, ...Group[]];

export const sheetColumns = { date: "Date", role: "Role", continent: "Continent", region: "Region", country: "Country", person: "Name", church: "Church", coursesCovered: "Courses Covered", contact: "Contact" } as const;
export type SheetColumn = keyof typeof sheetColumns;
export const filterKeys = ["continent", "region", "country", "person", "church", "source", "status"] as const;
export const sectionKeys = ["chart", "map", "ranked", "full"] as const;
export const mapAreas = ["World", "Africa", "Asia", "Europe", "North America", "Oceania", "South America"] as const;
export const totalsTokens = ["what", "by"];

export const mapPalettes = {
  green: { name: "green", colors: ["#B5E3B8", "#7CCB86", "#43AE5C", "#1F8A40", "#0B5A2A"] },
  blue: { name: "blue", colors: ["#C6DBEF", "#8DBEE0", "#4A94C9", "#2171B5", "#08306B"] },
  purple: { name: "purple", colors: ["#DCD3EE", "#B7A6D9", "#8F78C4", "#6A4CA8", "#3F1F7A"] },
  orange: { name: "orange", colors: ["#FDD0A2", "#FDAE6B", "#F16913", "#C2410C", "#7F2704"] },
  red: { name: "red", colors: ["#FCBBA1", "#FC9272", "#EF4530", "#B8121C", "#67000D"] },
  teal: { name: "teal", colors: ["#BFE8E3", "#7FCFC6", "#35AFA6", "#0F7F7A", "#084C4C"] },
};

const line = (max = 80) => z.string().trim().max(max, `Use ${max} characters or fewer.`).transform((value) => value.replace(/[\r\n\t]+/g, " "));
const required = (max = 80) => line(max).refine((value) => value.length > 0, "This field is required.");
const fileWord = required(32).refine((value) => /[A-Za-z0-9]/.test(value.normalize("NFKD")), "Use at least one Latin letter or digit.");
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Choose a valid color.");
const flag = z.boolean();
const mapArea = z.enum(["auto", ...mapAreas]);
const cards = z.enum(["compact", "classic"]);
const int = (min: number, max: number) => z.number().int("Enter a whole number.").min(min, `Enter ${min} or more.`).max(max, `Enter ${max} or fewer.`);
const note = z.string().trim().max(600, "Use 600 characters or fewer.");
const record = <K extends string, V extends z.ZodType>(keys: readonly K[], value: V) =>
  z.object(Object.fromEntries(keys.map((key) => [key, value])) as Record<K, V>);
const ordered = <T extends z.ZodRawShape>(shape: T) => z.array(z.object({ key: z.string().max(30), enabled: flag, ...shape })).max(30);

export const totalsSchema = z.object({
  title: required(80),
  allTime: required(60),
  showLogo: flag,
  accent: color,
  logoColor: color,
  filterColor: color,
  filterBoxColor: color,
  headerColor: color,
  chartColor: color,
  font: z.enum(["sans", "serif"]),
  metrics: ordered({ label: required(40), color }),
  groups: record(groupKeys, required(40)),
  labels: z.object({ period: required(40), source: required(40), status: required(40), combined: required(60), total: required(30), unspecified: required(40), reports: required(30) }),
  headings: z.object({ chart: required(80), ranked: required(80), map: required(60), full: required(80) }),
  sort: z.enum(["highest", "name", "reports"]),
  hideEmpty: flag,
  showReports: flag,
  stripes: flag,
  chart: z.object({ pairs: flag, values: flag, first: color, second: color, saved: required(30), baptized: required(30) }),
  map: z.object({
    palette: z.enum(["green", "blue", "purple", "orange", "red", "teal", "custom"]),
    low: color,
    high: color,
    zero: color,
    none: color,
    dots: flag,
    names: flag,
    legend: flag,
  }),
  sheet: ordered({ label: required(40) }),
  screen: z.object({
    tab: z.enum(["summary", "sheet", "list"]),
    period: z.enum(["all", "default", "month", "quarter", "half", "year"]),
    source: z.enum(["combined", "CHURCH_PLANTER_MONTHLY", "TRAINER_QUARTERLY", "NATIONAL_COORDINATOR", "REGIONAL_DIRECTOR", "CONTINENTAL_DIRECTOR"]),
    group: z.enum(groupKeys),
    metric: z.enum(metricKeys),
    mapArea,
    sections: ordered({}),
    filters: record(filterKeys, flag),
    showDates: flag,
    showMetrics: flag,
    cards,
    showCount: flag,
    showHints: flag,
    showMapViews: flag,
    showMapList: flag,
    showNote: flag,
    chartBars: int(5, 100),
    chartSize: z.enum(["small", "medium", "large"]),
    mapSize: z.enum(["small", "medium", "large"]),
    sheetRows: int(50, 2000),
    note,
  }),
  pdf: z.object({
    pageSize: z.enum(["A4", "LETTER", "A3"]),
    orientation: z.enum(["landscape", "portrait"]),
    metric: z.enum(["follow", ...metricKeys]),
    mapArea,
    mapSide: z.enum(["right", "left"]),
    showDates: flag,
    showFilters: flag,
    showMetrics: flag,
    cards,
    showChart: flag,
    showRanked: flag,
    showMap: flag,
    showFull: flag,
    chartBars: int(4, 30),
    footer: line(120),
    showFooterDate: flag,
    showPageNumbers: flag,
    showNote: flag,
    note,
    fileWord,
    sheetWord: fileWord,
  }),
  csv: z.object({
    showHeader: flag,
    showTotal: flag,
    showNote: flag,
    blankZeros: flag,
    separator: z.enum(["comma", "semicolon", "tab"]),
  }),
});
export type TotalsSettings = z.infer<typeof totalsSchema>;

export const defaultTotalsSettings: TotalsSettings = {
  title: "GBTF CHURCH PLANTING REPORT",
  allTime: "All-Time Report",
  showLogo: true,
  accent: "#9111FF",
  logoColor: "#0B5394",
  filterColor: "#8C8C8C",
  filterBoxColor: "#434343",
  headerColor: "#434343",
  chartColor: "#F1F1F1",
  font: "sans",
  metrics: totalsMetrics.map(({ key, label, color }) => ({ key, enabled: true, label, color })),
  groups: { ...groupOptions },
  labels: { period: "Period", source: "Reports from", status: "Status", combined: "All reports combined", total: "Total", unspecified: "Not specified", reports: "Reports" },
  headings: { chart: "{what} by {by}", ranked: "{what} by {by}: Viewed in the table", map: "See the map", full: "All totals by {by}" },
  sort: "highest",
  hideEmpty: false,
  showReports: true,
  stripes: true,
  chart: { pairs: true, values: true, first: "#4285F4", second: "#EA4335", saved: "Saved", baptized: "Baptized" },
  map: { palette: "green", low: "#B5E3B8", high: "#0B5A2A", zero: "#F2B134", none: "#E3E5E8", dots: true, names: true, legend: true },
  sheet: Object.entries(sheetColumns).map(([key, label]) => ({ key, enabled: true, label })),
  screen: {
    tab: "summary",
    period: "all",
    source: "combined",
    group: "country",
    metric: "saved",
    mapArea: "auto",
    sections: sectionKeys.map((key) => ({ key, enabled: true })),
    filters: { continent: true, region: true, country: true, person: true, church: true, source: true, status: true },
    showDates: true,
    showMetrics: true,
    cards: "compact",
    showCount: true,
    showHints: true,
    showMapViews: true,
    showMapList: true,
    showNote: true,
    chartBars: 40,
    chartSize: "medium",
    mapSize: "medium",
    sheetRows: 200,
    note: "",
  },
  pdf: {
    pageSize: "A4",
    orientation: "landscape",
    metric: "saved",
    mapArea: "auto",
    mapSide: "right",
    showDates: true,
    showFilters: true,
    showMetrics: true,
    cards: "compact",
    showChart: true,
    showRanked: true,
    showMap: true,
    showFull: true,
    chartBars: 14,
    footer: "GBTF Reporting System",
    showFooterDate: true,
    showPageNumbers: false,
    showNote: true,
    note: "",
    fileWord: "Church Planting Report",
    sheetWord: "Report Sheet",
  },
  csv: { showHeader: true, showTotal: true, showNote: true, blankZeros: false, separator: "comma" },
};

// Settings saved before the Totals Report had its own keep the shared look they were using.
export function inheritedTotals(headings: Record<string, unknown>) {
  const pick = (key: string, fallback: unknown) => headings[key] ?? fallback;
  const base = defaultTotalsSettings;
  return {
    showLogo: pick("showLogo", base.showLogo),
    accent: pick("accent", base.accent),
    labels: { total: pick("total", base.labels.total), unspecified: pick("unspecified", base.labels.unspecified) },
    pdf: { pageSize: pick("pageSize", base.pdf.pageSize), footer: pick("footer", base.pdf.footer), showFooterDate: pick("showFooterDate", base.pdf.showFooterDate), note: pick("note", "") },
  };
}

// Before the map followed the filters, "World" was the default. A continent chosen back then is kept.
export function upgradeTotals(saved: unknown) {
  if (!saved || typeof saved !== "object") return saved;
  const copy = { ...(saved as Record<string, any>) };
  for (const part of ["screen", "pdf"]) {
    const old = copy[part];
    if (old && typeof old === "object" && old.mapArea === undefined && old.mapView && old.mapView !== "World") copy[part] = { ...old, mapArea: old.mapView };
  }
  return copy;
}

function tidy<T extends { key: string }>(items: T[], known: T[]) {
  const seen = new Set<string>();
  const kept = items.filter((item) => known.some((k) => k.key === item.key) && !seen.has(item.key) && seen.add(item.key));
  return [...kept, ...known.filter((k) => !seen.has(k.key)).map((k) => ({ ...k }))];
}

// Returns a problem to report, or an empty string.
export function checkTotals(t: TotalsSettings) {
  t.metrics = tidy(t.metrics, defaultTotalsSettings.metrics);
  t.sheet = tidy(t.sheet, defaultTotalsSettings.sheet);
  t.screen.sections = tidy(t.screen.sections, defaultTotalsSettings.screen.sections);
  const shown = new Set(t.metrics.filter((m) => m.enabled).map((m) => m.key));
  if (!shown.size) return "Totals Report: show at least one total.";
  if (!shown.has(t.screen.metric)) return "Totals Report: the total shown when the report opens is hidden. Choose another one or show it again.";
  if (t.pdf.metric !== "follow" && !shown.has(t.pdf.metric)) return "Totals Report: the total used in the PDF chart and map is hidden. Choose another one or show it again.";
  if (!t.sheet.some((c) => c.enabled)) return "Totals Report: show at least one report sheet column.";
  if (!t.screen.showMetrics && !t.screen.sections.some((s) => s.enabled)) return "Totals Report: show at least one part of the report on screen.";
  const p = t.pdf;
  if (!p.showMetrics && !p.showChart && !p.showRanked && !p.showMap && !p.showFull) return "Totals Report: include at least one part of the report in the PDF.";
  return "";
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// Dark text on light backgrounds, white on everything else.
export function inkOn(hex: string) {
  const [r, g, b] = rgb(hex);
  return (r * 299 + g * 587 + b * 114) / 1000 > 170 ? "#222222" : "#FFFFFF";
}

export function paletteOf(map: TotalsSettings["map"]) {
  if (map.palette !== "custom") return mapPalettes[map.palette];
  const a = rgb(map.low), b = rgb(map.high);
  const colors = [0, 1, 2, 3, 4].map((i) => `#${a.map((v, c) => Math.round(v + ((b[c] - v) * i) / 4).toString(16).padStart(2, "0")).join("").toUpperCase()}`);
  return { name: "", colors };
}
