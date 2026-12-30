import { createContext, ReactNode, useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "./AppHeader";
import { useAppConfig } from "../store/appConfig";
import { useAuthStore } from "../store/auth";
import { useLocaleStore } from "../store/locale";
import { colors, spacing } from "../theme";

// Lets a signature pad hold the page still while someone signs.
export const ScreenScrollLock = createContext<(locked: boolean) => void>(() => undefined);

export function Screen({
  title,
  subtitle,
  children,
  onRefresh,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onRefresh?: () => Promise<unknown> | unknown;
}) {
  const rtl = useLocaleStore((state) => state.rtl);
  const translate = useLocaleStore((state) => state.t);
  const language = useLocaleStore((state) => state.language);
  const refreshLanguages = useLocaleStore((state) => state.refreshLanguages);
  const token = useAuthStore((state) => state.accessToken);
  const loadConfig = useAppConfig((state) => state.load);
  const [refreshing, setRefreshing] = useState(false);
  const [scrollLocked, setScrollLocked] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        new Promise((resolve) => setTimeout(resolve, 500)),
        loadConfig(token ?? undefined, language).catch(() => undefined),
        refreshLanguages().catch(() => undefined),
        Promise.resolve()
          .then(() => onRefresh?.())
          .catch(() => undefined),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [language, loadConfig, onRefresh, refreshLanguages, token]);

  return (
    <View style={styles.brand}>
      <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
        <AppHeader />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          scrollEnabled={!scrollLocked}
          alwaysBounceVertical
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refresh} enabled={!scrollLocked} tintColor={colors.primary} colors={[colors.primary]} />
          }
        >
          <Text style={[styles.title, rtl && styles.rtl]}>{translate(title)}</Text>
          {subtitle ? <Text style={[styles.subtitle, rtl && styles.rtl]}>{translate(subtitle)}</Text> : null}
          <View style={styles.body}>
            <ScreenScrollLock.Provider value={setScrollLocked}>{children}</ScreenScrollLock.Provider>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  brand: { flex: 1, backgroundColor: colors.primary },
  safe: { flex: 1, backgroundColor: colors.primary },
  scroll: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, padding: spacing.lg, paddingBottom: 48, backgroundColor: colors.background },
  title: { fontSize: 28, fontWeight: "700", color: colors.text },
  subtitle: { marginTop: 6, fontSize: 15, color: colors.muted, lineHeight: 22 },
  body: { marginTop: spacing.lg, gap: spacing.md },
  rtl: { writingDirection: "rtl", textAlign: "right" },
});
