import { Prisma, ReportType } from "@prisma/client";
import { answerText, jotformAnswers, jotformDate, jotformLanguage, rawParts } from "./jotformAnswers.js";
import { prisma } from "./prisma.js";
import { importedPlace, notifyReviewers } from "./reportAccess.js";

const REPORTS = "250868164977070";
const TRAINERS = "242433212574046";
const BENEFICIARIES = "260922536232049";
const FAITH = "250985670155565";
const PAYMENTS = "263626110122039";
const REPAIR_JOB = "jotform.repair.v1";

function pick(raw: unknown, ...labels: string[]) {
  const answers = jotformAnswers(raw);
  for (const label of labels) {
    const found = answers.find((item) => item.label.toLowerCase().includes(label));
    if (found?.value) return found.value;
  }
  return "";
}

function nameOf(raw: unknown, key: string, fallbackFirst: string, fallbackLast: string) {
  const parts = rawParts(raw, key);
  const first = [parts.first, parts.middle].filter(Boolean).join(" ");
  if (first || parts.last) return { firstName: first || fallbackFirst, lastName: parts.last || "" };
  const words = answerText(raw, key).split(/\s+/).filter(Boolean);
  return words.length ? { firstName: words[0], lastName: words.slice(1).join(" ") } : { firstName: fallbackFirst, lastName: fallbackLast };
}

