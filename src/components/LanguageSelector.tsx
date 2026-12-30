import { useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { languageFlag } from "../lib/languageFlags";
import { useLocaleStore } from "../store/locale";
import { colors, radius } from "../theme";

export function LanguageSelector({ compact = false }: { compact?: boolean }) {
  const language = useLocaleStore((state) => state.language);
  const languages = useLocaleStore((state) => state.languages);
  const setLanguage = useLocaleStore((state) => state.setLanguage);
  const translate = useLocaleStore((state) => state.t);
  const translating = useLocaleStore((state) => state.translating);
  const [open, setOpen] = useState(false);
  const enabled = languages.filter((item) => item.enabled !== false);
  const current = enabled.find((item) => item.code === language);
  const currentName = current?.nativeName || translate("language");
  const tint = compact ? colors.white : colors.muted;

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => setOpen(true)}
        style={[styles.button, compact ? styles.buttonCompact : null]}
        accessibilityRole="button"
        accessibilityLabel={translate("language")}
      >
        <Image source={languageFlag(language)} style={styles.flag} resizeMode="cover" />
        <Text style={[styles.buttonText, compact ? styles.buttonTextCompact : null]} numberOfLines={1}>
          {currentName}
        </Text>
        {translating ? <ActivityIndicator size="small" color={tint} style={{ transform: [{ scale: 0.7 }] }} /> : <Ionicons name="chevron-down" size={13} color={tint} />}
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={styles.menu}>
            <Text style={styles.menuTitle}>{translate("language")}</Text>
            <ScrollView>
              {enabled.map((item) => {
                const on = language === item.code;
                return (
                  <Pressable
                    key={item.code}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() => {
                      setLanguage(item.code);
                      setOpen(false);
                    }}
                    style={[styles.option, on ? styles.optionOn : null]}
                  >
                    <Image source={languageFlag(item.code)} style={styles.optionFlag} resizeMode="cover" />
                    <Text style={[styles.optionText, on ? styles.optionTextOn : null]}>{item.nativeName}</Text>
                    {on ? <Ionicons name="checkmark" size={18} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "flex-end", flexShrink: 1 },
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    height: 34,
    backgroundColor: colors.white,
    maxWidth: 170,
  },
  buttonCompact: { borderWidth: 0, backgroundColor: "rgba(255,255,255,0.16)", height: 32, maxWidth: 140 },
  buttonText: { color: colors.text, fontWeight: "500", fontSize: 14, flexShrink: 1 },
  buttonTextCompact: { color: colors.white, fontSize: 13 },
  flag: { width: 18, height: 13, borderRadius: 2 },
  backdrop: { flex: 1, backgroundColor: "rgba(17,19,26,0.45)", justifyContent: "center", alignItems: "center", padding: 32 },
  menu: { width: "100%", maxWidth: 340, maxHeight: "80%", backgroundColor: colors.white, borderRadius: radius.lg, padding: 8 },
  menuTitle: { color: colors.text, fontWeight: "600", fontSize: 16, paddingHorizontal: 12, paddingVertical: 10 },
  option: { borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  optionOn: { backgroundColor: colors.primarySoft },
  optionFlag: { width: 22, height: 16, borderRadius: 2 },
  optionText: { flex: 1, color: colors.text, fontSize: 15 },
  optionTextOn: { color: colors.primary, fontWeight: "600" },
});
