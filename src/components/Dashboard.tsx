import { ReactNode, useCallback, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { API_URL, api, type Dashboard as DashboardData } from "../lib/api";
import { useAuthStore } from "../store/auth";
import { useLocaleStore } from "../store/locale";
import { colors, radius, spacing } from "../theme";
import { ApproveAll } from "./ApproveAll";
import { CardButton, ListGroup } from "./CardButton";
import { Avatar, Button, ReportRow, scopeText, ui, useDirection } from "./ReviewUi";

type Tile = { key: string; icon: string; title: string; detail: string; count?: number; href: string };

// The Super Admin's dashboard lives on the Profile tab. Every other role sees it on Home.
export function dashboardOnProfile(user: { roles: string[]; permissions?: string[] } | null | undefined) {
  return Boolean(user && (user.roles.includes("super_administrator") || user.permissions?.includes("platform.manage")));
}

type Agreement = { id: string; title: string; signerFirstName: string; signerLastName: string };

export function DemoBanner() {
  const router = useRouter();
  const translate = useLocaleStore((state) => state.t);
  const rtl = useLocaleStore((state) => state.rtl);
  const direction = useDirection();
  const flip = rtl ? styles.reverse : null;
  const go = (href: string) => router.push(href as never);
  return (
    <View style={[styles.demo, flip]}>
      <Ionicons name="flask-outline" size={16} color="#7A5200" />
      <Text style={[styles.demoText, direction]}>{translate("Demo account with sample data")}</Text>
      <Pressable onPress={() => go("/demo")} accessibilityRole="button" hitSlop={8}>
        <Text style={styles.switchText}>{translate("Switch role")}</Text>
      </Pressable>
    </View>
  );
}

export function PendingAgreements({ items }: { items: Agreement[] }) {
  const router = useRouter();
  const translate = useLocaleStore((state) => state.t);
  if (!items.length) return null;
  return (
    <ListGroup title="Agreements waiting for your signature">
      {items.map((item) => (
        <CardButton
          key={item.id}
          verbatim
          icon="create-outline"
          title={`${item.signerFirstName} ${item.signerLastName}`}
          subtitle={`${translate(item.title)} · ${translate("Pending")}`}
          onPress={() => router.push({ pathname: "/contract-countersign", params: { id: item.id } })}
        />
      ))}
    </ListGroup>
  );
}

export function ProfileDashboard({ refresh }: { refresh: number }) {
  const token = useAuthStore((state) => state.accessToken);
  const translate = useLocaleStore((state) => state.t);
  const direction = useDirection();
  const [data, setData] = useState<DashboardData | null>(null);
  const [pending, setPending] = useState<Agreement[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    await Promise.all([
      api
        .dashboard(token)
        .then(setData)
        .catch((err) => setError(err instanceof Error ? err.message : "Request failed")),
      api
        .pendingContracts(token)
        .then((result) => setPending(result.contracts))
        .catch(() => undefined),
    ]);
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, refresh]),
  );

  const agreements = <PendingAgreements items={pending} />;
  if (data) return (
    <Dashboard data={data} onProfile onRefresh={load}>
      {agreements}
    </Dashboard>
  );
  return (
    <View style={styles.wrap}>
      {error ? (
        <View style={styles.block}>
          <Text style={[ui.error, direction]}>{translate(error)}</Text>
          <Button title="Try again" tone="secondary" onPress={load} />
        </View>
      ) : (
        <ActivityIndicator color={colors.primary} style={styles.loading} />
      )}
      {agreements}
    </View>
  );
}

