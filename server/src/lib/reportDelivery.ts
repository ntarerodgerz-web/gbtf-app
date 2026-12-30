import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { writeAudit } from "./audit.js";
import { AppError } from "./errors.js";
import { emailConfigured, sendNotificationEmail } from "./mail.js";
import { inDemoWorld, prisma } from "./prisma.js";
import type { Compiled } from "./reportCompile.js";
import { compiledCsv, compiledPdf, exportLanguage, reportSpan } from "./reportExport.js";
import { compiledFilename } from "./reportNames.js";
import { fillTemplate, type ReportSettings } from "./reportSettings.js";
import type { AccessClaims } from "./tokens.js";
import { translateShared, withTranslationBudget } from "./translate.js";

const ACTION = "reports.compiled.email";
const HOURLY_LIMIT = 20;

export type ExportFormat = "pdf" | "csv";

export async function compiledFile(data: Compiled, format: ExportFormat, settings: ReportSettings, lang?: string) {
  if (!data.options.formats.includes(format)) throw new AppError(403, "FORBIDDEN", "This file format is turned off.");
  if (!data.rows.length) throw new AppError(404, "NOT_FOUND", "No reports found for this period.");
  const language = settings.sources.translateExports ? lang : "en";
  const content = format === "pdf" ? await compiledPdf(data, language) : Buffer.from(await compiledCsv(data, language), "utf8");
  return { filename: `${compiledFilename(data, settings.naming)}.${format}`, content, contentType: format === "pdf" ? "application/pdf" : "text/csv; charset=utf-8" };
}

export function emailOptions(settings: ReportSettings) {
  const { senders } = settings;
  if (!senders.allowEmail || (!emailConfigured() && !inDemoWorld())) return null;
  return { senders: senders.list.map(({ id, name }) => ({ id, name })), recipients: senders.recipients };
}

const leaderCodes = ["reports.review", "reports.view_scope", "admin.data", "platform.manage"];
const leaders: Prisma.UserWhereInput = {
  OR: [
    { roles: { some: { role: { OR: [{ code: "super_administrator" }, { permissions: { some: { permission: { code: { in: leaderCodes } } } } }] } } } },
    { permissions: { some: { permission: { code: { in: leaderCodes } } } } },
  ],
};

export const deliveryBody = z.object({
  to: z.array(z.string().trim().toLowerCase().max(200)).min(1).max(5),
  sender: z.string().max(40).optional(),
  format: z.enum(["pdf", "csv"]),
});

export async function emailCompiled(auth: AccessClaims, data: Compiled, body: z.infer<typeof deliveryBody>, settings: ReportSettings, lang?: string) {
  const { senders } = settings;
  if (!emailOptions(settings)) throw new AppError(403, "FORBIDDEN", "Sending reports by email is turned off.");
  const recipients = [...new Set(body.to)];
  if (recipients.some((address) => !z.email().safeParse(address).success)) throw new AppError(400, "VALIDATION_ERROR", "Enter a valid email address.");

  const accounts = await prisma.user.findMany({
    where: { email: { in: recipients, mode: "insensitive" }, deletedAt: null, status: "ACTIVE", ...(senders.recipients === "leaders" ? leaders : {}) },
    select: { email: true, preferredLanguage: true, profile: { select: { firstName: true, lastName: true } } },
  });
  const known = new Map(accounts.map((account) => [account.email.toLowerCase(), account]));
  if (senders.recipients !== "anyone" && recipients.some((address) => !known.has(address))) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      senders.recipients === "leaders" ? "Reports can only be emailed to GBTF leaders and administrators." : "Reports can only be emailed to people with a GBTF account.",
    );
  }
  if (inDemoWorld()) return { sent: recipients.length, failed: [] as string[], demo: true };

  const recent = await prisma.auditLog.findMany({ where: { userId: auth.sub, action: ACTION, createdAt: { gt: new Date(Date.now() - 3600_000) } }, select: { details: true } });
  const used = recent.reduce((sum, item) => sum + ((item.details as { to?: string[] } | null)?.to?.length ?? 1), 0);
  if (used + recipients.length > HOURLY_LIMIT) throw new AppError(429, "RATE_LIMITED", "You have emailed many reports in the last hour. Try again later.");

  const sender = senders.list.find((item) => item.id === body.sender) ?? senders.list[0] ?? null;
  const profile = await prisma.userProfile.findUnique({ where: { userId: auth.sub }, select: { firstName: true, lastName: true } });
  const file = await compiledFile(data, body.format, settings, lang);
  // Recorded before sending so parallel requests count toward the limit.
  await writeAudit({ userId: auth.sub, action: ACTION, entity: "Report", details: { to: recipients, file: file.filename, sender: sender?.name ?? "" } });

  const failed: string[] = [];
  for (const to of recipients) {
    const account = known.get(to);
    const language = await exportLanguage(account?.preferredLanguage ?? lang, false);
    const say = async (text: string) => (language === "en" || !text ? text : (await translateShared("UiString", text, "en", language)).text);
    const [subject, message, title, source, ...areas] = (
      await withTranslationBudget(() => Promise.all([senders.emailSubject, senders.emailBody, data.title, data.sourceLabel, ...data.area].map(say)), 4000)
    ).value;
    const vars = { title, source, area: areas.join(", "), period: reportSpan(data, language), sender: profile ? `${profile.firstName} ${profile.lastName}`.trim() : auth.email };
    const result = await sendNotificationEmail({
      to,
      name: account?.profile ? `${account.profile.firstName} ${account.profile.lastName}`.trim() : null,
      title: fillTemplate(subject, vars),
      body: fillTemplate(message, vars),
      language,
      attachments: [file],
      sender,
      subjectPrefix: senders.subjectPrefix,
      external: !account,
    });
    if (result.status !== "SENT") {
      failed.push(to);
      console.error("Compiled report email failed:", result.detail);
    }
  }
  if (failed.length === recipients.length) throw new AppError(502, "EMAIL_FAILED", "The email could not be sent. Try again later.");
  return { sent: recipients.length - failed.length, failed, demo: false };
}
