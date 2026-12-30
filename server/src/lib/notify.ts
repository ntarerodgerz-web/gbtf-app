import { isDemoId, prisma } from "./prisma.js";
import { emailConfigured, sendNotificationEmail } from "./mail.js";
import { sendExpoPush } from "./push.js";
import { hasNotificationCopy, notificationCopy } from "./notifyCopy.js";
import { translateShared } from "./translate.js";
import { normalizeLanguage } from "./languages.js";
import { reportSettings } from "./reportSettings.js";

type NotifyInput = {
  userId: string;
  category: string;
  copyKey: string;
  vars?: Record<string, string>;
  entityType?: string;
  entityId?: string;
  actionUrl?: string;
  actionLabel?: string;
  imageUrl?: string;
  // Wording written by a person, used in place of a fixed message.
  content?: { title: string; body: string; localized: { title: string; body: string }; full?: string };
};

async function preferenceEnabled(userId: string, category: string) {
  const pref = await prisma.notificationPreference.findUnique({
    where: { userId_category: { userId, category } },
  });
  return pref?.enabled !== false;
}

async function logDelivery(notificationId: string, userId: string, channel: string, status: string, detail?: string | null) {
  await prisma.notificationDelivery.create({
    data: { notificationId, userId, channel, status, detail: detail ?? null },
  });
}

export async function notifyUser(input: NotifyInput) {
  const user = await prisma.user.findFirst({
    where: { id: input.userId, deletedAt: null, status: "ACTIVE" },
    include: { profile: true, devices: true },
  });
  if (!user) return null;

  const language = normalizeLanguage(user.preferredLanguage || "en");
  const original = input.content ?? notificationCopy("en", input.copyKey, input.vars);
  let localized = input.content?.localized ?? notificationCopy(language, input.copyKey, input.vars);
  if (!input.content && language !== "en" && !hasNotificationCopy(language, input.copyKey)) {
    const [title, body] = await Promise.all([
      translateShared("Notification", original.title, "en", language, true),
      translateShared("Notification", original.body, "en", language, true),
    ]);
    localized = { title: title.text, body: body.text };
  }
  const demo = isDemoId(user.id);
  const notification = await prisma.notification.create({
    data: {
      userId: user.id,
      category: input.category,
      title: original.title,
      body: original.body,
      language,
      displayTitle: localized.title,
      displayBody: localized.body,
      entityType: input.entityType,
      entityId: input.entityId,
      emailStatus: "PENDING",
      pushStatus: "PENDING",
    },
  });
  await logDelivery(notification.id, user.id, "IN_APP", "SENT");

  const emailAllowed = !demo && (await preferenceEnabled(user.id, "email")) && (await preferenceEnabled(user.id, input.category));
  let emailStatus = "SKIPPED";
  if (!emailAllowed) {
    emailStatus = "SKIPPED";
    await logDelivery(notification.id, user.id, "EMAIL", "SKIPPED", "Email notifications are turned off.");
  } else if (!emailConfigured()) {
    emailStatus = "SKIPPED";
    await logDelivery(notification.id, user.id, "EMAIL", "SKIPPED", "SMTP is not configured.");
  } else {
    const name = user.profile ? `${user.profile.firstName} ${user.profile.lastName}`.trim() : null;
    const senders = input.category === "reports" ? (await reportSettings().catch(() => null))?.senders : undefined;
    const result = await sendNotificationEmail({
      sender: senders?.list.find((item) => item.id === senders.notificationSender),
      subjectPrefix: senders?.subjectPrefix,
      to: user.email,
      name,
      title: localized.title,
      body: input.content?.full ?? localized.body,
      language,
      actionUrl: input.actionUrl,
      actionLabel: input.actionLabel,
      imageUrl: input.imageUrl,
    });
    emailStatus = result.status;
    await logDelivery(notification.id, user.id, "EMAIL", result.status, result.detail);
  }

  const pushAllowed = !demo && (await preferenceEnabled(user.id, "push")) && (await preferenceEnabled(user.id, input.category));
  const tokens = [...new Set(user.devices.map((device) => device.pushToken).filter((token): token is string => Boolean(token)))];
  let pushStatus = "SKIPPED";
  if (!pushAllowed) {
    await logDelivery(notification.id, user.id, "PUSH", "SKIPPED", "Push notifications are turned off.");
  } else if (!tokens.length) {
    await logDelivery(notification.id, user.id, "PUSH", "SKIPPED", "No registered push device.");
  } else {
    const results = await Promise.all(
      tokens.map((token) =>
        sendExpoPush({
          token,
          title: localized.title,
          body: localized.body,
          data: {
            notificationId: notification.id,
            category: input.category,
            entityType: input.entityType ?? "",
            entityId: input.entityId ?? "",
          },
        }),
      ),
    );
    pushStatus = results.some((item) => item.status === "SENT") ? "SENT" : results.some((item) => item.status === "FAILED") ? "FAILED" : "SKIPPED";
    await Promise.all(results.map((item) => logDelivery(notification.id, user.id, "PUSH", item.status, item.detail)));
  }

  return prisma.notification.update({
    where: { id: notification.id },
    data: { emailStatus, pushStatus },
  });
}

export async function notifyUsers(userIds: string[], input: Omit<NotifyInput, "userId">) {
  const unique = [...new Set(userIds)];
  for (const userId of unique) {
    await notifyUser({ ...input, userId }).catch(() => undefined);
  }
}
