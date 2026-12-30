import assert from "node:assert/strict";
import test from "node:test";
import { inPeriod, periodRange, tabulate, toEntry } from "./lib/reportCompile.js";

const row = (reportType: string, submitted: string) =>
  ({ id: "1", reportType, status: "SUBMITTED", submittedAt: new Date(submitted), country: null, region: null }) as Parameters<typeof toEntry>[0];

const planter = (church: string, country: string, saved: string, date = "2026-11-05") => {
  const [year, month, day] = date.split("-");
  return {
    answers: {
      "4": { type: "control_fullname", answer: { first: "Ann", last: "Lee" } },
      "8": { type: "control_textbox", answer: church },
      "9": { type: "control_address", answer: { state: "Gulu", country } },
      "11": { type: "control_datetime", answer: { year, month, day } },
      "12": { type: "control_number", answer: saved },
      "13": { type: "control_number", answer: "2" },
      "18": { type: "control_dropdown", answer: "East Africa" },
    },
  };
};

test("imported planter reports add up by country", () => {
  const base = row("CHURCH_PLANTER_MONTHLY", "2026-11-06");
  const entries = [planter("Grace", "Uganda", "10"), planter("grace ", "Uganda", "5"), planter("Hope", "Kenya", "3"), planter("Zion", "", "1")].map((raw) => toEntry(base, raw)!);
  assert.equal(entries[0].location, "Gulu");
  assert.equal(entries[0].region, "East & Central Africa");
  const table = tabulate(entries, "country", 2);
  assert.deepEqual(table.rows.map((item) => item.label), ["Kenya", "Uganda", ""]);
  assert.deepEqual(table.total, [19, 8]);
  assert.equal(table.reporters, 3);
  assert.deepEqual(table.top, { label: "Uganda", value: 15 });
});

test("implausible dates fall back to the submission date and deleted submissions are skipped", () => {
  const base = row("CHURCH_PLANTER_MONTHLY", "2026-11-06");
  const { from, to } = periodRange({ period: "quarter", from: "2026-10-15" });
  assert.ok(inPeriod(toEntry(base, planter("Grace", "Uganda", "1", "6666-01-01"))!, from, to));
  assert.equal(toEntry(base, { status: "DELETED", ...planter("Grace", "Uganda", "1") }), null);
});

test("quarterly reports count in their own quarter", () => {
  const raw = { answers: { "105": { answer: "Q4" }, "106": { answer: "2026" }, "81": { answer: "2" }, "129": { answer: "30" } } };
  const entry = toEntry(row("TRAINER_QUARTERLY", "2027-01-10"), raw)!;
  const within = (period: "month" | "quarter" | "year", from: string) => {
    const range = periodRange({ period, from });
    return inPeriod(entry, range.from, range.to);
  };
  assert.deepEqual(entry.values, [2, 30]);
  assert.ok(within("quarter", "2026-12-01"));
  assert.ok(within("year", "2026-01-01"));
  assert.ok(!within("quarter", "2027-01-01"));
  assert.ok(!within("month", "2026-12-01"));
});
