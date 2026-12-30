import { useEffect, useRef } from "react";
import { NativeModules, Platform } from "react-native";
import { create } from "zustand";
import { api, onTranslationsReady } from "../lib/api";
import { readCache, writeCache } from "../lib/cache";
import { getStoredValue, setStoredValue } from "../lib/storage";
import { addTranslations, hasBuiltIn, knownEnglishTexts, label, onMissingTranslation, remoteTranslations, t } from "../i18n/strings";
import { useAuthStore } from "./auth";

const LANG_KEY = "gbtf.language";

function deviceLanguage() {
  let locale: string | undefined =
    Platform.OS === "ios"
      ? NativeModules.SettingsManager?.settings?.AppleLocale || NativeModules.SettingsManager?.settings?.AppleLanguages?.[0]
      : NativeModules.I18nManager?.localeIdentifier;
  if (!locale) {
    try {
      locale = Intl.DateTimeFormat().resolvedOptions().locale;
    } catch {
      locale = undefined;
    }
  }
  return String(locale || "en")
    .slice(0, 2)
    .toLowerCase();
}

type LanguageOption = { code: string; name: string; nativeName: string; rtl: boolean; enabled: boolean };

const builtInLanguages: LanguageOption[] = [
  { code: "en", name: "English", nativeName: "English", rtl: false, enabled: true },
  { code: "fr", name: "French", nativeName: "Français", rtl: false, enabled: true },
  { code: "sw", name: "Swahili", nativeName: "Kiswahili", rtl: false, enabled: true },
  { code: "pt", name: "Portuguese", nativeName: "Português", rtl: false, enabled: true },
  { code: "ar", name: "Arabic", nativeName: "العربية", rtl: true, enabled: true },
];

type LocaleState = {
  language: string;
  manual: boolean;
  rtl: boolean;
  languages: LanguageOption[];
  ready: boolean;
  translating: boolean;
  t: (key: string) => string;
  label: (original: string | null | undefined, translated: string | null | undefined) => string;
  hydrate: () => Promise<void>;
  refreshLanguages: () => Promise<void>;
  setLanguage: (code: string) => Promise<void>;
};

// A new function each time makes every screen that uses it render again.
function translators(language: string) {
  return {
    t: (key: string) => t(language, key),
    label: (original: string | null | undefined, translated: string | null | undefined) => label(language, original, translated),
  };
}

// ---------- interface text translated by the server ----------

const queues = new Map<string, Set<string>>();
const attempts = new Map<string, number>();
const loaded = new Map<string, Promise<void>>();
const running = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function repaint(language: string) {
  if (useLocaleStore.getState().language === language) useLocaleStore.setState(translators(language));
}

function accept(language: string, strings?: Record<string, string>, reviewed?: Record<string, string>) {
  if (!Object.keys(strings ?? {}).length && !Object.keys(reviewed ?? {}).length) return;
  addTranslations(language, strings, reviewed);
  repaint(language);
  writeCache(`ui-${language}`, remoteTranslations(language));
}

function schedule(delay = 60) {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    for (const language of queues.keys()) void flush(language);
  }, delay);
}

async function flush(language: string) {
  const queue = queues.get(language);
  if (!queue?.size || running.has(language)) return;
  running.add(language);
  if (useLocaleStore.getState().language === language) useLocaleStore.setState({ translating: true });
  try {
    await loaded.get(language);
    while (queue.size && useLocaleStore.getState().language === language) {
      const known = remoteTranslations(language).strings;
      for (const text of queue) if (known[text]) queue.delete(text);
      const batch = [...queue].slice(0, 120);
      if (!batch.length) break;
      batch.forEach((text) => queue.delete(text));
      let result: { strings: Record<string, string>; translationPending?: boolean } = { strings: {} };
      try {
        result = await api.translateUiStrings(language, batch);
      } catch {
        // Tried again below.
      }
      accept(language, result.strings);
      const missing = batch.filter((text) => !result.strings[text]);
      const retry = missing.filter((text) => {
        const key = `${language}|${text}`;
        const count = (attempts.get(key) ?? 0) + 1;
        attempts.set(key, count);
        return count < 4;
      });
      if (retry.length) {
        retry.forEach((text) => queue.add(text));
        await new Promise((resolve) => setTimeout(resolve, result.translationPending ? 1500 : 6000));
      }
    }
  } finally {
    running.delete(language);
    if (useLocaleStore.getState().language === language || !running.size) useLocaleStore.setState({ translating: false });
  }
}

