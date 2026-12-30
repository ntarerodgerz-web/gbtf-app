import nodemailer from "nodemailer";
import { config } from "../config.js";
import { normalizeLanguage } from "./languages.js";
import { inDemoWorld, isDemoEmail } from "./prisma.js";

export function emailConfigured() {
  return Boolean(config.smtpHost && config.smtpFrom);
}

export type MailSender = { name: string; email: string; replyTo: string };

export const defaultSenderAddress = () => /<([^>]+)>/.exec(config.smtpFrom)?.[1] ?? config.smtpFrom.trim();

let shared: ReturnType<typeof nodemailer.createTransport> | null = null;

// One shared connection pool keeps a batch of announcements from opening a connection per message.
function transporter() {
  return (shared ??= nodemailer.createTransport({
    pool: true,
    maxConnections: 2,
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpSecure,
    auth: config.smtpUser ? { user: config.smtpUser, pass: config.smtpPass } : undefined,
  }));
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const mailCopy: Record<string, { hello: string; named: string; open: string; reason: string; org: string }> = {
  en: {
    hello: "Hello,",
    named: "{name},",
    open: "Open the GBTF App to review this update.",
    reason: "This message was sent because you have a GBTF account.",
    org: "Global Baptist Training Foundation",
  },
  fr: {
    hello: "Bonjour,",
    named: "{name},",
    open: "Ouvrez l'application GBTF pour consulter cette mise à jour.",
    reason: "Ce message a été envoyé parce que vous avez un compte GBTF.",
    org: "Global Baptist Training Foundation",
  },
  sw: {
    hello: "Habari,",
    named: "{name},",
    open: "Fungua programu ya GBTF ili kuona taarifa hii.",
    reason: "Ujumbe huu umetumwa kwa sababu una akaunti ya GBTF.",
    org: "Global Baptist Training Foundation",
  },
  pt: {
    hello: "Olá,",
    named: "{name},",
    open: "Abra a aplicação GBTF para rever esta atualização.",
    reason: "Esta mensagem foi enviada porque tem uma conta GBTF.",
    org: "Global Baptist Training Foundation",
  },
  ar: {
    hello: "مرحبًا،",
    named: "{name}،",
    open: "افتح تطبيق GBTF لمراجعة هذا التحديث.",
    reason: "أُرسلت هذه الرسالة لأن لديك حساب GBTF.",
    org: "Global Baptist Training Foundation",
  },
};

export async function sendNotificationEmail(input: {
  to: string;
  name?: string | null;
  title: string;
  body: string;
  language: string;
  attachments?: { filename: string; content: Buffer; contentType: string }[];
  actionUrl?: string;
  actionLabel?: string;
  sender?: MailSender | null;
  subjectPrefix?: string;
  external?: boolean;
  imageUrl?: string;
}) {
  if (inDemoWorld() || isDemoEmail(input.to)) {
    return { status: "SKIPPED", detail: "Demo accounts do not send email." };
  }
  if (!emailConfigured()) {
    return { status: "SKIPPED", detail: "SMTP is not configured." };
  }
  const language = normalizeLanguage(input.language);
  const base = mailCopy[language] ?? mailCopy.en;
  const copy = input.external ? { ...base, open: "", reason: "" } : base;
  const prefix = input.subjectPrefix ?? "GBTF";
  const sender = input.sender;
  const greeting = input.name ? copy.named.replace("{name}", input.name) : copy.hello;
  const dir = language === "ar" ? "rtl" : "ltr";
  const align = language === "ar" ? "right" : "left";
  const html = `<!DOCTYPE html>
<html lang="${escapeHtml(language)}" dir="${dir}">
  <body style="margin:0;background:#F6F3FB;font-family:Arial,Helvetica,sans-serif;color:#1F1630;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F6F3FB;padding:24px 0;">
      <tr>
        <td align="center">
          <table role="presentation" width="560" cellspacing="0" cellpadding="0" style="background:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #E6DDF3;">
            <tr>
              <td style="background:#9111FF;color:#FFFFFF;padding:20px 24px;text-align:${align};">
                <div style="font-size:13px;letter-spacing:0.08em;text-transform:uppercase;">${escapeHtml(copy.org)}</div>
                <div style="font-size:22px;font-weight:700;margin-top:6px;">GBTF App</div>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;text-align:${align};">
                <p style="margin:0 0 12px;font-size:16px;">${escapeHtml(greeting)}</p>
                ${input.imageUrl ? `<img src="${escapeHtml(input.imageUrl)}" alt="" width="512" style="display:block;width:100%;max-width:512px;height:auto;border-radius:10px;margin:0 0 16px;" />` : ""}
                <h1 style="margin:0 0 12px;font-size:22px;color:#9111FF;">${escapeHtml(input.title)}</h1>
                <p style="margin:0 0 20px;font-size:16px;line-height:1.5;">${escapeHtml(input.body).replace(/\r?\n/g, "<br />")}</p>
                ${
                  input.actionUrl
                    ? `<p style="margin:0 0 20px;"><a href="${escapeHtml(input.actionUrl)}" style="display:inline-block;background:#9111FF;color:#FFFFFF;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700;">${escapeHtml(input.actionLabel || "Review")}</a></p>`
                    : ""
                }
                <p style="margin:0 0 8px;font-size:14px;color:#6B6280;">${escapeHtml(copy.open)}</p>
                <p style="margin:0;font-size:14px;color:#6B6280;">${escapeHtml(copy.reason)}</p>
              </td>
            </tr>
            <tr>
              <td style="background:#FDC200;padding:14px 24px;font-size:13px;color:#1F1630;text-align:${align};">
                ${escapeHtml(copy.org)} · https://gbtfinafrica.com
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  try {
    await transporter().sendMail({
      from: sender ? { name: sender.name, address: sender.email || defaultSenderAddress() } : config.smtpFrom,
      replyTo: sender?.replyTo || undefined,
      to: input.to,
      subject: prefix ? `${prefix}: ${input.title}` : input.title,
      text: `${greeting}\n\n${input.title}\n\n${input.body}\n\n${input.actionUrl ? `${input.actionLabel || "Review"}: ${input.actionUrl}\n\n` : ""}${copy.open}\n${copy.reason}\n${copy.org}\nhttps://gbtfinafrica.com`,
      html,
      attachments: input.attachments,
    });
    return { status: "SENT", detail: null };
  } catch (error) {
    return { status: "FAILED", detail: error instanceof Error ? error.message : "Email delivery failed." };
  }
}
