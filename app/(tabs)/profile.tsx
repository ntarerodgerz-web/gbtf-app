import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { api } from "../../src/lib/api";
import { useAuthStore } from "../../src/store/auth";
import { LanguageSelector } from "../../src/components/LanguageSelector";
import { useLocaleStore } from "../../src/store/locale";
import { colors, spacing } from "../../src/theme";

const roleLabels: Record<string, string> = {
  super_administrator: "Super Administrator",
  africa_director: "Africa Director",
  regional_director: "Regional Director",
  national_coordinator: "National Coordinator",
  gbtf_trainer: "GBTF Trainer",
  church_planter: "Church Planter",
  financial_manager: "Financial Manager",
  general_user: "General User",
};

function roleLabel(role: string) {
  return roleLabels[role] ?? role;
}

export default function ProfileScreen() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.accessToken);
  const logout = useAuthStore((state) => state.logout);
  const refreshUser = useAuthStore((state) => state.refreshUser);
  const translate = useLocaleStore((state) => state.t);
  const language = useLocaleStore((state) => state.language);
  const name = user?.profile ? `${user.profile.firstName} ${user.profile.lastName}` : translate("GBTF user");
  const [notifications, setNotifications] = useState<
    { id: string; title: string; body: string; readAt: string | null; createdAt: string; entityType?: string | null; entityId?: string | null }[]
  >([]);
  const [prefs, setPrefs] = useState({ email: true, push: true });
  const [delivery, setDelivery] = useState({ emailConfigured: false, pushRegistered: false });
  const [prefMessage, setPrefMessage] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      refreshUser().catch(() => undefined);
      api
        .notifications(token, language)
        .then((result) => setNotifications(result.notifications))
        .catch(() => undefined);
      api
        .notificationPreferences(token)
        .then((result) => {
          setPrefs({ email: result.email, push: result.push });
          setDelivery({ emailConfigured: result.emailConfigured, pushRegistered: result.pushRegistered });
        })
        .catch(() => undefined);
    }, [token, refreshUser, language]),
  );

  return (
    <Screen
      title="Profile"
      subtitle="Your GBTF account, role, language, and session."
      onRefresh={async () => {
        if (!token) return;
        await refreshUser().catch(() => undefined);
        const [notes, preferences] = await Promise.all([
          api.notifications(token, language).catch(() => null),
          api.notificationPreferences(token).catch(() => null),
        ]);
        if (notes) setNotifications(notes.notifications);
        if (preferences) {
          setPrefs({ email: preferences.email, push: preferences.push });
          setDelivery({ emailConfigured: preferences.emailConfigured, pushRegistered: preferences.pushRegistered });
        }
      }}
    >
      <LanguageSelector />
      {!user ? (
        <Pressable onPress={() => router.push("/login")} style={styles.button}>
          <Text style={styles.buttonText}>{translate("Sign in")}</Text>
        </Pressable>
      ) : null}
      <Pressable onPress={() => router.push("/privacy")}>
        <Text style={styles.link}>{translate("Privacy Policy")}</Text>
      </Pressable>
      <Pressable onPress={() => router.push("/terms")}>
        <Text style={styles.link}>{translate("Terms of Use")}</Text>
      </Pressable>
      {user ? (
        <>
          <View style={styles.card}>
            <Text style={styles.name}>{name}</Text>
            <Text style={styles.meta}>{user?.email}</Text>
            <Text style={styles.meta}>{translate("Role")}: {user?.roles.length ? user.roles.map((role) => translate(roleLabel(role))).join(", ") : translate("Unassigned")}</Text>
            <Text style={styles.meta}>
              {user?.profile?.countryName || user?.profile?.regionName
                ? [user.profile.countryName, user.profile.regionName ? translate(user.profile.regionName) : null].filter(Boolean).join(" · ")
                : translate("Country and region will appear here after assignment.")}
            </Text>
          </View>
          <View style={styles.card}>
            <Text style={styles.name}>{translate("Notification preferences")}</Text>
            <Text style={styles.meta}>{translate("In-app notifications stay on so you can always review GBTF updates.")}</Text>
            <Pressable onPress={() => setPrefs((current) => ({ ...current, email: !current.email }))} style={styles.prefRow}>
              <Text style={styles.meta}>{translate("Email notifications")}</Text>
              <Text style={styles.noticeTitle}>{prefs.email ? translate("Yes") : translate("No")}</Text>
            </Pressable>
            <Pressable onPress={() => setPrefs((current) => ({ ...current, push: !current.push }))} style={styles.prefRow}>
              <Text style={styles.meta}>{translate("Push notifications")}</Text>
              <Text style={styles.noticeTitle}>{prefs.push ? translate("Yes") : translate("No")}</Text>
            </Pressable>
            <Text style={styles.meta}>
              {translate("Email delivery")}: {delivery.emailConfigured ? translate("Ready") : translate("Not configured")}
            </Text>
            <Text style={styles.meta}>
              {translate("Push delivery")}: {delivery.pushRegistered ? translate("Device registered") : translate("Device not registered")}
            </Text>
            {!delivery.emailConfigured ? (
              <Text style={styles.meta}>{translate("Email will send after GBTF SMTP is configured on the server.")}</Text>
            ) : null}
            {!delivery.pushRegistered ? (
              <Text style={styles.meta}>{translate("Push notifications need the installed GBTF Android app. Expo Go cannot receive remote Android push.")}</Text>
            ) : null}
            <Pressable
              onPress={async () => {
                if (!token) return;
                await api.saveNotificationPreferences(token, prefs);
                setPrefMessage(translate("Preferences saved."));
              }}
              style={styles.button}
            >
              <Text style={styles.buttonText}>{translate("Save preferences")}</Text>
            </Pressable>
            {prefMessage ? <Text style={styles.meta}>{prefMessage}</Text> : null}
          </View>
          <View style={styles.card}>
            <Text style={styles.name}>{translate("Notifications")}</Text>
            {notifications.length ? (
              notifications.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    if (token) api.readNotification(token, item.id).catch(() => undefined);
                    setNotifications((current) => current.map((row) => (row.id === item.id ? { ...row, readAt: row.readAt ?? new Date().toISOString() } : row)));
                    if (item.entityType === "PaymentInitiation" && item.entityId) router.push(`/payment-review?id=${item.entityId}`);
                    else if (item.title.includes("Associate Agreement") || item.title.includes("accord") || item.title.includes("اتفاقية")) router.push("/(tabs)");
                  }}
                  style={styles.notice}
                >
                  <Text style={styles.noticeTitle}>{item.title}{item.readAt ? "" : ` · ${translate("Unread")}`}</Text>
                  <Text style={styles.meta}>{item.body}</Text>
                </Pressable>
              ))
            ) : (
              <Text style={styles.meta}>{translate("No notifications yet.")}</Text>
            )}
          </View>
          <Pressable onPress={() => logout()} style={styles.button}>
            <Text style={styles.buttonText}>{translate("Log out")}</Text>
          </Pressable>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  name: { fontSize: 20, fontWeight: "700", color: colors.text },
  meta: { color: colors.muted, fontSize: 15 },
  notice: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border },
  prefRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 6 },
  noticeTitle: { color: colors.text, fontWeight: "700" },
  button: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  buttonText: { color: colors.white, fontWeight: "700" },
  link: { color: colors.orange, fontWeight: "700" },
});
