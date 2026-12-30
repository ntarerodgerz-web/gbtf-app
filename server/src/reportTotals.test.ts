import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mapBands, mapColor, mapColors, shapeFor } from "./lib/worldMap.js";
import test from "node:test";
import { totalsCsv, totalsFile, totalsPdf } from "./lib/reportTotalsExport.js";
import { defaultReportSettings, parseReportSettings, sourceKinds, type SourceKind } from "./lib/reportSettings.js";
import { buildTotals, numberTest, tally, toTotalsRow, withoutOverlap, type TotalsRow } from "./lib/reportTotals.js";

const day = (value: string) => +new Date(`${value}T00:00:00Z`);
let next = 0;
const row = (type: SourceKind, extra: Partial<TotalsRow> = {}): TotalsRow => {
  const quarterly = type !== "CHURCH_PLANTER_MONTHLY";
  return {
    id: String(++next), type, status: "SUBMITTED", quarterly,
    start: day(quarterly ? "2026-10-01" : "2026-11-05"), end: day(quarterly ? "2026-12-31" : "2026-11-05"), submitted: day("2026-12-01"),
    continent: "Africa", region: "East & Central Africa", country: "Uganda", person: "Ann Lee", church: "", coursesCovered: "", contact: "", values: {}, ...extra,
  };
};
// Most checks look at the current quarter.
const quarterly = { ...defaultReportSettings, totals: { ...defaultReportSettings.totals, screen: { ...defaultReportSettings.totals.screen, period: "default" as const } } };
const context = { settings: quarterly, types: [...sourceKinds], level: "all" as const, places: [], home: "All countries", now: new Date("2026-12-20") };

const rows = [
  row("CHURCH_PLANTER_MONTHLY", { church: "Grace", values: { saved: 10, baptized: 4 } }),
  row("CHURCH_PLANTER_MONTHLY", { church: "grace ", values: { saved: 5, baptized: 1 } }),
  row("CHURCH_PLANTER_MONTHLY", { church: "Hope", country: "Malawi", region: "Southern Africa", person: "Ben Phiri", values: { saved: 3, baptized: 0 } }),
  row("TRAINER_QUARTERLY", { person: "Tom", values: { courses: 2, students: 30 } }),
  row("NATIONAL_COORDINATOR", { person: "Cora", values: { saved: 15, totalTrainers: 8, newTrainers: 2, totalChurches: 20, newChurches: 3, courses: 6, students: 90 } }),
  row("NATIONAL_COORDINATOR", { person: "Cora", start: day("2026-07-01"), end: day("2026-09-30"), values: { totalTrainers: 6, newTrainers: 1 } }),
  row("REGIONAL_DIRECTOR", { person: "Dan", country: "", values: { totalTrainers: 50 } }),
];

test("combined totals count each figure once", () => {
  const data = buildTotals(rows, {}, context);
  assert.equal(data.subtitle, "Oct - Dec 2026");
  assert.deepEqual(data.totals, { saved: 18, baptized: 5, churches: 2, totalTrainers: 8, newTrainers: 2, totalChurches: 20, newChurches: 3, courses: 2, students: 30, countries: 2, regions: 2, continents: 1 });
  assert.deepEqual(data.sheet.find((item) => item.person === "Cora")!.omitted, ["saved", "courses", "students"]);
});

test("running totals use the latest figure", () => {
  const data = buildTotals(rows, { period: "all" }, context);
  assert.equal(data.subtitle, "All-Time Report");
  assert.equal(data.totals.totalTrainers, 8);
  assert.equal(data.totals.newTrainers, 3);
  assert.equal(tally(withoutOverlap(rows).rows).saved, 18);
});

test("filters narrow every total", () => {
  const data = buildTotals(rows, { country: "malawi" }, context);
  assert.equal(data.subtitle, "Oct - Dec 2026 | Malawi");
  assert.equal(data.totals.saved, 3);
  assert.equal(data.totals.countries, 1);
  assert.equal(data.group, "church");
  assert.equal(buildTotals(rows, { person: "Cora" }, context).totals.students, 90);
  assert.equal(buildTotals(rows, { source: "REGIONAL_DIRECTOR" }, context).totals.totalTrainers, 50);
  assert.equal(buildTotals(rows, { columns: { saved: ">=10" } }, context).reports, 2);
  assert.equal(buildTotals(rows, { period: "custom", from: "2026-11-01", to: "2026-11-30" }, context).reports, 3);
  assert.equal(buildTotals(rows, { search: "phiri" }, context).totals.saved, 3);
});

test("an empty new quarter opens on the latest one with reports", () => {
  assert.equal(buildTotals(rows, {}, { ...context, now: new Date("2027-01-02") }).period.label, "Oct - Dec 2026");
});

test("number filters and continents", () => {
  assert.ok(numberTest("5-10")!(7));
  assert.ok(!numberTest("=0")!(undefined));
  assert.equal(numberTest("abc"), null);
  const base = { type: "CHURCH_PLANTER_MONTHLY", status: "SUBMITTED", start: 0, end: 0, quarterly: false, person: "", emails: [], church: "", location: "", values: [1, 2] } as const;
  const away = toTotalsRow({ ...base, emails: [], values: [1, 2], country: "Canada", region: "West Africa" });
  assert.deepEqual([away.continent, away.region], ["North America", ""]);
  assert.equal(toTotalsRow({ ...base, emails: [], values: [1, 2], country: "Kenya", region: "East & Central Africa" }).continent, "Africa");
});

