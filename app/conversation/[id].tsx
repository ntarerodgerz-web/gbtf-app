import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { api } from "../../src/lib/api";
import { useAuthStore } from "../../src/store/auth";
import { useLocaleStore, useTranslationsReady } from "../../src/store/locale";
import { colors, spacing } from "../../src/theme";

export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const token = useAuthStore((state) => state.accessToken);
  const language = useLocaleStore((state) => state.language);
  const translate = useLocaleStore((state) => state.t);
  const [conversation, setConversation] = useState<Awaited<ReturnType<typeof api.conversation>>["conversation"] | null>(null);
  const [draft, setDraft] = useState("");
  const [original, setOriginal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const posts = conversation?.posts ?? [];
  const title = conversation ? (original ? conversation.originalTitle : conversation.title) : translate("Conversation");
  const intro = original ? conversation?.originalBody || conversation?.body : conversation?.body;

  const load = useCallback(async () => {
    if (!id) return;
    const result = await api.conversation(id, language, token ?? undefined);
    setConversation(result.conversation);
  }, [id, language, token]);
  useTranslationsReady(load);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  return (
    <Screen verbatim title={title} onRefresh={load}>
      <Pressable onPress={() => setOriginal((value) => !value)}>
        <Text style={styles.link}>{original ? translate("translateMine") : translate("viewOriginal")}</Text>
      </Pressable>
      {intro ? <Text style={styles.body}>{intro}</Text> : null}
      {posts.map((post) => (
        <View key={post.id} style={styles.card}>
          <Text style={styles.author}>{post.authorName}</Text>
          <Text style={styles.body}>{original ? post.originalBody : post.body}</Text>
        </View>
      ))}
      <TextInput value={draft} onChangeText={setDraft} placeholder={translate("Write a reply")} style={styles.input} />
      <Pressable
        style={styles.button}
        disabled={busy}
        onPress={async () => {
          if (!id || !draft.trim()) return;
          setBusy(true);
          setError(null);
          try {
            await api.postConversation(id, { body: draft.trim(), language }, token ?? undefined);
            setDraft("");
            await load();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Request failed");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Text style={styles.buttonText}>{translate("send")}</Text>
      </Pressable>
      {error ? <Text style={{ color: colors.danger }}>{translate(error)}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 10, padding: spacing.md, borderWidth: 1, borderColor: colors.border },
  author: { fontWeight: "600", color: colors.text },
  body: { color: colors.text, marginTop: 4 },
  link: { color: colors.primary, fontWeight: "600" },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, backgroundColor: colors.white },
  button: { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "600" },
});
