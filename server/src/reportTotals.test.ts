import assert from "node:assert/strict";
import test from "node:test";
import { defaultReportSettings, sourceKinds, type SourceKind } from "./lib/reportSettings.js";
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
const context = { settings: defaultReportSettings, types: [...sourceKinds], level: "all" as const, places: [], home: "All countries", now: new Date("2026-12-20") };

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
