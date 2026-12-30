import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocaleStore } from "../store/locale";
import { colors } from "../theme";

export function LanguageSelector() {
  const language = useLocaleStore((state) => state.language);
  const languages = useLocaleStore((state) => state.languages);
  const setLanguage = useLocaleStore((state) => state.setLanguage);
  const translate = useLocaleStore((state) => state.t);
  const [open, setOpen] = useState(false);
  const enabled = languages.filter((item) => item.enabled !== false);
  const current = enabled.find((item) => item.code === language);

  return (
    <View style={styles.wrap}>
      <Pressable onPress={() => setOpen(true)} style={styles.button}>
        <Text style={styles.buttonText}>{current?.nativeName || translate("language")}</Text>
        <Ionicons name="chevron-down" size={12} color={colors.primary} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <View style={styles.menu}>
            <Text style={styles.menuTitle}>{translate("language")}</Text>
            {enabled.map((item) => (
              <Pressable
                key={item.code}
                onPress={() => {
                  setLanguage(item.code);
                  setOpen(false);
                }}
                style={[styles.option, language === item.code ? styles.optionOn : null]}
              >
                <Text style={[styles.optionText, language === item.code ? styles.optionTextOn : null]}>{item.nativeName}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "flex-end" },
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: colors.white,
  },
  buttonText: { color: colors.primary, fontWeight: "700", fontSize: 12 },
  backdrop: { flex: 1, backgroundColor: "rgba(31,22,48,0.35)", justifyContent: "center", padding: 40 },
  menu: { backgroundColor: colors.white, borderRadius: 12, padding: 10, gap: 4 },
  menuTitle: { color: colors.muted, fontWeight: "700", fontSize: 12, marginBottom: 2 },
  option: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  optionOn: { backgroundColor: colors.primary },
  optionText: { color: colors.text, fontWeight: "700", fontSize: 13 },
  optionTextOn: { color: colors.white },
});
