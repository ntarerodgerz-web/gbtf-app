import assert from "node:assert/strict";
import test from "node:test";
import { applyRules, choosePeriod, periodParts, periodRange, tabulate, type Entry } from "./lib/reportCompile.js";
import { attachmentNames, exportFilename, reportPdfName } from "./lib/reportNames.js";
import { defaultReportSettings, parseReportSettings } from "./lib/reportSettings.js";

const day = (value: string) => +new Date(`${value}T00:00:00Z`);
const entry = (extra: Partial<Entry> = {}): Entry => ({
  type: "CHURCH_PLANTER_MONTHLY", status: "SUBMITTED", start: day("2026-11-05"), end: day("2026-11-05"), submitted: day("2026-12-02"), quarterly: false,
  person: "Ann Lee", emails: ["ann@example.org"], church: "Grace", location: "", country: "Uganda", region: "East & Central Africa", values: [1, 2], ...extra,
});

test("settings fall back to defaults and reject unusable choices", () => {
  assert.deepEqual(parseReportSettings({}), defaultReportSettings);
  assert.throws(() => parseReportSettings({ naming: { report: "{nope}" } }), /not available/);
  assert.throws(() => parseReportSettings({ naming: { prefix: "###" } }), /File naming > prefix/);
  assert.throws(() => parseReportSettings({ periods: { kinds: { quarter: { enabled: false } } } }), /default period/);
  assert.throws(() => parseReportSettings({ areas: { groups: [{ name: "Kenya", countries: ["Uganda"] }] } }), /already the name/);
  assert.throws(() => parseReportSettings({ sources: { allowPdf: false, allowCsv: false } }), /PDF or CSV/);
});

test("configured file names", () => {
  const { naming } = parseReportSettings({ naming: { prefix: "org", report: "{ref} Ministry {church} {region}", separator: "-", wordSeparator: "_", letterCase: "lower", referenceLength: 8, photoWord: "Image" } });
  const report = { id: "abcd1234ef", reportType: "CHURCH_PLANTER_MONTHLY", status: "SUBMITTED", submittedAt: new Date(), country: { name: "Uganda", region: null }, region: null, churchPlanterReport: { churchName: "Grace Chapel", reportedOn: new Date() } };
  assert.equal(reportPdfName(report as unknown as Parameters<typeof reportPdfName>[0], naming), "cd1234ef-ministry-grace_chapel-east_and_central_africa.pdf");
  assert.deepEqual(attachmentNames("s", [{ name: "a.png" }], naming), ["s-image_01.png"]);
  assert.deepEqual(attachmentNames("s", [{ name: 'my "pic" é.png' }], { ...naming, renameAttachments: false }), ["my _pic_ _.png"]);
  assert.equal(exportFilename("Register", new Date("2026-12-30"), { ...defaultReportSettings.naming, dateStyle: "compact" }), "GBTF_20261230_Register.csv");
});

test("configured periods", () => {
  const range = periodRange({ period: "quarter", from: "2027-01-10" }, new Date(), 8);
  assert.deepEqual(range, { from: day("2026-11-01"), to: day("2027-01-31") });
  assert.deepEqual(periodParts(range.from, 8), { year: "2026-2027", quarter: 2, half: 1 });
  const { periods } = parseReportSettings({ periods: { kinds: { half: { enabled: true } }, defaultKind: "half", openOn: "previous", maxCustomDays: 31, named: [{ name: "Campaign", from: "2026-01-01", to: "2026-06-30" }] } });
  assert.equal(choosePeriod({}, periods, new Date("2026-12-30")).from, day("2026-01-01"));
  assert.equal(choosePeriod({ period: "named", named: "Campaign" }, periods).to, day("2026-06-30"));
  assert.throws(() => choosePeriod({ period: "custom", from: "2026-01-01", to: "2026-03-01" }, periods), /too long/);
});

test("exclusions, moved countries, and date basis", () => {
  const settings = parseReportSettings({
    senders: { excluded: ["TEST@example.org", "John Doe"] },
    areas: { excluded: ["Kenya"], africaOnly: true, includeUnknown: false, regionOverrides: [{ country: "Uganda", region: "Great Lakes" }] },
    periods: { dateBasis: "submitted" },
  });
  const kept = applyRules([entry(), entry({ emails: ["test@example.org"] }), entry({ person: "john  doe" }), entry({ country: "Kenya" }), entry({ country: "India" }), entry({ country: "" })], settings, "all");
  assert.equal(kept.length, 1);
  assert.equal(kept[0].region, "Great Lakes");
  assert.equal(kept[0].start, day("2026-12-02"));
  assert.equal(applyRules([entry()], settings, "region")[0].region, "East & Central Africa");
});

test("sorting, empty rows, and running totals", () => {
  const list = [entry({ values: [5, 10] }), entry({ start: day("2027-02-01"), values: [5, 12] }), entry({ country: "Kenya", values: [1, 3] }), entry({ country: "Mali", values: [0, 0] })];
  const table = tabulate(list, "country", 2, { latest: [false, true], sort: "highest", hideEmpty: true });
  assert.deepEqual(table.rows.map((row) => [row.label, ...row.values]), [["Uganda", 10, 12], ["Kenya", 1, 3]]);
  assert.deepEqual(table.total, [11, 15]);
});
