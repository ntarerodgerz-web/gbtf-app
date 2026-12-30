import { Readable } from "node:stream";
import type { ReadableStream } from "node:stream/web";
import type { Response } from "express";
import { Prisma } from "@prisma/client";
import { AppError } from "./errors.js";
import { fetchJotformFile } from "./jotform.js";
import { jotformAnswers, jotformCountry, jotformSubmitter, type JotformAnswer } from "./jotformAnswers.js";
import { storedSubmissions } from "./jotformStore.js";
import { inDemoWorld, prisma } from "./prisma.js";
import { importedAttachmentNames, namingRules, namingSelect, storedAttachmentNames } from "./reportNames.js";
import { detailInclude, reportDetail, reportFields, reportName, reportPeriod } from "./reportFields.js";
import { streamStoredFile } from "./streamFile.js";
import { signFileLink } from "./tokens.js";
import { translateField, translateText } from "./translate.js";

export const REPORTS_FORM_ID = "250868164977070";

export const summarySelect = {
  id: true,
  userId: true,
  reportType: true,
  status: true,
  syncStatus: true,
  submittedAt: true,
  otherRoleDescription: true,
  jotformSubmissionId: true,
  country: { select: { name: true } },
  region: { select: { name: true } },
  user: { select: { profile: { select: { firstName: true, lastName: true } } } },
  ...detailInclude,
} satisfies Prisma.ReportSelect;

type Summary = Prisma.ReportGetPayload<{ select: typeof summarySelect }>;

type Imported = { submittedBy: string; country: string; searchText: string; answers: JotformAnswer[] };

export async function importedReports() {
  if (inDemoWorld()) return new Map<string, Imported>();
  const rows = (await storedSubmissions()).get(REPORTS_FORM_ID) ?? [];
  return new Map<string, Imported>(rows.map((row) => [row.id, row]));
}

function importedPeriod(answers: JotformAnswer[] = []) {
  const find = (...keys: string[]) => answers.find((answer) => keys.includes(answer.key))?.value ?? "";
  return find("11") || [find("105", "97", "112", "143"), find("106", "104", "113", "144")].filter(Boolean).join(" ");
}

export async function summarizeReports(rows: (Summary & { rawJson?: unknown })[], viewerId: string) {
  const imported = rows.some((row) => !reportDetail(row) && row.jotformSubmissionId && !row.rawJson) ? await importedReports() : new Map<string, Imported>();
  return rows.map((row) => {
    const detail = reportDetail(row);
    const source: Partial<Imported> | undefined = row.rawJson
      ? { submittedBy: jotformSubmitter(row.rawJson), country: jotformCountry(row.rawJson), answers: jotformAnswers(row.rawJson) }
      : row.jotformSubmissionId
        ? imported.get(row.jotformSubmissionId)
        : undefined;
    const profile = row.user?.profile;
    return {
      id: row.id,
      reportType: row.reportType,
      status: row.status,
      syncStatus: row.syncStatus,
      submittedAt: row.submittedAt,
      otherRoleDescription: row.otherRoleDescription,
      submittedBy: reportName(detail) || source?.submittedBy || (profile ? `${profile.firstName} ${profile.lastName}` : ""),
      country: row.country?.name ?? source?.country ?? "",
      region: row.region?.name ?? "",
      period: detail ? reportPeriod(detail) : importedPeriod(source?.answers),
      mine: row.userId === viewerId,
    };
  });
}

const imageTypes: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp" };

function importedFiles(raw: unknown) {
  return jotformAnswers(raw).flatMap((answer) => answer.files.map((file, index) => ({ ...file, id: `q${answer.key}-${index}` })));
}

export async function reportPhotos(report: Parameters<typeof storedAttachmentNames>[0] & { rawJson: unknown }) {
  const link = (fileId: string) => signFileLink(`/reports/${report.id}/photos/${fileId}`);
  if (report.attachments.length) {
    return [...(await storedAttachmentNames(report)).values()]
      .filter(({ file }) => file.mimeType.startsWith("image/"))
      .map(({ file, name }) => ({ id: file.id, name, path: link(file.id) }));
  }
  const files = importedFiles(report.rawJson).filter((file) => imageTypes[file.name.split(".").pop()?.toLowerCase() ?? ""]);
  if (!files.length) return [];
  const names = importedAttachmentNames(report, await namingRules());
  return files.slice(0, 12).map((file) => ({ id: file.id, name: names.get(file.id.slice(1)) ?? file.name, path: link(file.id) }));
}

export async function sendReportPhoto(res: Response, reportId: string, fileId: string) {
  const report = await prisma.report.findFirst({ where: { id: reportId, deletedAt: null }, select: namingSelect });
  if (!report) throw new AppError(404, "NOT_FOUND", "File not found.");
  if (report.attachments.some((item) => item.fileId === fileId)) {
    const item = (await storedAttachmentNames(report)).get(fileId);
    if (!item || !Object.values(imageTypes).includes(item.file.mimeType)) throw new AppError(404, "NOT_FOUND", "File not found.");
    await streamStoredFile(res, item.file.storageKey, item.file.mimeType, item.name);
    return;
  }
  const file = importedFiles(report.rawJson).find((item) => item.id === fileId);
  const type = file && imageTypes[file.name.split(".").pop()?.toLowerCase() ?? ""];
  if (!file || !type) throw new AppError(404, "NOT_FOUND", "File not found.");
  const upstream = await fetchJotformFile(file.url);
  res.setHeader("Content-Type", type);
  res.setHeader("Content-Disposition", `inline; filename="${importedAttachmentNames(report, await namingRules()).get(file.id.slice(1)) ?? "photo"}"`);
  res.setHeader("Cache-Control", "private, max-age=3600");
  const stream = Readable.fromWeb(upstream.body as ReadableStream);
  stream.on("error", () => res.destroy());
  res.on("close", () => stream.destroy());
  stream.pipe(res);
}

type Viewable = Parameters<typeof reportFields>[0] & { id: string; originalLanguage: string };

export async function localizedFields(report: Viewable, language: string) {
  return Promise.all(
    reportFields(report).map(async (field) => {
      if (field.kind !== "text") return { ...field, original: field.value };
      const result = await translateField({ entityType: "Report", entityId: report.id, field: field.key, text: field.value, sourceLang: report.originalLanguage, targetLang: language }, false);
      return { ...field, value: result.text, original: field.value };
    }),
  );
}

// Stores an English copy for the admin pages. Only the author's free text is translated.
export async function translateReportToEnglish(id: string) {
  const report = await prisma.report.findUnique({ where: { id }, include: detailInclude });
  if (!report) return;
  if (report.originalLanguage === "en") {
    await prisma.report.update({ where: { id }, data: { translationStatus: "ORIGINAL" } });
    return;
  }
  try {
    const fields = await Promise.all(
      reportFields(report).map(async (field) => [field.label, field.kind === "text" ? await translateText(field.value, report.originalLanguage, "en") : field.value] as const),
    );
    await prisma.report.update({
      where: { id },
      data: { translatedJson: { reportType: report.reportType, ...Object.fromEntries(fields) }, translationStatus: "COMPLETE", translatedAt: new Date() },
    });
  } catch {
    await prisma.report.update({ where: { id }, data: { translationStatus: "FAILED" } }).catch(() => undefined);
  }
}
