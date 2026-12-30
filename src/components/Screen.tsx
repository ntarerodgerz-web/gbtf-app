import { createContext, ReactNode, useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSegments } from "expo-router";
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
  verbatim,
}: {
  title: string;
  subtitle?: string;
  // Set when the title and subtitle are already in the reader's language.
  verbatim?: boolean;
  children: ReactNode;
  onRefresh?: () => Promise<unknown> | unknown;
}) {
  const rtl = useLocaleStore((state) => state.rtl);
  const translate = useLocaleStore((state) => state.t);
  const language = useLocaleStore((state) => state.language);
  const refreshLanguages = useLocaleStore((state) => state.refreshLanguages);
  const token = useAuthStore((state) => state.accessToken);
  const loadConfig = useAppConfig((state) => state.load);
  const segments = useSegments() as string[];
  const inner = segments[0] !== "(tabs)";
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
        <AppHeader back={inner} showMenu={segments[1] !== "menu"} />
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
          <View style={styles.head}>
            <Text style={[styles.title, rtl && styles.rtl]} accessibilityRole="header">{verbatim ? title : translate(title)}</Text>
            {subtitle ? <Text style={[styles.subtitle, rtl && styles.rtl]}>{verbatim ? subtitle : translate(subtitle)}</Text> : null}
          </View>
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
  content: { flexGrow: 1, width: "100%", maxWidth: 720, alignSelf: "center", padding: spacing.md, paddingTop: 20, paddingBottom: 48 },
  head: { gap: 4 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: "600", color: colors.text },
  subtitle: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  body: { marginTop: 20, gap: spacing.md },
  rtl: { writingDirection: "rtl", textAlign: "right" },
});