test("every country in the list has a place on the map", () => {
  const list = [...readFileSync(new URL("../../src/content/countries.ts", import.meta.url), "utf8").matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  assert.ok(list.length > 200);
  assert.deepEqual(list.filter((name) => name !== "Other" && !shapeFor(name)), []);
});

test("map colors split totals into ranges", () => {
  assert.deepEqual(mapBands([0]), []);
  assert.deepEqual(mapBands([1]).map((band) => band.label), ["1"]);
  const bands = mapBands([4, 300, 6653]);
  assert.equal(bands.length, 5);
  assert.equal(bands[0].from, 1);
  assert.equal(bands[4].to, 6653);
  bands.slice(1).forEach((band, i) => assert.equal(band.from, bands[i].to + 1));
  assert.equal(mapColor(0, bands), mapColors.zero);
  const away = row("TRAINER_QUARTERLY", { country: "Argentina", start: day("2026-01-01"), end: day("2026-03-31"), values: { students: 9 } });
  assert.deepEqual(buildTotals([...rows, away], {}, context).mapKey.elsewhere, ["Argentina"]);
  const all = buildTotals([...rows, away], { period: "all" }, context);
  assert.deepEqual(all.mapKey.elsewhere, []);
  assert.equal(all.map.find((item) => item.country === "Argentina")!.color, mapColors.zero);
});

test("totals report settings shape the report and its downloads", async () => {
  const base = defaultReportSettings.totals;
  assert.equal(buildTotals(rows, {}, { ...context, settings: defaultReportSettings }).period.id, "all");
  assert.equal(parseReportSettings({ headings: { accent: "#112233", footer: "Old" } }).totals.accent, "#112233");
  const settings = parseReportSettings({
    totals: {
      title: "MY REPORT",
      metrics: [{ key: "students", label: "Learners", color: "#FFFF00", enabled: true }, { key: "baptized", label: "Baptisms", color: "#000000", enabled: false }],
      groups: { region: "Zone" },
      sort: "name",
      map: { palette: "custom", low: "#FFFFFF", high: "#000000", zero: "#FF0000" },
      sheet: [{ key: "contact", label: "Contact", enabled: false }],
      screen: { group: "region", metric: "students" },
      pdf: { metric: "follow", orientation: "portrait", mapArea: "Africa", showPageNumbers: true, fileWord: "Mine" },
      csv: { showHeader: false, separator: "semicolon" },
    },
  });
  const data = buildTotals(rows, {}, { ...context, settings });
  assert.equal(data.title, "MY REPORT");
  assert.deepEqual([data.group, data.groupLabel, data.metric, data.metrics[0].ink, data.metrics.length], ["region", "Zone", "students", "#222222", base.metrics.length - 1]);
  assert.deepEqual(data.table.map((row) => row.label), ["East & Central Africa", "Southern Africa"]);
  assert.equal(data.chart.title, "Learners by zone");
  assert.equal(data.map.find((item) => item.country === "Malawi")!.color, "#FF0000");
  assert.equal(buildTotals(rows, { metric: "saved" }, { ...context, settings }).chart.series.length, 1);
  assert.ok(totalsCsv(data, settings, "summary").includes("Zone;Learners;Salvations"));
  assert.ok(!totalsCsv(data, settings, "sheet").includes("Contact"));
  assert.ok(totalsFile(data, settings, "summary").includes("Mine"));
  assert.ok((await totalsPdf(data, settings)).length > 1000);
  assert.throws(() => parseReportSettings({ totals: { metrics: [{ key: "saved", label: "S", color: "#000000", enabled: false }] } }), /hidden/);
});

test("the map zooms to the selected area", async () => {
  const focus = (query: object, extra = {}) => buildTotals(rows, { period: "all", ...query }, { ...context, ...extra }).mapKey.focus;
  assert.equal(focus({}), null);
  assert.equal(focus({ continent: "Africa" })!.name, "Africa");
  const east = focus({ region: "East & Central Africa" })!;
  assert.ok(east.inside.includes("Kenya") && !east.inside.includes("Malawi"));
  assert.ok(east.box[2] - east.box[0] < 600);
  const [x, y] = shapeFor("Malawi")!.p;
  const one = focus({ country: "Malawi" })!.box;
  assert.ok(one[0] < x && x < one[2] && one[1] < y && y < one[3]);
  assert.equal(focus({ person: "Ben Phiri" })!.name, "Malawi");
  assert.equal(focus({}, { level: "region", places: ["Southern Africa"] })!.name, "Southern Africa");
  assert.equal(parseReportSettings({ totals: { pdf: { mapView: "World" }, screen: { mapView: "Asia" } } }).totals.pdf.mapArea, "auto");
  assert.equal(parseReportSettings({ totals: { screen: { mapView: "Asia" } } }).totals.screen.mapArea, "Asia");
  assert.ok((await totalsPdf(buildTotals(rows, { period: "all", region: "East & Central Africa" }, context), defaultReportSettings)).length > 1000);
});
