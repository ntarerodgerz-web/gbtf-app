import { Pressable, StyleSheet, Text } from "react-native";
import { useLocaleStore } from "../store/locale";
import { colors, spacing } from "../theme";

export function CardButton({
  title,
  subtitle,
  onPress,
}: {
  title: string;
  subtitle?: string;
  onPress: () => void;
}) {
  const translate = useLocaleStore((state) => state.t);
  return (
    <Pressable onPress={onPress} style={styles.card}>
      <Text style={styles.title}>{translate(title)}</Text>
      {subtitle ? <Text style={styles.subtitle}>{translate(subtitle)}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { fontSize: 17, fontWeight: "700", color: colors.text },
  subtitle: { marginTop: 4, fontSize: 14, color: colors.muted, lineHeight: 20 },
});