export function Dashboard({ data, children, onProfile, onRefresh }: { data: DashboardData; children?: ReactNode; onProfile?: boolean; onRefresh: () => unknown }) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const translate = useLocaleStore((state) => state.t);
  const rtl = useLocaleStore((state) => state.rtl);
  const direction = useDirection();
  const [showAccess, setShowAccess] = useState(data.isDemo);
  const { reports, travel, contracts, payments, beneficiaries } = data;
  const go = (href: string) => router.push(href as never);
  const flip = rtl ? styles.reverse : null;

  const team = reports.canViewOthers;
  const tally = team ? reports.team : reports.mine;
  const view = team ? "team" : "mine";
  const stats = [
    { label: "Waiting for review", value: tally.waiting, dot: "#D99A00", href: team ? "/reports?view=waiting" : "/reports?view=mine" },
    { label: "Approved", value: tally.approved, dot: colors.success, href: `/reports?view=${view}&status=APPROVED` },
    { label: "Returned for changes", value: tally.returned, dot: "#D9622B", href: `/reports?view=${view}&status=RETURNED` },
    { label: "All reports", value: tally.total, dot: colors.subtle, href: `/reports?view=${view}` },
  ];
  const reviewFirst = reports.canReview && tally.waiting > 0;

  const tiles: Tile[] = [];
  const add = (show: boolean, tile: Tile) => show && tiles.push(tile);
  add(travel.canReview, { key: "travel-review", icon: "airplane-outline", title: "Review travel requests", detail: "Waiting for review", count: travel.waiting, href: "/travel-requests" });
  add(payments.canInitiate, { key: "pay", icon: "cash-outline", title: "Send payments", detail: "Waiting for receipt", count: payments.open, href: "/payment-list" });
  add(payments.toSign > 0, { key: "receipts", icon: "receipt-outline", title: "Sign payment receipts", detail: "Waiting for your signature", count: payments.toSign, href: "/payment-list" });
  add(travel.canSubmit && !travel.canReview, { key: "travel", icon: "airplane-outline", title: "Travel funds", detail: "My requests", count: travel.mine, href: "/travel-requests" });
  add(beneficiaries.canSubmit, { key: "beneficiaries", icon: "phone-portrait-outline", title: "Phone beneficiary", detail: "Recorded", count: beneficiaries.total, href: "/beneficiary-form" });
  add(data.trainer, { key: "trainer", icon: "people-outline", title: "Trainer's Details", detail: "Update your details", href: "/trainer-form" });
  add(contracts.canSign, { key: "contracts", icon: "document-text-outline", title: "Contracts", detail: "Signed", count: contracts.mine, href: "/pages/contracts" });
  add(true, { key: "faith", icon: "book-outline", title: "Statement of Faith", detail: data.faithSigned ? "Signed" : "Not signed yet", href: "/faith-form" });
  add(!onProfile, { key: "notes", icon: "notifications-outline", title: "Notifications", detail: "Unread", count: data.unread, href: "/profile" });

  const services = (
    <ListGroup title="memberServices">
      {tiles.map((tile) => (
        <CardButton key={tile.key} icon={tile.icon} title={tile.title} subtitle={tile.detail} count={tile.count} onPress={() => go(tile.href)} />
      ))}
      {data.adminPortal && !data.isDemo ? (
        <CardButton
          icon="settings-outline"
          title="Open admin portal"
          onPress={() => Linking.openURL(`${API_URL}/admin-ui/`)}
          right={<Ionicons name="open-outline" size={17} color={colors.subtle} />}
        />
      ) : null}
    </ListGroup>
  );
  // People who handle money but only read reports see their own work first.
  const tilesFirst = team && !reports.canReview;

  const allowed = data.access.filter((item) => item.allowed);
  const denied = data.access.filter((item) => !item.allowed);
  const name = user?.profile ? `${user.profile.firstName} ${user.profile.lastName}` : translate("GBTF user");
  const roles = data.roles.map((role) => translate(role.name)).join(", ") || translate("Unassigned");

  return (
    <View style={styles.wrap}>
      {data.isDemo && !onProfile ? <DemoBanner /> : null}

      {onProfile ? null : (
        <View style={[styles.head, flip]}>
          <Avatar name={name} size={48} />
          <View style={styles.headText}>
            <Text style={[styles.name, direction]}>{name}</Text>
            <Text style={[ui.meta, direction]}>{[roles, ...reports.places.map((place) => translate(place))].join(" · ")}</Text>
          </View>
        </View>
      )}

      {tilesFirst ? services : null}

      {reports.level !== "none" ? (
        <View style={styles.block}>
          <View style={styles.blockHead}>
            <Text style={[ui.heading, direction]}>{translate(!team ? "My reports" : reports.canReview ? "Reports to review" : "Reports you can view")}</Text>
            {team ? <Text style={[ui.meta, direction]}>{scopeText(reports, translate)}</Text> : null}
          </View>
          <View style={styles.card}>
            <View style={[styles.grid, flip]}>
              {stats.map((stat, index) => (
                <Pressable
                  key={stat.label}
                  onPress={() => go(stat.href)}
                  style={({ pressed }) => [styles.stat, index % 2 === 0 && (rtl ? styles.left : styles.right), index < 2 && styles.bottom, pressed && ui.rowPressed]}
                  accessibilityRole="button"
                >
                  <Text style={[styles.statValue, direction]}>{stat.value}</Text>
                  <View style={[styles.statRow, flip]}>
                    <View style={[styles.dot, { backgroundColor: stat.dot }]} />
                    <Text style={[styles.statLabel, direction]}>{translate(stat.label)}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
            {reports.recent.map((report) => (
              <ReportRow key={report.id} report={report} flat />
            ))}
            {reports.canReview && !reports.recent.length ? (
              <Text style={[ui.meta, styles.none, direction]}>{translate("No reports are waiting for review.")}</Text>
            ) : null}
          </View>
          {reviewFirst ? <Button title="Review reports" onPress={() => go("/reports?view=waiting")} /> : null}
          {team && reports.canReview ? <ApproveAll count={tally.waiting} onDone={onRefresh} /> : null}
          {reports.canReview ? <Button title="Compile reports" icon="stats-chart-outline" tone="secondary" onPress={() => go("/compile-reports")} /> : null}
          {reports.canSubmit ? (
            <Button
              title="Submit Report"
              icon="add"
              tone={reviewFirst ? "secondary" : "primary"}
              onPress={() => go(`/report-form?role=${encodeURIComponent(data.defaultReportRole)}`)}
            />
          ) : null}
        </View>
      ) : null}

      {children}

      {tilesFirst ? null : services}

      <View style={styles.card}>
        <Pressable
          onPress={() => setShowAccess((value) => !value)}
          style={[styles.accessHead, flip]}
          accessibilityRole="button"
          accessibilityState={{ expanded: showAccess }}
        >
          <Text style={[styles.accessTitle, direction]}>{translate("What my role can do")}</Text>
          <Ionicons name={showAccess ? "chevron-up" : "chevron-down"} size={18} color={colors.subtle} />
        </Pressable>
        {showAccess ? (
          <View style={styles.accessBody}>
            {[...allowed, ...denied].map((item) => (
              <View key={item.key} style={[styles.access, flip]}>
                <Ionicons name={item.allowed ? "checkmark" : "remove"} size={17} color={item.allowed ? colors.success : colors.subtle} />
                <Text style={[styles.accessText, !item.allowed && styles.denied, direction]}>{translate(item.label)}</Text>
              </View>
            ))}
            {data.adminPortal && data.isDemo ? (
              <Text style={[ui.meta, direction]}>{translate("This role can also use the web admin portal. The portal is closed to demo accounts.")}</Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 20 },
  loading: { paddingVertical: 32 },
  demo: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#FDF3DC", borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10 },
  demoText: { flex: 1, color: "#7A5200", fontSize: 13 },
  switchText: { color: "#7A5200", fontWeight: "700", fontSize: 13, textDecorationLine: "underline" },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  headText: { flex: 1, gap: 2 },
  name: { color: colors.text, fontWeight: "600", fontSize: 19 },
  block: { gap: 12 },
  blockHead: { gap: 2 },
  card: { backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  stat: { width: "50%", padding: 14, gap: 4, borderColor: colors.border },
  right: { borderRightWidth: 1 },
  left: { borderLeftWidth: 1 },
  bottom: { borderBottomWidth: 1 },
  statValue: { color: colors.text, fontWeight: "600", fontSize: 24 },
  statRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  statLabel: { flex: 1, color: colors.muted, fontSize: 13 },
  none: { padding: 14, borderTopWidth: 1, borderTopColor: colors.border },
  accessHead: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.md, minHeight: 50 },
  accessTitle: { flex: 1, color: colors.text, fontWeight: "500", fontSize: 15 },
  accessBody: { gap: 10, padding: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  access: { flexDirection: "row", alignItems: "center", gap: 10 },
  reverse: { flexDirection: "row-reverse" },
  accessText: { flex: 1, color: colors.text, fontSize: 14 },
  denied: { color: colors.subtle },
});