function numeric(value: string) {
  const parsed = Number(value.replace(/[^\d.]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

// Older GBTF Reports submissions predate the role question, so the answered section identifies the role.
export function reportTypeFrom(raw: unknown): { reportType: ReportType; otherRoleDescription: string | null } {
  const role = answerText(raw, "70").toLowerCase();
  const typed = (reportType: ReportType) => ({ reportType, otherRoleDescription: null });
  if (role.includes("trainer")) return typed("TRAINER_QUARTERLY");
  if (role.includes("national")) return typed("NATIONAL_COORDINATOR");
  if (role.includes("regional")) return typed("REGIONAL_DIRECTOR");
  if (role.includes("continent")) return typed("CONTINENTAL_DIRECTOR");
  if (role.includes("church")) return typed("CHURCH_PLANTER_MONTHLY");
  if (!role) {
    if (answerText(raw, "4")) return typed("CHURCH_PLANTER_MONTHLY");
    if (answerText(raw, "74")) return typed("TRAINER_QUARTERLY");
    if (answerText(raw, "89")) return typed("NATIONAL_COORDINATOR");
    if (answerText(raw, "109")) return typed("REGIONAL_DIRECTOR");
    if (answerText(raw, "140")) return typed("CONTINENTAL_DIRECTOR");
  }
  return { reportType: "OTHER", otherRoleDescription: answerText(raw, "70") || "Imported Jotform report" };
}

function trainerAddress(raw: unknown) {
  const parts = rawParts(raw, "8");
  return {
    streetAddress: parts.addr_line1 || null,
    cellDivision: parts.addr_line2 || null,
    cityDistrict: parts.city || null,
    regionName: parts.state || null,
    postalCode: parts.postal || null,
    countryName: parts.country || null,
  };
}

function beneficiaryData(raw: unknown) {
  const name = nameOf(raw, "2", "GBTF", "Beneficiary");
  const coordinator = nameOf(raw, "17", "GBTF", "Coordinator");
  return {
    firstName: name.firstName,
    lastName: name.lastName,
    email: answerText(raw, "3") || null,
    ministryName: answerText(raw, "4") || "GBTF",
    whatsapp: answerText(raw, "5") || "unknown",
    alternatePhone: answerText(raw, "6") || "unknown",
    city: answerText(raw, "7") || "Unknown",
    countryName: rawParts(raw, "10").country || answerText(raw, "10") || "Unknown",
    coordinatorFirstName: coordinator.firstName,
    coordinatorLastName: coordinator.lastName,
    coordinatorWhatsapp: answerText(raw, "19") || "unknown",
    coordinatorAlternatePhone: answerText(raw, "20") || "unknown",
    coordinatorEmail: answerText(raw, "18") || "gbtf@gbtfinafrica.com",
  };
}

function paymentAmount(raw: unknown) {
  return numeric(rawParts(raw, "6").price || answerText(raw, "6").split(" ")[0] || "");
}

async function rememberMapping(externalId: string, gbtfEntity: string, gbtfId: string) {
  await prisma.externalRecordMapping.upsert({
    where: { provider_externalId_gbtfEntity: { provider: "jotform", externalId, gbtfEntity } },
    update: { gbtfId },
    create: { provider: "jotform", externalId, gbtfEntity, gbtfId },
  });
}

type Submission = { id: string; formId: string; submittedAt: Date | null; modifiedAt?: Date | null; rawJson: Prisma.JsonValue };

async function mapSubmission(submission: Submission) {
  const raw = submission.rawJson;
  const { formId, id } = submission;
  const link = { jotformFormId: formId, jotformSubmissionId: id, rawJson: raw as Prisma.InputJsonValue };
  const where = { jotformSubmissionId: id };

  if (formId === REPORTS) {
    const language = jotformLanguage(raw);
    const type = reportTypeFrom(raw);
    const existing = await prisma.report.findUnique({ where, select: { id: true, userId: true } });
    if (existing) {
      // Edits made in Jotform refresh imported reports. Reports written in the app keep their own answers.
      if (!existing.userId) {
        await prisma.report.update({
          where: { id: existing.id },
          data: {
            ...type,
            ...(await importedPlace(raw, type.reportType)),
            rawJson: link.rawJson,
            jotformModifiedAt: submission.modifiedAt,
            translationStatus: language && language !== "en" ? "PENDING" : "ORIGINAL",
            translatedJson: Prisma.DbNull,
          },
        });
      }
      await rememberMapping(id, "Report", existing.id);
      return true;
    }
    const report = await prisma.report.create({
      data: {
        ...type,
        ...link,
        ...(await importedPlace(raw, type.reportType)),
        status: "SUBMITTED",
        syncStatus: "SYNCED_WITH_JOTFORM",
        submittedAt: submission.submittedAt ?? new Date(),
        jotformSubmittedAt: submission.submittedAt,
        importedAt: new Date(),
        translationStatus: language && language !== "en" ? "PENDING" : "ORIGINAL",
        ...(language ? { originalLanguage: language } : {}),
      },
    });
    await rememberMapping(id, "Report", report.id);
    // Older submissions from a bulk import arrive quietly.
    if (Date.now() - +report.submittedAt < 24 * 3600_000) void notifyReviewers(report).catch(() => undefined);
    return true;
  }
  if (formId === TRAINERS) {
    let trainer = await prisma.trainer.findUnique({ where, select: { id: true } });
    if (!trainer) {
      const email = answerText(raw, "6");
      const phone = answerText(raw, "7");
      if (!email || !phone) return false;
      trainer = await prisma.trainer.create({
        data: {
          ...nameOf(raw, "5", "GBTF", "Trainer"),
          ...trainerAddress(raw),
          ...link,
          email,
          phone,
          additionalResponsibility: answerText(raw, "11") || "Trainer",
          areaOfOperation: answerText(raw, "12") || "Imported from Jotform",
          notes: answerText(raw, "13") || null,
          createdAt: submission.submittedAt ?? new Date(),
        },
        select: { id: true },
      });
    }
    await rememberMapping(id, "Trainer", trainer.id);
    return true;
  }
  if (formId === BENEFICIARIES) {
    const beneficiary =
      (await prisma.phoneBeneficiary.findUnique({ where, select: { id: true } })) ??
      (await prisma.phoneBeneficiary.create({
        data: { ...beneficiaryData(raw), ...link, createdAt: submission.submittedAt ?? new Date() },
        select: { id: true },
      }));
    await rememberMapping(id, "PhoneBeneficiary", beneficiary.id);
    return true;
  }
  if (formId === FAITH) {
    let acceptance = await prisma.faithAcceptance.findUnique({ where, select: { id: true } });
    if (!acceptance) {
      const version = await prisma.statementOfFaithVersion.findFirst({ orderBy: { createdAt: "desc" } });
      const email = answerText(raw, "15") || pick(raw, "email");
      if (!version || !email) return false;
      acceptance = await prisma.faithAcceptance.create({
        data: { ...nameOf(raw, "14", "GBTF", "Member"), ...link, versionId: version.id, email, signedAt: submission.submittedAt ?? new Date() },
        select: { id: true },
      });
    }
    await rememberMapping(id, "FaithAcceptance", acceptance.id);
    return true;
  }
  if (formId === PAYMENTS) {
    const reference = answerText(raw, "2") || `JF-${id}`;
    const existing = await prisma.paymentInitiation.findFirst({
      where: { jotformFormId: formId, notes: { contains: id } },
      select: { id: true },
    });
    if (existing) {
      await rememberMapping(id, "PaymentInitiation", existing.id);
      return true;
    }
    // A reused reference stays visible as its own imported submission.
    if (await prisma.paymentInitiation.findFirst({ where: { uniquePaymentReference: reference }, select: { id: true } })) return false;
    const recipientEmail = answerText(raw, "4").toLowerCase();
    const amount = paymentAmount(raw);
    if (!recipientEmail || !amount) return false;
    const recipient = nameOf(raw, "3", "Funds", "Receiver");
    const manager = nameOf(raw, "10", "Finance", "Manager");
    const payment = await prisma.paymentInitiation.create({
      data: {
        uniquePaymentReference: reference,
        recipientFirstName: recipient.firstName,
        recipientLastName: recipient.lastName,
        recipientEmail,
        recipientCountry: answerText(raw, "5") || "Unknown",
        paymentAmountUsd: amount,
        amountLocalCurrency: numeric(answerText(raw, "16")) || null,
        currencySent: answerText(raw, "15") || "USD",
        paymentDate: jotformDate(raw, "7") ?? submission.submittedAt ?? new Date(),
        paymentMethod: answerText(raw, "8") || "Other",
        transactionReference: answerText(raw, "9") || null,
        managerFirstName: manager.firstName,
        managerLastName: manager.lastName,
        managerEmail: (answerText(raw, "11") || "gbtf@gbtfinafrica.com").toLowerCase(),
        initiatorVerified: true,
        notes: `Imported from Jotform submission ${id}`,
        termsAccepted: true,
        jotformFormId: formId,
      },
    });
    await rememberMapping(id, "PaymentInitiation", payment.id);
    return true;
  }
  return false;
}

let mapping: Promise<unknown> = Promise.resolve();

export function mapPendingJotformSubmissions() {
  const run = mapping.then(mapPendingNow);
  mapping = run.catch(() => undefined);
  return run;
}

async function mapPendingNow() {
  let mapped = 0;
  let pendingCount = 0;
  for (;;) {
    const pending = await prisma.jotformSubmission.findMany({ where: { mappingStatus: "PENDING" }, take: 500 });
    if (!pending.length) break;
    pendingCount += pending.length;
    for (const submission of pending) {
      try {
        const native = await mapSubmission(submission);
        await prisma.jotformSubmission.update({
          where: { id: submission.id },
          data: { mappingStatus: native ? "MAPPED" : "STORED", importedAt: new Date() },
        });
        mapped += 1;
      } catch (error) {
        console.error(`Could not map Jotform submission ${submission.id}`, error);
        await prisma.jotformSubmission.update({ where: { id: submission.id }, data: { mappingStatus: "FAILED" } });
      }
    }
  }
  return { mapped, pending: pendingCount };
}

// One-time correction of records created by the earlier import mapping. Original Jotform answers stay untouched.
export async function repairImportedJotformRecords() {
  if (await prisma.synchronizationJob.findFirst({ where: { kind: REPAIR_JOB } })) return;

  const dates = await prisma.$executeRaw`
    UPDATE "Report" SET "submittedAt" = "jotformSubmittedAt"
    WHERE "jotformSubmissionId" IS NOT NULL AND "jotformSubmittedAt" IS NOT NULL AND "submittedAt" <> "jotformSubmittedAt"`;
  const retyped = await prisma.$executeRaw`
    UPDATE "Report" SET "reportType" = 'CHURCH_PLANTER_MONTHLY', "otherRoleDescription" = NULL
    WHERE "jotformFormId" = ${REPORTS} AND "reportType" = 'OTHER' AND "otherRoleDescription" = 'Imported Jotform report'
      AND "rawJson"->'answers'->'70'->'answer' IS NULL AND "rawJson"->'answers'->'4'->'answer' IS NOT NULL`;
  await prisma.$executeRaw`
    UPDATE "Report" SET "originalLanguage" = lower("rawJson"->'answers'->'171'->>'answer')
    WHERE "jotformFormId" = ${REPORTS} AND "originalLanguage" = 'en'
      AND ("rawJson"->'answers'->'171'->>'answer') ~ '^[a-zA-Z]{2,3}$'`;

  const trainers = await prisma.trainer.findMany({ where: { jotformFormId: TRAINERS, jotformSubmissionId: { not: null }, countryName: null } });
  for (const trainer of trainers) {
    await prisma.trainer.update({ where: { id: trainer.id }, data: trainerAddress(trainer.rawJson) });
  }

  const beneficiaries = await prisma.phoneBeneficiary.findMany({ where: { jotformFormId: BENEFICIARIES, jotformSubmissionId: { not: null } } });
  const beneficiaryDates = new Map(
    (await prisma.jotformSubmission.findMany({ where: { formId: BENEFICIARIES }, select: { id: true, submittedAt: true } })).map((item) => [item.id, item.submittedAt]),
  );
  for (const item of beneficiaries) {
    if (+item.updatedAt !== +item.createdAt) continue;
    await prisma.phoneBeneficiary.update({
      where: { id: item.id },
      data: { ...beneficiaryData(item.rawJson), createdAt: beneficiaryDates.get(item.jotformSubmissionId!) ?? item.createdAt },
    });
  }

  const payments = await prisma.paymentInitiation.findMany({
    where: { jotformFormId: PAYMENTS, status: "PENDING_RECEIPT", paymentAmountUsd: 1, notes: { startsWith: "Imported from Jotform submission " } },
  });
  for (const payment of payments) {
    const submission = await prisma.jotformSubmission.findUnique({ where: { id: payment.notes!.split(" ").pop()! } });
    const amount = submission ? paymentAmount(submission.rawJson) : 0;
    if (!submission || !amount) continue;
    await prisma.paymentInitiation.update({
      where: { id: payment.id },
      data: {
        paymentAmountUsd: amount,
        amountLocalCurrency: numeric(answerText(submission.rawJson, "16")) || null,
        paymentDate: jotformDate(submission.rawJson, "7") ?? payment.paymentDate,
      },
    });
  }

  // Remove untouched copies made by the short-lived travel and calendar mapping; the originals remain in JotformSubmission.
  const window = { gte: new Date("2026-12-30T06:40:00Z"), lte: new Date("2026-12-30T06:50:00Z") };
  const travel = await prisma.travelFundRequest.findMany({
    where: { jotformSubmissionId: { not: null }, userId: null, status: "SUBMITTED", archivedAt: null, createdAt: window, approvals: { none: {} } },
    select: { id: true, jotformSubmissionId: true, createdAt: true, updatedAt: true },
  });
  const events = await prisma.event.findMany({
    where: { jotformSubmissionId: { not: null }, published: false, deletedAt: null, createdAt: window },
    select: { id: true, jotformSubmissionId: true, createdAt: true, updatedAt: true },
  });
  const staleTravel = travel.filter((item) => +item.updatedAt === +item.createdAt);
  const staleEvents = events.filter((item) => +item.updatedAt === +item.createdAt);
  const staleIds = [...staleTravel, ...staleEvents].map((item) => item.id);
  await prisma.$transaction([
    prisma.externalRecordMapping.deleteMany({ where: { provider: "jotform", gbtfId: { in: staleIds } } }),
    prisma.travelFundRequest.deleteMany({ where: { id: { in: staleTravel.map((item) => item.id) } } }),
    prisma.event.deleteMany({ where: { id: { in: staleEvents.map((item) => item.id) } } }),
  ]);

  const stored = await prisma.$executeRaw`
    UPDATE "JotformSubmission" s SET "mappingStatus" = 'STORED'
    WHERE s."mappingStatus" = 'MAPPED'
      AND NOT EXISTS (SELECT 1 FROM "ExternalRecordMapping" m WHERE m.provider = 'jotform' AND m."externalId" = s.id)`;

  await prisma.synchronizationJob.create({
    data: { kind: REPAIR_JOB, status: "COMPLETE", details: { dates, retyped, trainers: trainers.length, removedCopies: staleIds.length, stored } },
  });
}
