import { config } from "../config.js";

export function isExpoPushToken(token: string | null | undefined) {
  return Boolean(token && /^(ExponentPushToken|ExpoPushToken)\[.+\]$/.test(token));
}

export async function sendExpoPush(input: { token: string; title: string; body: string; data?: Record<string, string> }) {
  if (!isExpoPushToken(input.token)) {
    return { status: "SKIPPED", detail: "The device does not have a valid Expo push token." };
  }
  try {
    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-Encoding": "gzip, deflate",
        "Content-Type": "application/json",
        ...(config.expoAccessToken ? { Authorization: `Bearer ${config.expoAccessToken}` } : {}),
      },
      body: JSON.stringify({
        to: input.token,
        title: input.title,
        body: input.body,
        sound: "default",
        priority: "high",
        channelId: "gbtf-updates",
        data: input.data ?? {},
      }),
    });
    const payload = (await response.json().catch(() => ({}))) as {
      data?: { status?: string; message?: string; details?: { error?: string } };
      errors?: { message?: string }[];
    };
    if (!response.ok || payload.data?.status === "error" || payload.errors?.length) {
      return {
        status: "FAILED",
        detail: payload.data?.message || payload.data?.details?.error || payload.errors?.[0]?.message || "Push delivery failed.",
      };
    }
    return { status: "SENT", detail: null };
  } catch (error) {
    return { status: "FAILED", detail: error instanceof Error ? error.message : "Push delivery failed." };
  }
}
