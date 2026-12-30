import { Prisma, ReportType } from "@prisma/client";
import { prisma } from "./prisma.js";

type AnswerMap = Record<string, string>;

function answersFrom(raw: unknown): AnswerMap {
  const source = raw && typeof raw === "object" ? (raw as { answers?: Record<string, { text?: string; name?: string; answer?: unknown; prettyFormat?: string }> }) : {};
  const answers = source.answers ?? {};
  const mapped: AnswerMap = {};
  for (const item of Object.values(answers)) {
    const label = String(item.text || item.name || "").trim().toLowerCase();
    const value =
      typeof item.prettyFormat === "string"
        ? item.prettyFormat
        : typeof item.answer === "string"
          ? item.answer
          : item.answer && typeof item.answer === "object"
            ? Object.values(item.answer as Record<string, unknown>)
                .filter((part) => typeof part === "string" && part.trim())
                .join(" ")
            : "";
    if (label && value) mapped[label] = String(value).trim();
  }
  return mapped;
}

function pick(answers: AnswerMap, ...labels: string[]) {
  for (const label of labels) {
    const found = Object.entries(answers).find(([key]) => key.includes(label.toLowerCase()));
    if (found?.[1]) return found[1];
  }
  return "";
}

function splitName(value: string) {
  const parts = value.trim().split(/\s+/);
  return { firstName: parts[0] || "GBTF", lastName: parts.slice(1).join(" ") || "Member" };
}

async function rememberMapping(externalId: string, gbtfEntity: string, gbtfId: string) {
  await prisma.externalRecordMapping.upsert({
    where: { provider_externalId_gbtfEntity: { provider: "jotform", externalId, gbtfEntity } },
    update: { gbtfId },
    create: { provider: "jotform", externalId, gbtfEntity, gbtfId },
  });
}

