import { useEffect } from "react";
import { ActivityIndicator, I18nManager, Platform, View } from "react-native";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useAuthStore } from "../src/store/auth";
import { useAppConfig } from "../src/store/appConfig";
import { useLocaleStore } from "../src/store/locale";
import { isExpoGo, registerPushNotifications } from "../src/lib/push";
import { api, flushQueuedRequests, onTranslationsReady } from "../src/lib/api";
import { useAppUpdates } from "../src/lib/appUpdates";
import { InstallPrompt, useInstallPromptOpen } from "../src/components/InstallPrompt";
import { AnnouncementPopup } from "../src/components/AnnouncementPopup";
import { colors } from "../src/theme";

const privateRoutes = new Set([
  "report-form",
  "report",
  "compile-reports",
  "travel-requests",
  "travel-form",
  "trainer-form",
  "beneficiary-form",
  "calendar-form",
  "faith-form",
  "contract-form",
  "contract-countersign",
  "payment-form",
  "payment-review",
  "payment-list",
  "portal",
]);

export default function RootLayout() {
  const hydrate = useAuthStore((state) => state.hydrate);
  const ready = useAuthStore((state) => state.ready);
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.accessToken);
  const loadConfig = useAppConfig((state) => state.load);
  const hydrateLocale = useLocaleStore((state) => state.hydrate);
  const localeReady = useLocaleStore((state) => state.ready);
  const rtl = useLocaleStore((state) => state.rtl);
  const translate = useLocaleStore((state) => state.t);
  const language = useLocaleStore((state) => state.language);
  const segments = useSegments();
  const router = useRouter();
  useAppUpdates(segments);
  const installing = useInstallPromptOpen();

  useEffect(() => {
    hydrate();
    hydrateLocale();
  }, [hydrate, hydrateLocale]);

  useEffect(() => {
    loadConfig(token ?? undefined, language);
  }, [loadConfig, token, language]);

  useEffect(() => onTranslationsReady(() => loadConfig(token ?? undefined, language)), [loadConfig, token, language]);

  const isDemo = Boolean(user?.isDemo);
  useEffect(() => {
    if (!token) return;
    api.saveLanguage(token, language).catch(() => undefined);
    if (isDemo) return;
    registerPushNotifications(token).catch(() => undefined);
    flushQueuedRequests(token).catch(() => undefined);
  }, [token, language, isDemo]);

  useEffect(() => {
    let remove: (() => void) | undefined;
    if (Platform.OS === "web" || isExpoGo()) return;
    import("expo-notifications")
      .then((Notifications) => {
        const sub = Notifications.addNotificationResponseReceivedListener((response) => {
          const data = response.notification.request.content.data as { entityType?: string; entityId?: string };
          if (data?.entityType === "PaymentInitiation" && data.entityId) {
            router.push(`/payment-review?id=${data.entityId}`);
          }
          if (data?.entityType === "Report" && data.entityId) router.push(`/report/${data.entityId}` as never);
          if (data?.entityType === "TravelFundRequest") router.push("/travel-requests" as never);
          if (data?.entityType === "Announcement" && data.entityId) router.push(`/posts/${data.entityId}` as never);
        });
        remove = () => sub.remove();
      })
      .catch(() => undefined);
    return () => remove?.();
  }, [router]);

  useEffect(() => {
    I18nManager.allowRTL(true);
    if (I18nManager.isRTL !== rtl) I18nManager.forceRTL(rtl);
  }, [rtl]);

  useEffect(() => {
    if (!ready || !localeReady) return;
    const root = String(segments[0] ?? "");
    const tab = String(segments[1] ?? "");
    const onLogin = root === "login";
    if (!user && privateRoutes.has(root)) router.replace("/login");
    if (!user && root === "(tabs)" && ["reports", "create", "resources", "profile"].includes(tab)) router.replace("/(tabs)");
    if (user && onLogin) router.replace("/(tabs)");
  }, [ready, localeReady, user, segments, router]);

  if (!ready || !localeReady) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary }}>
        <StatusBar style="light" />
        <ActivityIndicator color={colors.gold} size="large" />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="light" backgroundColor={colors.primary} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          headerShadowVisible: false,
          headerStyle: { backgroundColor: colors.primary },
          headerTintColor: colors.white,
          headerTitleStyle: { color: colors.white, fontWeight: "600" },
        }}
      >
        <Stack.Screen name="login" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="portal" options={{ headerShown: true, title: translate("GBTF portal") }} />
      </Stack>
      <InstallPrompt allowed={segments[0] === "(tabs)" && String(segments[1] ?? "") !== "create"} />
      <AnnouncementPopup allowed={!installing && segments[0] === "(tabs)" && String(segments[1] ?? "") !== "create"} />
    </>
  );
}
