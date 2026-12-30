import assert from "node:assert/strict";
import test from "node:test";
import type { Compiled } from "./lib/reportCompile.js";
import { attachmentNames, compiledFilename, exportFilename, importedAttachmentNames, namePart, reportPdfName } from "./lib/reportNames.js";

type Named = Parameters<typeof reportPdfName>[0];
const base = { id: "3f2a9c10-1111-4222-8333-444444a1b2c3", status: "SUBMITTED", submittedAt: new Date("2026-12-30T10:00:00Z"), country: { name: "South Sudan", region: null }, region: null };

test("individual reports follow the naming convention", () => {
  const planter = { ...base, reportType: "CHURCH_PLANTER_MONTHLY", churchPlanterReport: { firstName: "DANIEL", lastName: "o'kello", reportedOn: new Date("2026-12-29"), locationJson: {} } } as unknown as Named;
  assert.equal(reportPdfName(planter), "GBTF_2026-12-29_Church-Planter-Report_South-Sudan_Daniel-Okello_A1B2C3.pdf");
  const director = { ...base, reportType: "REGIONAL_DIRECTOR", regionalReport: { firstName: "Esther", lastName: "Wanjiru", quarter: "Q4", year: "2026", areaOfOperation: "East & Central Africa" } } as unknown as Named;
  assert.equal(reportPdfName(director), "GBTF_2026-Q4_Regional-Director-Report_East-and-Central-Africa_Esther-Wanjiru_A1B2C3.pdf");
  const other = { ...base, country: null, reportType: "OTHER", user: { profile: { firstName: "Zoë", lastName: "N'Diaye" } } } as unknown as Named;
  assert.equal(reportPdfName(other), "GBTF_2026-12-30_Other-Report_Zoe-NDiaye_A1B2C3.pdf");
});

test("unsafe or non-Latin text is cleaned", () => {
  assert.equal(namePart("../../etc/passwd"), "Etc-Passwd");
  assert.equal(namePart("محمد"), "");
  assert.equal(namePart("eSwatini"), "eSwatini");
  assert.ok(namePart("word ".repeat(30)).length <= 32);
});

test("attachments are numbered by kind", () => {
  assert.deepEqual(attachmentNames("S", [{ name: "IMG_1.JPEG" }, { name: "notes.pdf" }, { name: "x", mime: "image/png" }]), ["S_Photo-01.jpg", "S_Attachment-01.pdf", "S_Photo-02.png"]);
  const raw = { answers: { "16": { type: "control_fileupload", answer: ["https://www.jotform.com/uploads/a/IMG 1.jpg"] } } };
  const names = importedAttachmentNames({ ...base, reportType: "OTHER", rawJson: raw } as unknown as Named);
  assert.equal(names.get("16-0"), "GBTF_2026-12-30_Other-Report_South-Sudan_A1B2C3_Photo-01.jpg");
});

test("compiled reports and exports are named consistently", () => {
  const data = { period: "quarter", from: "2026-10-01", to: "2026-12-31", area: ["Uganda"], source: "CHURCH_PLANTER_MONTHLY", status: "all", group: "church", groupLabel: "Church", demo: false, options: { groups: [{ value: "church" }] } } as unknown as Compiled;
  assert.equal(compiledFilename(data), "GBTF_2026-Q4_Summary_Uganda_Church-Planters");
  assert.equal(compiledFilename({ ...data, period: "month", group: "month", groupLabel: "Month", status: "approved", demo: true }), "GBTF_DEMO_2026-10_Summary_Uganda_Church-Planters_By-Month_Approved");
  assert.equal(exportFilename("GBTF Reports", new Date("2026-12-30")), "GBTF_2026-12-30_Reports.csv");
});