export async function mapPendingJotformSubmissions() {
  let mapped = 0;
  let pendingCount = 0;
  for (;;) {
    const pending = await prisma.jotformSubmission.findMany({ where: { mappingStatus: "PENDING" }, take: 500 });
    if (!pending.length) break;
    pendingCount += pending.length;
    for (const submission of pending) {
      const answers = answersFrom(submission.rawJson);
      const formId = submission.formId;
      try {
      if (formId === "250868164977070") {
        const existing = await prisma.report.findUnique({ where: { jotformSubmissionId: submission.id } });
        if (!existing) {
          const role = pick(answers, "role", "position").toLowerCase();
          const reportType: ReportType = role.includes("trainer")
            ? "TRAINER_QUARTERLY"
            : role.includes("national")
              ? "NATIONAL_COORDINATOR"
              : role.includes("regional")
                ? "REGIONAL_DIRECTOR"
                : role.includes("continent")
                  ? "CONTINENTAL_DIRECTOR"
                  : role.includes("church")
                    ? "CHURCH_PLANTER_MONTHLY"
                    : "OTHER";
          const report = await prisma.report.create({
            data: {
              reportType,
              status: "SUBMITTED",
              syncStatus: "SYNCED_WITH_JOTFORM",
              otherRoleDescription: reportType === "OTHER" ? pick(answers, "role", "other") || "Imported Jotform report" : null,
              jotformFormId: formId,
              jotformSubmissionId: submission.id,
              jotformSubmittedAt: submission.submittedAt,
              importedAt: new Date(),
              rawJson: submission.rawJson as Prisma.InputJsonValue,
            },
          });
          await rememberMapping(submission.id, "Report", report.id);
        }
      } else if (formId === "242433212574046") {
        const existing = await prisma.trainer.findUnique({ where: { jotformSubmissionId: submission.id } });
        if (!existing) {
          const name = splitName(pick(answers, "full name", "name") || "GBTF Trainer");
          const email = pick(answers, "email");
          const phone = pick(answers, "phone", "telephone");
          if (!email || !phone) throw new Error("Trainer import needs email and phone.");
          const trainer = await prisma.trainer.create({
            data: {
              firstName: name.firstName,
              lastName: name.lastName,
              email,
              phone,
              additionalResponsibility: pick(answers, "responsibility") || "Trainer",
              areaOfOperation: pick(answers, "area of operation", "training center") || "Imported from Jotform",
              notes: pick(answers, "notes") || null,
              jotformFormId: formId,
              jotformSubmissionId: submission.id,
              rawJson: submission.rawJson as Prisma.InputJsonValue,
            },
          });
          await rememberMapping(submission.id, "Trainer", trainer.id);
        }
      } else if (formId === "260922536232049") {
        const existing = await prisma.phoneBeneficiary.findUnique({ where: { jotformSubmissionId: submission.id } });
        if (!existing) {
          const name = splitName(pick(answers, "first name") ? `${pick(answers, "first name")} ${pick(answers, "last name")}` : pick(answers, "name") || "GBTF Beneficiary");
          const coordinator = splitName(pick(answers, "coordinator") || "GBTF Coordinator");
          const beneficiary = await prisma.phoneBeneficiary.create({
            data: {
              firstName: pick(answers, "first name") || name.firstName,
              lastName: pick(answers, "last name") || name.lastName,
              email: pick(answers, "email") || null,
              ministryName: pick(answers, "ministry", "church") || "GBTF",
              whatsapp: pick(answers, "whatsapp") || pick(answers, "phone") || "unknown",
              alternatePhone: pick(answers, "alternate") || pick(answers, "phone") || "unknown",
              city: pick(answers, "city") || "Unknown",
              countryName: pick(answers, "country") || "Unknown",
              coordinatorFirstName: coordinator.firstName,
              coordinatorLastName: coordinator.lastName,
              coordinatorWhatsapp: pick(answers, "coordinator whatsapp") || "unknown",
              coordinatorAlternatePhone: pick(answers, "coordinator alternate") || "unknown",
              coordinatorEmail: pick(answers, "coordinator email") || "gbtf@gbtfinafrica.com",
              jotformFormId: formId,
              jotformSubmissionId: submission.id,
              rawJson: submission.rawJson as Prisma.InputJsonValue,
            },
          });
          await rememberMapping(submission.id, "PhoneBeneficiary", beneficiary.id);
        }
      } else if (formId === "250985670155565") {
        const existing = await prisma.faithAcceptance.findUnique({ where: { jotformSubmissionId: submission.id } });
        if (!existing) {
          const version = await prisma.statementOfFaithVersion.findFirst({ orderBy: { createdAt: "desc" } });
          const email = pick(answers, "email");
          if (version && email) {
            const name = splitName(pick(answers, "name") || "GBTF Member");
            const acceptance = await prisma.faithAcceptance.create({
              data: {
                versionId: version.id,
                firstName: name.firstName,
                lastName: name.lastName,
                email,
                signedAt: submission.submittedAt ?? new Date(),
                jotformFormId: formId,
                jotformSubmissionId: submission.id,
                rawJson: submission.rawJson as Prisma.InputJsonValue,
              },
            });
            await rememberMapping(submission.id, "FaithAcceptance", acceptance.id);
          }
        }
      } else if (formId === "263626110122039") {
        const reference = pick(answers, "unique payment reference", "payment reference") || `JF-${submission.id}`;
        const existing = await prisma.paymentInitiation.findFirst({
          where: { OR: [{ uniquePaymentReference: reference }, { jotformFormId: formId, notes: { contains: submission.id } }] },
        });
        const recipientEmail = pick(answers, "recipient email");
        if (!existing && recipientEmail) {
          const recipient = splitName(
            pick(answers, "recipient full name") || `${pick(answers, "recipient first")} ${pick(answers, "recipient last")}`.trim() || "Funds Receiver",
          );
          const manager = splitName(
            pick(answers, "financial manager full name") || `${pick(answers, "financial manager first")} ${pick(answers, "manager last")}`.trim() || "Finance Manager",
          );
          const amount = Number(pick(answers, "payment amount").replace(/[^\d.]/g, "")) || 1;
          const payment = await prisma.paymentInitiation.create({
            data: {
              uniquePaymentReference: reference,
              recipientFirstName: recipient.firstName,
              recipientLastName: recipient.lastName,
              recipientEmail: pick(answers, "recipient email").toLowerCase(),
              recipientCountry: pick(answers, "recipient country", "country") || "Unknown",
              paymentAmountUsd: amount,
              currencySent: pick(answers, "currency sent", "currency") || "USD",
              paymentDate: submission.submittedAt ?? new Date(),
              paymentMethod: pick(answers, "payment method") || "Other",
              transactionReference: pick(answers, "transaction reference") || null,
              managerFirstName: manager.firstName,
              managerLastName: manager.lastName,
              managerEmail: (pick(answers, "financial manager email", "manager email") || "gbtf@gbtfinafrica.com").toLowerCase(),
              initiatorVerified: true,
              notes: `Imported from Jotform submission ${submission.id}`,
              termsAccepted: true,
              jotformFormId: formId,
            },
          });
          await rememberMapping(submission.id, "PaymentInitiation", payment.id);
        }
      }

      await prisma.jotformSubmission.update({
        where: { id: submission.id },
        data: { mappingStatus: "MAPPED", importedAt: new Date() },
      });
      mapped += 1;
    } catch {
      await prisma.jotformSubmission.update({
        where: { id: submission.id },
        data: { mappingStatus: "FAILED" },
      });
    }
  }
  }
  return { mapped, pending: pendingCount };
}
