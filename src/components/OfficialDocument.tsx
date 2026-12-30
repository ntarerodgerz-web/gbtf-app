import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../lib/api";
import { readCache, writeCache } from "../lib/cache";
import { useLocaleStore } from "../store/locale";
import { colors } from "../theme";

const FAILED = "The translation could not be prepared. The original wording is shown.";
const memory = new Map<string, string>();

function fingerprint(text: string) {
  let hash = 5381;
  for (let index = 0; index < text.length; index++) hash = ((hash * 33) ^ text.charCodeAt(index)) >>> 0;
  return `${text.length}-${hash.toString(16)}`;
}

async function translateDocument(text: string, language: string, documentId: string) {
  const key = `doc-${language}-${fingerprint(text)}`;
  const saved = memory.get(key) ?? (await readCache<string>(key));
  if (saved) {
    memory.set(key, saved);
    return saved;
  }
  const result = await api.translateDocument(text, "en", language, documentId.slice(0, 80));
  if (result.status !== "COMPLETE" || !result.text || result.text === text.trim()) throw new Error(FAILED);
  memory.set(key, result.text);
  writeCache(key, result.text);
  return result.text;
}

export function OfficialDocument({
  text,
  documentId,
  official = true,
}: {
  text: string;
  documentId: string;
  official?: boolean;
}) {
  const language = useLocaleStore((state) => state.language);
  const translate = useLocaleStore((state) => state.t);
  const rtl = useLocaleStore((state) => state.rtl);
  const [result, setResult] = useState<{ key: string; text: string } | null>(null);
  const [original, setOriginal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = `${language}|${text}`;

  useEffect(() => {
    setError(null);
    setOriginal(false);
    if (language === "en" || !text?.trim()) {
      setBusy(false);
      return;
    }
    let current = true;
    setBusy(true);
    translateDocument(text, language, documentId)
      .then((translated) => current && setResult({ key: `${language}|${text}`, text: translated }))
      .catch(() => current && setError(FAILED))
      .finally(() => current && setBusy(false));
    return () => {
      current = false;
    };
  }, [text, language, documentId, attempt]);

  const translated = result?.key === key ? result.text : null;
  const showing = Boolean(translated) && !original;

  return (
    <View style={styles.wrap}>
      {official ? (
        <Text style={[styles.note, rtl && styles.rtl]}>
          {translate(showing ? "Translation of official GBTF wording" : "This is an official GBTF document. The original wording is shown.")}
        </Text>
      ) : null}
      {language !== "en" ? (
        <Pressable onPress={() => (translated ? setOriginal((value) => !value) : setAttempt((value) => value + 1))} disabled={busy}>
          <Text style={[styles.link, rtl && styles.rtl]}>
            {busy ? translate("Preparing translation...") : showing ? translate("viewOriginal") : translate("translateMine")}
          </Text>
        </Pressable>
      ) : null}
      {error ? <Text style={styles.error}>{translate(error)}</Text> : null}
      <View style={styles.paper}>
        <Text style={[styles.body, rtl && showing && styles.rtl]}>{showing ? translated : text}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  note: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  paper: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 16 },
  link: { color: colors.primary, fontWeight: "600" },
  body: { color: colors.text, fontSize: 15, lineHeight: 23 },
  rtl: { writingDirection: "rtl", textAlign: "right" },
  error: { color: colors.danger },
});
