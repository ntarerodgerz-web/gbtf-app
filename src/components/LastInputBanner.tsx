import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLocaleStore } from "../store/locale";
import { colors } from "../theme";

export function LastInputBanner({
  visible,
  onUse,
  onDismiss,
}: {
  visible: boolean;
  onUse: () => void;
  onDismiss: () => void;
}) {
  const translate = useLocaleStore((state) => state.t);
  if (!visible) return null;
  return (
    <View style={styles.banner}>
      <Text style={styles.text}>{translate("Use your last saved details to fill this form faster?")}</Text>
      <View style={styles.row}>
        <Pressable onPress={onUse} style={styles.use}>
          <Text style={styles.useText}>{translate("Use last details")}</Text>
        </Pressable>
        <Pressable onPress={onDismiss} style={styles.skip}>
          <Text style={styles.skipText}>{translate("Not now")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: colors.primarySoft,
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  text: { color: colors.text, fontWeight: "600" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  use: { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12 },
  useText: { color: colors.white, fontWeight: "600" },
  skip: { borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border },
  skipText: { color: colors.primary, fontWeight: "600" },
});
