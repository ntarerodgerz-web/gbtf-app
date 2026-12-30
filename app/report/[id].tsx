import { useCallback, useEffect, useState } from "react";
import { Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { Button, Detail, Panel, reportTitle, ReviewActions, StatusBadge, ui, useDirection } from "../../src/components/ReviewUi";
import { API_URL, api, type ReportDetail } from "../../src/lib/api";
import { sharePdf } from "../../src/lib/pdfShare";
import { useAuthStore } from "../../src/store/auth";
import { useLocaleStore, useTranslationsReady } from "../../src/store/locale";
import { colors } from "../../src/theme";

const roles: Record<string, string> = {
  CHURCH_PLANTER_MONTHLY: "Church Planter",
  TRAINER_QUARTERLY: "Trainer",
  NATIONAL_COORDINATOR: "National Coordinator",
  REGIONAL_DIRECTOR: "Regional Director",
  CONTINENTAL_DIRECTOR: "Continent Director",
  OTHER: "Other",
};

const syncLabels: Record<string, string> = {
  PENDING: "Sending to Jotform",
  SYNCED_WITH_JOTFORM: "Saved in Jotform",
  SYNC_FAILED: "Not sent to Jotform yet. It will be tried again.",
};

export default function ReportDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const isDemo = useAuthStore((state) => Boolean(state.user?.isDemo));
  const language = useLocaleStore((state) => state.language);
  const translate = useLocaleStore((state) => state.t);
  const direction = useDirection();
  const [report, setReport] = useState<ReportDetail | null>(null);
  const [pending, setPending] = useState(false);
  const [original, setOriginal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  const load = useCallback(async () => {
    if (!token || !id) return;
    try {
      const result = await api.report(token, id, language);
      setReport(result.report);
      setPending(Boolean(result.translationPending));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Report not found.");
    }
  }, [token, id, language]);

  useEffect(() => {
    load();
  }, [load]);
  useTranslationsReady(load);

  if (!report) {
    return (
      <Screen title="Report" onRefresh={load}>
        <Text style={error ? ui.error : ui.meta}>{translate(error || "Loading...")}</Text>
      </Screen>
    );
  }

  const translated = report.fields.some((field) => field.value !== field.original) || report.history.some((item) => item.notes !== item.originalNotes);
  const latest = report.history[0];
  const sync = isDemo ? "" : report.source === "jotform" ? "Submitted through Jotform" : syncLabels[report.syncStatus] ?? "";

  const history = report.history.length ? (
    <Panel title="Review history">
      {report.history.map((item) => (
        <View key={item.id} style={styles.history}>
          <StatusBadge status={item.decision} />
          {item.notes ? <Text style={[ui.body, direction]}>{original ? item.originalNotes : item.notes}</Text> : null}
          <Text style={[ui.meta, direction]}>
            {[item.reviewer, item.reviewerRole ? translate(item.reviewerRole) : "", item.createdAt.slice(0, 10)].filter(Boolean).join(" · ")}
          </Text>
        </View>
      ))}
    </Panel>
  ) : null;

  return (
    <Screen title={report.submittedBy || reportTitle(report, translate)} subtitle={reportTitle(report, translate)} verbatim onRefresh={load}>
      <View style={styles.summary}>
        <StatusBadge status={report.status} />
        <Text style={[ui.meta, direction]}>
          {[report.period, report.country && translate(report.country), report.region && translate(report.region), `${translate("Submitted")}: ${report.submittedAt.slice(0, 10)}`]
            .filter(Boolean)
            .join(" · ")}
        </Text>
        {sync ? <Text style={[ui.meta, direction]}>{translate(sync)}</Text> : null}
      </View>

      {saved ? <Text style={[ui.success, direction]}>{translate("Your review was saved.")}</Text> : null}
      {error ? <Text style={[ui.error, direction]}>{translate(error)}</Text> : null}

      {report.mine && latest ? history : null}
      {report.mine && report.status === "RETURNED" ? (
        <Button
          title="Submit a corrected report"
          onPress={() => router.push({ pathname: "/report-form", params: { role: roles[report.reportType] ?? "Other", otherRole: report.otherRoleDescription ?? "" } })}
        />
      ) : null}

      {pending ? <Text style={[ui.meta, direction]}>{translate("Preparing translation...")}</Text> : null}
      {translated ? (
        <Pressable onPress={() => setOriginal((value) => !value)} accessibilityRole="button">
          <Text style={[ui.link, direction]}>{translate(original ? "translateMine" : "viewOriginal")}</Text>
        </Pressable>
      ) : null}

      <Panel>
        {report.fields.map((field) => (
          <Detail key={field.key} label={field.label} value={field.kind === "choice" ? translate(field.value) : original ? field.original : field.value} />
        ))}
      </Panel>

      {report.photos.length ? (
        <Panel title="Photographs">
          <View style={styles.photos}>
            {report.photos.map((item) => (
              <Pressable key={item.id} onPress={() => setPhoto(`${API_URL}${item.path}`)} accessibilityLabel={item.name}>
                <Image source={{ uri: `${API_URL}${item.path}` }} style={styles.photo} />
              </Pressable>
            ))}
          </View>
        </Panel>
      ) : null}

      {report.canReview ? (
        <Panel title="Your review">
          <ReviewActions
            status={report.status}
            decisions={["APPROVED", "RETURNED", "REJECTED", "UNDER_REVIEW"]}
            onDecide={async (decision, notes) => {
              if (!token) return;
              await api.reviewReport(token, report.id, decision, notes);
              setSaved(true);
              await load();
            }}
          />
        </Panel>
      ) : null}

      {report.mine ? null : history}

      {report.source === "app" ? (
        <Button
          icon="download-outline"
          title={pdfBusy ? "Preparing PDF..." : "Download or share PDF"}
          tone="secondary"
          disabled={pdfBusy}
          onPress={async () => {
            if (!token) return;
            setPdfBusy(true);
            try {
              await sharePdf(token, `/pdfs/reports/${report.id}`, report.filename ?? `gbtf-report-${report.id}.pdf`);
            } catch (err) {
              setError(err instanceof Error ? err.message : "The PDF could not be created.");
            } finally {
              setPdfBusy(false);
            }
          }}
        />
      ) : null}
      {report.source === "app" && report.filename ? (
        <Text style={[ui.meta, styles.filename]} selectable>
          {report.filename}
        </Text>
      ) : null}

      <Modal visible={Boolean(photo)} animationType="fade" onRequestClose={() => setPhoto(null)}>
        <Pressable style={styles.full} onPress={() => setPhoto(null)}>
          {photo ? <Image source={{ uri: photo }} style={styles.fullImage} resizeMode="contain" /> : null}
          <Text style={styles.close}>{translate("Close full screen")}</Text>
        </Pressable>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { gap: 6 },
  filename: { fontSize: 12, textAlign: "center", marginTop: -8 },
  history: { gap: 6, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: colors.border },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  photo: { width: 130, height: 130, borderRadius: 10, backgroundColor: colors.border },
  full: { flex: 1, backgroundColor: "#000", justifyContent: "center", alignItems: "center" },
  fullImage: { width: "100%", height: "85%" },
  close: { color: colors.white, fontWeight: "600", padding: 16 },
});
