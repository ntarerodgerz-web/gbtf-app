import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Screen } from "../src/components/Screen";
import { api } from "../src/lib/api";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore } from "../src/store/locale";
import { colors } from "../src/theme";

export default function PaymentListScreen() {
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const translate = useLocaleStore((state) => state.t);
  const [payments, setPayments] = useState<
    { id: string; uniquePaymentReference: string; recipientFirstName: string; recipientLastName: string; status: string; paymentAmountUsd: number }[]
  >([]);
  const canInitiate = Boolean(user?.roles.includes("super_administrator") || user?.roles.includes("financial_manager") || user?.permissions.includes("payments.initiate"));

  const load = useCallback(() => {
    if (!token) return;
    return api.myPayments(token).then((result) => setPayments(result.payments)).catch(() => undefined);
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <Screen title="GBTF Payment Initiation Form" subtitle="Review funds you sent or received." onRefresh={load}>
      {canInitiate ? (
        <Pressable onPress={() => router.push("/payment-form")} style={styles.button}>
          <Text style={styles.buttonText}>{translate("Record Payment")}</Text>
        </Pressable>
      ) : null}
      {payments.length ? (
        payments.map((item) => (
          <Pressable key={item.id} onPress={() => router.push(`/payment-review?id=${item.id}`)} style={styles.card}>
            <Text style={styles.title}>{item.uniquePaymentReference}</Text>
            <Text style={styles.meta}>
              {item.recipientFirstName} {item.recipientLastName} · {item.paymentAmountUsd} USD · {translate(item.status === "RECEIVED" ? "Received" : "Review")}
            </Text>
          </Pressable>
        ))
      ) : (
        <Text style={styles.meta}>{translate("No payment records yet.")}</Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  button: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "700", fontSize: 16 },
  card: { backgroundColor: colors.white, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.border, gap: 6 },
  title: { color: colors.text, fontWeight: "700", fontSize: 16 },
  meta: { color: colors.muted },
});
