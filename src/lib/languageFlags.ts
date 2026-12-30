import { ImageSourcePropType } from "react-native";

const flags: Record<string, ImageSourcePropType> = {
  en: require("../../assets/flags/gb.png"),
  fr: require("../../assets/flags/fr.png"),
  sw: require("../../assets/flags/tz.png"),
  pt: require("../../assets/flags/pt.png"),
  ar: require("../../assets/flags/sa.png"),
  es: require("../../assets/flags/es.png"),
  rw: require("../../assets/flags/rw.png"),
  lg: require("../../assets/flags/ug.png"),
  am: require("../../assets/flags/et.png"),
  ha: require("../../assets/flags/ng.png"),
  yo: require("../../assets/flags/ng.png"),
  zu: require("../../assets/flags/za.png"),
};

export function languageFlag(code: string) {
  return flags[code] || flags.en;
}
