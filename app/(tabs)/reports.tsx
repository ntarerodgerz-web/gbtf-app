import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { CardButton } from "../../src/components/CardButton";
import { DropdownField } from "../../src/components/FormField";
import { reportRoles } from "../../src/content/catalog";
import { api } from "../../src/lib/api";
import { useAuthStore } from "../../src/store/auth";
import { AuthRequired } from "../../src/components/AuthRequired";
import { useLocaleStore } from "../../src/store/locale";
import { colors } from "../../src/theme";

export default function ReportsScreen() {
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const translate = useLocaleStore((state) => state.t);
  const [role, setRole] = useState("");
  const [otherRole, setOtherRole] = useState("");
  const [recent, setRecent] = useState<{ id: string; reportType: string; status: string; submittedAt: string }[]>([]);

  useEffect(() => {
    if (!token) return;
    api
      .myReports(token)
      .then((result) => setRecent(result.reports))
      .catch(() => undefined);
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      setRole("");
      setOtherRole("");
    }, []),
  );

  useEffect(() => {
    if (!role || role === "Other") return;
    router.push({ pathname: "/report-form", params: { role } });
  }, [role, router]);

  if (!token) return <AuthRequired title="GBTF Reports" />;

  return (
    <Screen
      title="GBTF Reports"
      subtitle="Reporting digitally"
      onRefresh={() => {
        if (!token) return;
        return api
          .myReports(token)
          .then((result) => setRecent(result.reports))
          .catch(() => undefined);
      }}
    >
      <DropdownField
        label="Select your GBTF Role first"
        required
        options={reportRoles}
        value={role}
        onChange={setRole}
      />
      {role === "Other" ? (
        <View>
          <Text style={styles.label}>{translate("Describe your GBTF role")}</Text>
          <TextInput
            value={otherRole}
            onChangeText={setOtherRole}
            placeholder={translate("Type your role")}
            style={styles.input}
          />
        </View>
      ) : null}
      {role === "Other" && otherRole.trim() ? (
        <CardButton
          title="Continue"
          subtitle={`${translate("Role entered")}: ${otherRole.trim()}`}
          onPress={() => router.push({ pathname: "/report-form", params: { role, otherRole: otherRole.trim() } })}
        />
      ) : null}
      {recent.length ? (
        <View style={styles.recent}>
          <Text style={styles.label}>{translate("Recent reports")}</Text>
          {recent.map((report) => (
            <Text key={report.id} style={styles.recentItem}>
              {translate(report.reportType)} · {translate(report.status)} · {report.submittedAt.slice(0, 10)}
            </Text>
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { marginBottom: 6, color: colors.text, fontWeight: "600" },
  recent: { gap: 6 },
  recentItem: { color: colors.muted },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.white,
  },
});
