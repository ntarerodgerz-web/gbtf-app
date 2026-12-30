import { NativeModules, Platform } from "react-native";
import { create } from "zustand";
import { api } from "../lib/api";
import { getStoredValue, setStoredValue } from "../lib/storage";
import { t } from "../i18n/strings";
import { useAuthStore } from "./auth";

const LANG_KEY = "gbtf.language";

function deviceLanguage() {
  const locale =
    Platform.OS === "ios"
      ? NativeModules.SettingsManager?.settings?.AppleLocale || NativeModules.SettingsManager?.settings?.AppleLanguages?.[0]
      : NativeModules.I18nManager?.localeIdentifier;
  return String(locale || "en")
    .slice(0, 2)
    .toLowerCase();
}

type LanguageOption = { code: string; name: string; nativeName: string; rtl: boolean; enabled: boolean };

type LocaleState = {
  language: string;
  manual: boolean;
  rtl: boolean;
  languages: LanguageOption[];
  ready: boolean;
  t: (key: string) => string;
  hydrate: () => Promise<void>;
  refreshLanguages: () => Promise<void>;
  setLanguage: (code: string) => Promise<void>;
};

export const useLocaleStore = create<LocaleState>((set, get) => ({
  language: "en",
  manual: false,
  rtl: false,
  languages: [{ code: "en", name: "English", nativeName: "English", rtl: false, enabled: true }],
  ready: false,
  t: (key) => t(get().language, key),
  async hydrate() {
    const stored = await getStoredValue(LANG_KEY);
    let languages = get().languages;
    try {
      const result = await api.languages();
      languages = result.languages;
    } catch {
      // Keep the default language list if the API is unavailable.
    }
    const enabled = new Set(languages.filter((item) => item.enabled !== false).map((item) => item.code));
    const detected = deviceLanguage();
    const language = stored && enabled.has(stored) ? stored : enabled.has(detected) ? detected : "en";
    const rtl = Boolean(languages.find((item) => item.code === language)?.rtl);
    set({ language, manual: Boolean(stored), rtl, languages, ready: true });
  },
  async refreshLanguages() {
    try {
      const result = await api.languages();
      const languages = result.languages;
      const current = get().language;
      const enabled = languages.filter((item) => item.enabled !== false);
      const language = enabled.some((item) => item.code === current) ? current : "en";
      const rtl = Boolean(languages.find((item) => item.code === language)?.rtl);
      set({ languages, language, rtl });
    } catch {
      // Keep the current language list if the API is unavailable.
    }
  },
  async setLanguage(code) {
    await setStoredValue(LANG_KEY, code);
    const rtl = Boolean(get().languages.find((item) => item.code === code)?.rtl);
    set({ language: code, manual: true, rtl });
    const token = useAuthStore.getState().accessToken;
    if (token) await api.saveLanguage(token, code).catch(() => undefined);
  },
}));
