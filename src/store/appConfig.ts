import { create } from "zustand";
import { api, type AppConfig } from "../lib/api";
import { colors } from "../theme";

const fallback: AppConfig = {
  theme: {
    organizationName: "Global Baptist Training Foundation",
    appName: "GBTF App",
    tagline: "Taking Biblical Education to Nationals",
    colors: { ...colors },
    fonts: { headingSize: 26, bodySize: 15 },
    layout: { cardRadius: 16 },
  },
  pages: [],
  menus: {
    bottom: [
      { id: "home", label: "Home", icon: "home", href: "/(tabs)" },
      { id: "reports", label: "Reports", icon: "document-text", href: "/(tabs)/reports" },
      { id: "resources", label: "Resources", icon: "folder", href: "/(tabs)/resources" },
      { id: "profile", label: "Profile", icon: "person", href: "/(tabs)/profile" },
    ],
    home: [
      { id: "report", label: "Submit Report", icon: "document-text", href: "/reports" },
      { id: "trainer", label: "Trainer's Details", icon: "people", href: "/trainer-form" },
      { id: "travel", label: "Requests", icon: "airplane", href: "/travel-form" },
      { id: "faith", label: "Doctrinal Stand", icon: "book", href: "/faith-form" },
    ],
    pages: [],
  },
  announcements: [],
  forms: [],
};

type AppConfigState = {
  config: AppConfig;
  load: (token?: string, language?: string) => Promise<void>;
};

let latest = 0;
let loaded = false;

export const useAppConfig = create<AppConfigState>((set) => ({
  config: fallback,
  async load(token, language = "en") {
    const turn = ++latest;
    try {
      const config = await api.appConfig(token, language);
      if (turn !== latest) return;
      loaded = true;
      if (config.theme?.colors?.primary) colors.primary = config.theme.colors.primary;
      if (config.theme?.colors?.gold) colors.gold = config.theme.colors.gold;
      if (config.theme?.colors?.background && config.theme.colors.background.toUpperCase() !== "#F7F4FB") colors.background = config.theme.colors.background;
      set({ config });
    } catch {
      if (!loaded) set({ config: fallback });
    }
  },
}));
