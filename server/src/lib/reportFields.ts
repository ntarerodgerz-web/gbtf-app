import type { Prisma, ReportType } from "@prisma/client";
import { jotformAnswers } from "./jotformAnswers.js";

export const detailInclude = {
  churchPlanterReport: true,
  trainerReport: true,
  nationalReport: true,
  regionalReport: true,
  continentalReport: true,
} satisfies Prisma.ReportInclude;

type Detail = Record<string, unknown>;
type WithDetail = Partial<Record<keyof typeof detailInclude, object | null>>;

export function reportDetail(report: WithDetail): Detail | null {
  return (report.churchPlanterReport ?? report.trainerReport ?? report.nationalReport ?? report.regionalReport ?? report.continentalReport ?? null) as Detail | null;
}

export const reportLabels: Record<string, string> = {
  email: "Email",
  phone: "Phone",
  churchName: "Name of the church",
  location: "Location",
  continentalDivision: "Continental division",
  areaOfOperation: "Area of Operation",
  reportedOn: "Time of reporting",
  quarter: "Reporting Quarter",
  year: "Reporting year",
  trainingDate: "Date",
  peopleSaved: "Number of people saved",
  peopleBaptized: "Number of people baptized",
  salvations: "Salvations",
  baptisms: "Baptisms",
  newTrainers: "New Trainers",
  totalTrainers: "Total Trainers",
  newChurchesPlanters: "New Churches/Planters",
  totalChurchesPlanters: "Total Churches/Planters",
  churchPlanterCount: "Number of Churches/Planters",
  nationalCoordinatorCount: "Number of National Coordnators",
  coursesCovered: "Course(s) covered",
  courseCount: "Number of courses",
  studentCount: "Number of students",
  activities: "Activities",
  testimony: "Testimony",
  prayerRequest: "Prayer request",
};

// Free text written by the author. Names, places, and fixed choices stay as entered.
export const narrativeKeys = new Set(["activities", "testimony", "prayerRequest", "coursesCovered", "otherRoleDescription"]);
const choiceKeys = new Set(["continentalDivision", "areaOfOperation"]);
const narrativeJotform = new Set(["14", "15", "17", "80", "156", "159", "162"]);
const choiceJotform = new Set(["70", "18", "119", "146"]);

export type ReportField = { key: string; label: string; value: string; kind: "text" | "choice" | "plain" };

function locationText(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const parts = value as Record<string, unknown>;
  return ["street", "line2", "cell", "subcounty", "city", "state", "postal", "country"]
    .map((key) => (typeof parts[key] === "string" ? (parts[key] as string).trim() : ""))
    .filter(Boolean)
    .join(", ");
}

export function reportName(detail: Detail | null) {
  return detail ? [detail.firstName, detail.lastName].filter(Boolean).join(" ") : "";
}

export function reportPeriod(detail: Detail | null) {
  if (!detail) return "";
  if (detail.reportedOn instanceof Date) return detail.reportedOn.toISOString().slice(0, 10);
  return [detail.quarter, detail.year].filter(Boolean).join(" ");
}

export function reportFields(report: WithDetail & { reportType: ReportType; otherRoleDescription: string | null; rawJson?: unknown }): ReportField[] {
  const detail = reportDetail(report);
  const fields: ReportField[] = [];
  if (detail) {
    const name = reportName(detail);
    if (name) fields.push({ key: "name", label: "Name", value: name, kind: "plain" });
    for (const [key, label] of Object.entries(reportLabels)) {
      const raw = key === "location" ? locationText(detail.locationJson ?? detail.addressJson) : detail[key];
      const value = raw instanceof Date ? raw.toISOString().slice(0, 10) : raw == null ? "" : String(raw).trim();
      if (!value) continue;
      fields.push({ key, label, value, kind: narrativeKeys.has(key) ? "text" : choiceKeys.has(key) ? "choice" : "plain" });
    }
    return fields;
  }
  if (report.otherRoleDescription) fields.push({ key: "otherRoleDescription", label: "Describe your GBTF role", value: report.otherRoleDescription, kind: "text" });
  if (report.rawJson) {
    for (const answer of jotformAnswers(report.rawJson)) {
      if (answer.files.length || answer.type === "control_inputLanguage") continue;
      if (answer.key === "70" && answer.value === report.otherRoleDescription) continue;
      const kind = narrativeJotform.has(answer.key) ? "text" : choiceJotform.has(answer.key) ? "choice" : "plain";
      fields.push({ key: `q${answer.key}`, label: answer.label, value: answer.value, kind });
    }
  }
  return fields;
}
