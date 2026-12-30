import type { Prisma } from "@prisma/client";
import { inWorld, prisma } from "./prisma.js";

export const defaultLanguages = [
  { code: "en", name: "English", nativeName: "English", rtl: false, isDefault: true, sortOrder: 0 },
  { code: "fr", name: "French", nativeName: "Français", rtl: false, isDefault: false, sortOrder: 1 },
  { code: "sw", name: "Swahili", nativeName: "Kiswahili", rtl: false, isDefault: false, sortOrder: 2 },
  { code: "pt", name: "Portuguese", nativeName: "Português", rtl: false, isDefault: false, sortOrder: 3 },
  { code: "ar", name: "Arabic", nativeName: "العربية", rtl: true, isDefault: false, sortOrder: 4 },
  { code: "es", name: "Spanish", nativeName: "Español", rtl: false, isDefault: false, sortOrder: 5 },
  { code: "rw", name: "Kinyarwanda", nativeName: "Ikinyarwanda", rtl: false, isDefault: false, sortOrder: 6 },
  { code: "lg", name: "Luganda", nativeName: "Luganda", rtl: false, isDefault: false, sortOrder: 7 },
  { code: "am", name: "Amharic", nativeName: "አማርኛ", rtl: false, isDefault: false, sortOrder: 8 },
  { code: "ha", name: "Hausa", nativeName: "Hausa", rtl: false, isDefault: false, sortOrder: 9 },
  { code: "yo", name: "Yoruba", nativeName: "Yorùbá", rtl: false, isDefault: false, sortOrder: 10 },
  { code: "zu", name: "Zulu", nativeName: "isiZulu", rtl: false, isDefault: false, sortOrder: 11 },
];

export const defaultHomeSections = [
  { code: "announcements", title: "Announcements", visible: true, sortOrder: 0 },
  { code: "daily", title: "Daily posts", visible: true, sortOrder: 1 },
  { code: "news", title: "Latest news and updates", visible: true, sortOrder: 2 },
  { code: "gallery", title: "Photographs", visible: true, sortOrder: 3 },
  { code: "messages", title: "Public messages", visible: true, sortOrder: 4 },
  { code: "videos", title: "Videos", visible: true, sortOrder: 5 },
  { code: "documents", title: "Documents", visible: true, sortOrder: 6 },
  { code: "resources", title: "Public resources", visible: true, sortOrder: 7 },
  { code: "website", title: "Official website", visible: true, sortOrder: 8 },
  { code: "social", title: "Social media", visible: true, sortOrder: 9 },
  { code: "conversations", title: "Conversations", visible: true, sortOrder: 10 },
  { code: "articles", title: "Articles and education", visible: true, sortOrder: 11 },
  { code: "livestreams", title: "Livestreams", visible: true, sortOrder: 12 },
  { code: "member", title: "Member services", visible: true, sortOrder: 13 },
];

let languagesReady: Promise<void> | null = null;

export async function ensureLanguages() {
  if (!languagesReady) {
    languagesReady = inWorld(false, ensureLanguagesUncached).catch((error) => {
      languagesReady = null;
      throw error;
    });
  }
  return languagesReady;
}

async function ensureLanguagesUncached() {
  for (const language of defaultLanguages) {
    await prisma.appLanguage.upsert({
      where: { code: language.code },
      update: {},
      create: { ...language, enabled: ["en", "fr", "sw", "pt", "ar"].includes(language.code) },
    });
  }
  const home = await prisma.systemSetting.findUnique({ where: { key: "app.home" } });
  if (!home) {
    await prisma.systemSetting.create({
      data: {
        key: "app.home",
        value: {
          sections: defaultHomeSections,
          website: "https://gbtfinafrica.com",
          social: [{ title: "GBTF IN AFRICA on YouTube", url: "https://www.youtube.com/@GBTFINAFRICA" }],
        },
      },
    });
  } else {
    const value = (home.value ?? {}) as { sections?: unknown; website?: string; social?: { title: string; url: string }[] };
    if (!Array.isArray(value.social) || value.social.length === 0) {
      await prisma.systemSetting.update({
        where: { key: "app.home" },
        data: {
          value: {
            ...(value as Prisma.JsonObject),
            sections: (value.sections ?? defaultHomeSections) as Prisma.InputJsonValue,
            website: value.website || "https://gbtfinafrica.com",
            social: [{ title: "GBTF IN AFRICA on YouTube", url: "https://www.youtube.com/@GBTFINAFRICA" }],
          },
        },
      });
    }
  }
  const translation = await prisma.systemSetting.findUnique({ where: { key: "app.translation" } });
  if (!translation) {
    await prisma.systemSetting.create({
      data: {
        key: "app.translation",
        value: { fallback: "en", autoTranslate: true, reviewBeforePublish: false, adminLanguage: "en" },
      },
    });
  }
}

export async function enabledLanguages() {
  await ensureLanguages();
  return prisma.appLanguage.findMany({ where: { enabled: true }, orderBy: { sortOrder: "asc" } });
}

export function normalizeLanguage(code?: string | null) {
  const value = String(code ?? "en").trim().toLowerCase().split(/[-_,;]/)[0];
  return /^[a-z]{2,3}$/.test(value) ? value : "en";
}
