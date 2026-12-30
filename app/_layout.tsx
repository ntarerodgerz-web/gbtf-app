import { useEffect } from "react";
import { ActivityIndicator, I18nManager, Platform, View } from "react-native";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useAuthStore } from "../src/store/auth";
import { useAppConfig } from "../src/store/appConfig";
import { useLocaleStore } from "../src/store/locale";
import { registerPushNotifications } from "../src/lib/push";
import { api, flushQueuedRequests } from "../src/lib/api";
import { colors } from "../src/theme";

const privateRoutes = new Set([
  "report-form",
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

  useEffect(() => {
    hydrate();
    hydrateLocale();
  }, [hydrate, hydrateLocale]);

  useEffect(() => {
    loadConfig(token ?? undefined, language);
  }, [loadConfig, token, language]);

  useEffect(() => {
    if (!token) return;
    api.saveLanguage(token, language).catch(() => undefined);
    registerPushNotifications(token).catch(() => undefined);
    flushQueuedRequests(token).catch(() => undefined);
  }, [token, language]);

  useEffect(() => {
    let remove: (() => void) | undefined;
    if (Platform.OS === "web") return;
    import("expo-notifications")
      .then((Notifications) => {
        const sub = Notifications.addNotificationResponseReceivedListener((response) => {
          const data = response.notification.request.content.data as { entityType?: string; entityId?: string };
          if (data?.entityType === "PaymentInitiation" && data.entityId) {
            router.push(`/payment-review?id=${data.entityId}`);
          }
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
          contentStyle: { backgroundColor: colors.primary },
          headerStyle: { backgroundColor: colors.primary },
          headerTintColor: colors.white,
          headerTitleStyle: { color: colors.white },
        }}
      >
        <Stack.Screen name="login" />
        <Stack.Screen name="register" options={{ headerShown: true, title: translate("Create account") }} />
        <Stack.Screen name="privacy" options={{ headerShown: true, title: translate("Privacy Policy") }} />
        <Stack.Screen name="terms" options={{ headerShown: true, title: translate("Terms of Use") }} />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="report-form" options={{ headerShown: true, title: translate("GBTF Reports") }} />
        <Stack.Screen name="travel-form" options={{ headerShown: true, title: translate("Travel funds") }} />
        <Stack.Screen name="trainer-form" options={{ headerShown: true, title: translate("Trainer details") }} />
        <Stack.Screen name="beneficiary-form" options={{ headerShown: true, title: translate("Phone beneficiary") }} />
        <Stack.Screen name="calendar-form" options={{ headerShown: true, title: translate("GBTF Calendar") }} />
        <Stack.Screen name="faith-form" options={{ headerShown: true, title: translate("Statement of Faith") }} />
        <Stack.Screen name="contract-form" options={{ headerShown: true, title: translate("GBTF Contract") }} />
        <Stack.Screen name="contract-countersign" options={{ headerShown: true, title: translate("Representative signature") }} />
        <Stack.Screen name="payment-form" options={{ headerShown: true, title: translate("GBTF Payment Initiation Form") }} />
        <Stack.Screen name="payment-review" options={{ headerShown: true, title: translate("Review") }} />
        <Stack.Screen name="payment-list" options={{ headerShown: true, title: translate("GBTF Payment Initiation Form") }} />
        <Stack.Screen name="pages/[slug]" options={{ headerShown: true, title: "GBTF" }} />
        <Stack.Screen name="pages/menu" options={{ headerShown: true, title: translate("GBTF App") }} />
        <Stack.Screen name="content/[slug]" options={{ headerShown: true, title: "GBTF" }} />
        <Stack.Screen name="form/[slug]" options={{ headerShown: true, title: translate("GBTF Form") }} />
        <Stack.Screen name="conversation/[id]" options={{ headerShown: true, title: translate("Conversation") }} />
        <Stack.Screen name="posts/[id]" options={{ headerShown: true, title: translate("GBTF") }} />
        <Stack.Screen name="gallery/[id]" options={{ headerShown: true, title: translate("Photographs") }} />
        <Stack.Screen name="home-section/[code]" options={{ headerShown: true, title: translate("Public GBTF updates") }} />
        <Stack.Screen name="portal" options={{ headerShown: true, title: translate("GBTF portal") }} />
      </Stack>
    </>
  );
}