onMissingTranslation((language, text) => {
  const key = `${language}|${text}`;
  if (attempts.has(key)) return;
  attempts.set(key, 0);
  let queue = queues.get(language);
  if (!queue) queues.set(language, (queue = new Set()));
  queue.add(text);
  schedule();
});

function loadLocal(language: string) {
  if (language === "en") return Promise.resolve();
  let job = loaded.get(language);
  if (!job) {
    job = readCache<{ strings: Record<string, string>; reviewed: Record<string, string> }>(`ui-${language}`).then((saved) => {
      if (saved) addTranslations(language, saved.strings, saved.reviewed);
    });
    loaded.set(language, job);
  }
  return job;
}

async function prepare(language: string) {
  if (language === "en") return;
  await loadLocal(language);
  try {
    const result = await api.uiStrings(language);
    accept(language, result.strings, result.reviewed);
  } catch {
    // Saved translations still work offline.
  }
  // Languages without built-in wording are prepared in full, so later screens open already translated.
  if (!hasBuiltIn(language)) for (const text of knownEnglishTexts()) t(language, text);
}

export const useLocaleStore = create<LocaleState>((set, get) => {
  const apply = (language: string, languages: LanguageOption[], extra: Partial<LocaleState> = {}) => {
    const rtl = Boolean(languages.find((item) => item.code === language)?.rtl);
    const changed = language !== get().language || !get().ready;
    set({ language, rtl, languages, ...(changed ? translators(language) : {}), ...extra });
    if (changed) void prepare(language);
  };

  return {
    language: "en",
    manual: false,
    rtl: false,
    languages: builtInLanguages.slice(0, 1),
    ready: false,
    translating: false,
    ...translators("en"),
    async hydrate() {
      const stored = await getStoredValue(LANG_KEY).catch(() => null);
      let languages = (await readCache<LanguageOption[]>("languages")) ?? builtInLanguages;
      try {
        languages = (await api.languages()).languages;
        writeCache("languages", languages);
      } catch {
        // Keep the saved language list if the API is unavailable.
      }
      const enabled = new Set(languages.filter((item) => item.enabled !== false).map((item) => item.code));
      const detected = deviceLanguage();
      const language = stored && enabled.has(stored) ? stored : enabled.has(detected) ? detected : "en";
      await loadLocal(language);
      apply(language, languages, { manual: Boolean(stored), ready: true });
    },
    async refreshLanguages() {
      try {
        const languages = (await api.languages()).languages;
        writeCache("languages", languages);
        const current = get().language;
        const enabled = languages.filter((item) => item.enabled !== false);
        const language = enabled.some((item) => item.code === current) ? current : "en";
        apply(language, languages);
        const failed = [...attempts].filter(([, count]) => count >= 4);
        failed.forEach(([key]) => attempts.delete(key));
        if (failed.length) repaint(language);
      } catch {
        // Keep the current language list if the API is unavailable.
      }
    },
    async setLanguage(code) {
      await loadLocal(code);
      apply(code, get().languages, { manual: true, translating: false });
      await setStoredValue(LANG_KEY, code);
      const token = useAuthStore.getState().accessToken;
      if (token) await api.saveLanguage(token, code).catch(() => undefined);
    },
  };
});

// Runs again when translations that were still being prepared are ready.
export function useTranslationsReady(reload: () => unknown) {
  const latest = useRef(reload);
  latest.current = reload;
  useEffect(
    () =>
      onTranslationsReady(() => {
        Promise.resolve()
          .then(() => latest.current())
          .catch(() => undefined);
      }),
    [],
  );
}
