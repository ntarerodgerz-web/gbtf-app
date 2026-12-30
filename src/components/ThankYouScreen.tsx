import { useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { Screen } from "./Screen";
import { CardButton } from "./CardButton";
import { sharePdf } from "../lib/pdfShare";
import { useLocaleStore } from "../store/locale";
import { colors } from "../theme";

export function ThankYouScreen({
  title,
  subtitle,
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
    <Screen title={title} subtitle={subtitle}>
      {status ? <Text style={styles.status}>{translate(status)}</Text> : null}
      {reference ? <Text style={styles.saved}>{translate("Reference")} {reference}</Text> : null}
      {pdfPath ? (
        <Pressable onPress={onShare} disabled={busy} style={styles.button}>
          <Text style={styles.buttonText}>{busy ? translate("Preparing PDF...") : translate("Download or share PDF")}</Text>
        </Pressable>
      ) : null}
      {message ? <Text style={styles.saved}>{message}</Text> : null}
      <CardButton title={backTitle} onPress={onBack} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  status: { color: colors.primary, fontWeight: "700", fontSize: 16 },
  saved: { color: colors.text, fontSize: 16 },
  button: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "700", fontSize: 16 },
});
