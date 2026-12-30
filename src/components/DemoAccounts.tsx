import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api, type DemoAccount } from "../lib/api";
import { useAuthStore } from "../store/auth";
import { useLocaleStore } from "../store/locale";
import { colors } from "../theme";
import { Avatar } from "./ReviewUi";

export function useDemoAccounts() {
  const [accounts, setAccounts] = useState<DemoAccount[] | null>(null);
  useEffect(() => {
    api
      .demoAccounts()
      .then((result) => setAccounts(result.enabled ? result.accounts : []))
      .catch(() => setAccounts([]));
  }, []);
  return accounts;
}

export function DemoAccounts({ accounts, onDone }: { accounts: DemoAccount[]; onDone?: () => void }) {
  const demoLogin = useAuthStore((state) => state.demoLogin);
  const user = useAuthStore((state) => state.user);
  const translate = useLocaleStore((state) => state.t);
  const rtl = useLocaleStore((state) => state.rtl);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const direction = rtl ? styles.rtl : null;

  async function open(role: string) {
    setBusy(role);
    setError(null);
    try {
      await demoLogin(role);
      onDone?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={styles.list}>
      <Text style={[styles.note, direction]}>
        {translate("Choose a role to try the app with sample data. Demo accounts cannot see or change real GBTF records.")}
      </Text>
      {error ? <Text style={[styles.error, direction]}>{translate(error)}</Text> : null}
      <View style={styles.group}>
      {accounts.map((account, index) => {
        const current = user?.isDemo && user.email === account.email;
        return (
          <Pressable
            key={account.role}
            onPress={() => (current ? onDone?.() : open(account.role))}
            disabled={Boolean(busy)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.item, rtl && styles.reverse, index > 0 && styles.divided, current ? styles.current : null, pressed && styles.pressed]}
          >
            <Avatar name={account.name} size={40} />
            <View style={styles.text}>
              <Text style={[styles.role, direction]}>{translate(account.roleName)}</Text>
              <Text style={[styles.who, direction]}>{[account.name, account.place ? translate(account.place) : ""].filter(Boolean).join(" · ")}</Text>
              <Text style={[styles.note, direction]}>{translate(account.summary)}</Text>
            </View>
            {busy === account.role ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <Ionicons name={current ? "checkmark-circle" : rtl ? "chevron-back" : "chevron-forward"} size={current ? 20 : 18} color={current ? colors.primary : colors.subtle} />
            )}
          </Pressable>
        );
      })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 14 },
  group: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: 12, overflow: "hidden" },
  note: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  error: { color: colors.danger },
  item: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  reverse: { flexDirection: "row-reverse" },
  divided: { borderTopWidth: 1, borderTopColor: colors.border },
  current: { backgroundColor: colors.primarySoft },
  pressed: { backgroundColor: "#F0F1F4" },
  text: { flex: 1, gap: 2 },
  role: { color: colors.text, fontWeight: "600", fontSize: 15 },
  who: { color: colors.primary, fontSize: 13, fontWeight: "500" },
  rtl: { writingDirection: "rtl", textAlign: "right" },
});
