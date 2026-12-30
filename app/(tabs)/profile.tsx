import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { api } from "../../src/lib/api";
import { useAuthStore } from "../../src/store/auth";
import { CardButton, ListGroup } from "../../src/components/CardButton";
import { Avatar, Button, Detail, Empty, ui } from "../../src/components/ReviewUi";
import { dashboardOnProfile, ProfileDashboard } from "../../src/components/Dashboard";
import { InstallAppButton } from "../../src/components/InstallPrompt";
import { LanguageSelector } from "../../src/components/LanguageSelector";
import { useLocaleStore, useTranslationsReady } from "../../src/store/locale";
import { colors } from "../../src/theme";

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
  const rtl = useLocaleStore((state) => state.rtl);
  const name = user?.profile ? `${user.profile.firstName} ${user.profile.lastName}` : translate("GBTF user");
  const [notifications, setNotifications] = useState<
    { id: string; title: string; originalTitle?: string; body: string; readAt: string | null; createdAt: string; entityType?: string | null; entityId?: string | null }[]
  >([]);
  const [prefs, setPrefs] = useState({ email: true, push: true, announcements: true });
  const [delivery, setDelivery] = useState({ emailConfigured: false, pushRegistered: false });
  const [prefMessage, setPrefMessage] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const showDashboard = dashboardOnProfile(user);

  useTranslationsReady(async () => {
    if (token) setNotifications((await api.notifications(token, language)).notifications);
  });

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
          setPrefs({ email: result.email, push: result.push, announcements: result.announcements !== false });
          setDelivery({ emailConfigured: result.emailConfigured, pushRegistered: result.pushRegistered });
        })
        .catch(() => undefined);
    }, [token, refreshUser, language]),
  );

  async function savePref(next: typeof prefs) {
    if (!token) return;
    const before = prefs;
    setPrefs(next);
    setPrefMessage(null);
    try {
      await api.saveNotificationPreferences(token, next);
      setPrefMessage("Preferences saved.");
    } catch (err) {
      setPrefs(before);
      setPrefMessage(err instanceof Error ? err.message : "Request failed");
    }
  }

  const toggle = (key: keyof typeof prefs, label: string) => (
    <Switch
      value={prefs[key]}
      onValueChange={(value) => savePref({ ...prefs, [key]: value })}
      trackColor={{ true: colors.primary, false: colors.inputBorder }}
      thumbColor={colors.white}
      {...({ activeThumbColor: colors.white } as object)}
      accessibilityLabel={translate(label)}
    />
  );
  const direction = rtl ? ui.rtl : null;
  const roles = user?.roles.length ? user.roles.map((role, index) => translate(roleLabels[role] ?? user.roleNames?.[index] ?? roleLabel(role))).join(", ") : translate("Unassigned");

  return (
    <Screen
      title="Profile"
      onRefresh={async () => {
        if (!token) return;
        setRefresh((value) => value + 1);
        await refreshUser().catch(() => undefined);
        const [notes, preferences] = await Promise.all([
          api.notifications(token, language).catch(() => null),
          api.notificationPreferences(token).catch(() => null),
        ]);
        if (notes) setNotifications(notes.notifications);
        if (preferences) {
          setPrefs({ email: preferences.email, push: preferences.push, announcements: preferences.announcements !== false });
          setDelivery({ emailConfigured: preferences.emailConfigured, pushRegistered: preferences.pushRegistered });
        }
      }}
    >
      {!user ? <Button title="Sign in" onPress={() => router.push("/login")} /> : null}
      {user ? (
        <>
          <View style={ui.panel}>
            <View style={[styles.identity, rtl && styles.reverse]}>
              <Avatar name={name} size={56} />
              <View style={styles.identityText}>
                <Text style={[styles.name, direction]}>{name}</Text>
                <Text style={[ui.meta, direction]}>{user.email}</Text>
              </View>
            </View>
            <View style={styles.facts}>
              <Detail label="Role" value={roles} />
              <Text style={[ui.meta, direction]}>
                {user.profile?.countryName || user.profile?.regionName
                  ? [user.profile.countryName ? translate(user.profile.countryName) : null, user.profile.regionName ? translate(user.profile.regionName) : null].filter(Boolean).join(" · ")
                  : translate("Country and region will appear here after assignment.")}
              </Text>
            </View>
            {user.isDemo ? <Button title="Switch role" icon="swap-horizontal" tone="secondary" onPress={() => router.push("/demo" as never)} /> : null}
          </View>

          {showDashboard ? <ProfileDashboard key={user.id} refresh={refresh} /> : null}

          <View style={styles.section}>
            <Text style={[ui.heading, direction]}>{translate("Notifications")}</Text>
            {notifications.length ? (
              <ListGroup>
                {notifications.map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    onPress={() => {
                      if (token) api.readNotification(token, item.id).catch(() => undefined);
                      setNotifications((current) => current.map((row) => (row.id === item.id ? { ...row, readAt: row.readAt ?? new Date().toISOString() } : row)));
                      if (item.entityType === "PaymentInitiation" && item.entityId) router.push(`/payment-review?id=${item.entityId}`);
                      else if (item.entityType === "Report" && item.entityId) router.push(`/report/${item.entityId}` as never);
                      else if (item.entityType === "TravelFundRequest") router.push("/travel-requests" as never);
                      else if (item.entityType === "Announcement" && item.entityId) router.push(`/posts/${item.entityId}` as never);
                      else if (showDashboard) {
                        if (item.entityId && (item.originalTitle || item.title) === "Associate Agreement waiting for your signature") {
                          router.push({ pathname: "/contract-countersign", params: { id: item.entityId } });
                        }
                      }
                      else if ((item.originalTitle || item.title).includes("Associate Agreement") || item.title.includes("accord") || item.title.includes("اتفاقية")) router.push("/(tabs)");
                    }}
                    style={({ pressed }) => [styles.notice, rtl && styles.reverse, pressed && ui.rowPressed]}
                  >
                    <View style={[styles.dot, !item.readAt && styles.dotOn]} accessibilityLabel={item.readAt ? undefined : translate("Unread")} />
                    <View style={styles.identityText}>
                      <Text style={[styles.noticeTitle, !item.readAt && styles.unread, direction]}>{item.title}</Text>
                      <Text style={[styles.noticeBody, direction]}>{item.body}</Text>
                      <Text style={[ui.meta, direction]}>{item.createdAt?.slice(0, 10)}</Text>
                    </View>
                  </Pressable>
                ))}
              </ListGroup>
            ) : (
              <Empty icon="notifications-off-outline" text="No notifications yet." />
            )}
          </View>

          <View style={styles.section}>
            <ListGroup title="Notification preferences">
              <CardButton
                title="Email notifications"
                subtitle={delivery.emailConfigured ? undefined : "Email will send after GBTF SMTP is configured on the server."}
                right={toggle("email", "Email notifications")}
              />
              <CardButton
                title="Push notifications"
                subtitle={delivery.pushRegistered ? "Device registered" : "Push notifications need the installed GBTF Android app. Expo Go cannot receive remote Android push."}
                right={toggle("push", "Push notifications")}
              />
              <CardButton
                title="Announcement alerts"
                subtitle="Email and push alerts when GBTF publishes an announcement."
                right={toggle("announcements", "Announcement alerts")}
              />
            </ListGroup>
            <Text style={[ui.meta, direction]}>{translate(prefMessage || "In-app notifications stay on so you can always review GBTF updates.")}</Text>
          </View>
        </>
      ) : null}
      <ListGroup>
        <CardButton icon="language-outline" title="language" right={<LanguageSelector />} />
        <InstallAppButton />
        <CardButton icon="shield-checkmark-outline" title="Privacy Policy" onPress={() => router.push("/privacy")} />
        <CardButton icon="reader-outline" title="Terms of Use" onPress={() => router.push("/terms")} />
      </ListGroup>
      {user ? <CardButton danger icon="log-out-outline" title="Log out" onPress={() => logout()} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: "row", alignItems: "center", gap: 14 },
  identityText: { flex: 1, gap: 2 },
  reverse: { flexDirection: "row-reverse" },
  name: { fontSize: 18, fontWeight: "600", color: colors.text },
  facts: { gap: 8, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border },
  section: { gap: 8 },
  notice: { flexDirection: "row", gap: 10, padding: 14 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  dotOn: { backgroundColor: colors.primary },
  noticeTitle: { color: colors.text, fontWeight: "500", fontSize: 15, lineHeight: 20 },
  unread: { fontWeight: "700" },
  noticeBody: { color: colors.muted, fontSize: 14, lineHeight: 20 },
});
