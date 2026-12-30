import { Platform, Share } from "react-native";
import { useAppConfig } from "../store/appConfig";
import { useLocaleStore } from "../store/locale";
import { LIVE_API_URL } from "./api";

const labels = { from: "Shared from", play: "Download on Google Play", web: "Open online", copied: "Copied. Paste it where you want to share." };

// Fetches the wording early so the first share is already translated.
export function prepareShareText() {
  const { t } = useLocaleStore.getState();
  Object.values(labels).forEach((text) => t(text));
}

export function shareFooter() {
  const { t } = useLocaleStore.getState();
  const { config } = useAppConfig.getState();
  const name = config.links?.name || config.theme?.appName || "GBTF App";
  const web = config.links?.web || LIVE_API_URL;
  const play = config.links?.playStore;
  return [`${t(labels.from)} ${name}`, ...(play ? [`${t(labels.play)}: ${play}`] : []), `${t(labels.web)}: ${web}`].join("\n");
}

export function withAppLink(text: string) {
  return `${text.trim()}\n\n${shareFooter()}`;
}

export async function shareContent(title: string, body: string) {
  const message = withAppLink([title, body].filter(Boolean).join("\n\n"));
  try {
    if (Platform.OS === "web" && typeof navigator.share !== "function") {
      await navigator.clipboard.writeText(message);
      window.alert(useLocaleStore.getState().t(labels.copied));
      return;
    }
    await Share.share({ title, message });
  } catch {
    // Closing the share sheet is not an error.
  }
}
