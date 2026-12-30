import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../lib/api";
import { useLocaleStore } from "../store/locale";
import { colors } from "../theme";

export function OfficialDocument({
  text,
  documentId,
}: {
  text: string;
  documentId: string;
}) {
  const language = useLocaleStore((state) => state.language);
  const translate = useLocaleStore((state) => state.t);
  const rtl = useLocaleStore((state) => state.rtl);
  const [translated, setTranslated] = useState<string | null>(null);
  const [showTranslation, setShowTranslation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    if (showTranslation) {
      setShowTranslation(false);
      return;
    }
    if (language === "en") return;
    if (translated) {
      setShowTranslation(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api.translateDocument(text, "en", language, documentId);
      if (result.status !== "COMPLETE" || !result.text || result.text === text) {
        throw new Error("The translation could not be prepared. The original wording is shown.");
      }
      setTranslated(result.text);
      setShowTranslation(true);
    } catch (err) {
      setError(err instanceof Error ? translate(err.message) : translate("The translation could not be prepared. The original wording is shown."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.note}>{translate("This is an official GBTF document. The original wording is shown.")}</Text>
      {language !== "en" ? (
        <Pressable onPress={toggle} disabled={busy}>
          <Text style={styles.link}>
            {busy
              ? translate("Preparing translation...")
              : showTranslation
                ? translate("viewOriginal")
                : translate("translateMine")}
          </Text>
        </Pressable>
      ) : null}
      {showTranslation && translated ? (
        <Text style={styles.note}>{translate("Translation of official GBTF wording")}</Text>
      ) : null}
      <Text style={[styles.body, rtl && styles.rtl]}>{showTranslation && translated ? translated : text}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  note: { color: colors.muted, lineHeight: 20 },
  link: { color: colors.primary, fontWeight: "700" },
  body: { color: colors.text, lineHeight: 22 },
  rtl: { writingDirection: "rtl", textAlign: "right" },
  error: { color: colors.danger },
});
