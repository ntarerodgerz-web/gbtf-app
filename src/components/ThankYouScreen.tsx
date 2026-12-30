import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Screen } from "./Screen";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Button, ui } from "./ReviewUi";
import { sharePdf } from "../lib/pdfShare";
import { useLocaleStore } from "../store/locale";
import { colors } from "../theme";

export function ThankYouScreen({
  title,
  subtitle,
  detail,
  reference,
  status,
  token,
  pdfPath,
  filename,
  backTitle,
  onBack,
}: {
  title: string;
  subtitle: string;
  detail?: string;
  reference?: string;
  status?: string;
  token: string | null;
  pdfPath?: string;
  filename?: string;
  backTitle: string;
  onBack: () => void;
}) {
  const translate = useLocaleStore((state) => state.t);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onShare() {
    if (!token || !pdfPath || !filename) return;
    setBusy(true);
    setMessage(null);
    try {
      await sharePdf(token, pdfPath, filename);
      setMessage(translate("PDF ready to download or share."));
    } catch (error) {
      setMessage(error instanceof Error ? translate(error.message) : translate("The PDF could not be created."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={translate(title)} subtitle={detail ? `${translate(subtitle)} ${detail}` : translate(subtitle)} verbatim>
      <View style={[ui.panel, styles.center]}>
        <View style={styles.icon}>
          <Ionicons name="checkmark" size={28} color={colors.success} />
        </View>
        {status ? <Text style={styles.status}>{translate(status)}</Text> : null}
        {reference ? <Text style={ui.meta}>{translate("Reference")} {reference}</Text> : null}
      </View>
      {pdfPath ? (
        <Button title={busy ? "Preparing PDF..." : "Download or share PDF"} icon="download-outline" onPress={onShare} disabled={busy} />
      ) : null}
      {message ? <Text style={[ui.meta, styles.message]}>{message}</Text> : null}
      <Button title={backTitle} tone={pdfPath ? "secondary" : "primary"} onPress={onBack} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", paddingVertical: 28, gap: 10 },
  icon: { width: 56, height: 56, borderRadius: 28, backgroundColor: "#E3F4EC", alignItems: "center", justifyContent: "center" },
  status: { color: colors.text, fontWeight: "600", fontSize: 16, textAlign: "center" },
  message: { textAlign: "center" },
});
