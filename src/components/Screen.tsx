import { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "./AppHeader";
import { useLocaleStore } from "../store/locale";
import { colors, spacing } from "../theme";

export function Screen({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const rtl = useLocaleStore((state) => state.rtl);
  const translate = useLocaleStore((state) => state.t);
  return (
    <View style={styles.brand}>
      <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
        <AppHeader />
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={[styles.title, rtl && styles.rtl]}>{translate(title)}</Text>
          {subtitle ? <Text style={[styles.subtitle, rtl && styles.rtl]}>{translate(subtitle)}</Text> : null}
          <View style={styles.body}>{children}</View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  brand: { flex: 1, backgroundColor: colors.primary },
  safe: { flex: 1, backgroundColor: colors.primary },
  scroll: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 48, backgroundColor: colors.background },
  title: { fontSize: 28, fontWeight: "700", color: colors.text },
  subtitle: { marginTop: 6, fontSize: 15, color: colors.muted, lineHeight: 22 },
  body: { marginTop: spacing.lg, gap: spacing.md },
  rtl: { writingDirection: "rtl", textAlign: "right" },
});
