import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { api } from "../../src/lib/api";
import { useAuthStore } from "../../src/store/auth";
import { useLocaleStore } from "../../src/store/locale";
import { colors, spacing } from "../../src/theme";

export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const token = useAuthStore((state) => state.accessToken);
  const language = useLocaleStore((state) => state.language);
  const translate = useLocaleStore((state) => state.t);
  const [title, setTitle] = useState("Conversation");
  const [posts, setPosts] = useState<{ id: string; authorName: string; body: string; originalBody: string }[]>([]);
  const [draft, setDraft] = useState("");
  const [original, setOriginal] = useState(false);

  async function load() {
    if (!id) return;
    const result = await api.conversation(id, language, token ?? undefined);
    setTitle(original ? result.conversation.originalTitle : result.conversation.title);
    setPosts(result.conversation.posts);
  }

  useEffect(() => {
    load().catch(() => undefined);
  }, [id, language, original, token]);

  return (
    <Screen title={title} onRefresh={load}>
      <Pressable onPress={() => setOriginal((value) => !value)}>
        <Text style={styles.link}>{original ? translate("translateMine") : translate("viewOriginal")}</Text>
      </Pressable>
      {posts.map((post) => (
        <View key={post.id} style={styles.card}>
          <Text style={styles.author}>{post.authorName}</Text>
          <Text style={styles.body}>{original ? post.originalBody : post.body}</Text>
        </View>
      ))}
      <TextInput value={draft} onChangeText={setDraft} placeholder={translate("conversations")} style={styles.input} />
      <Pressable
        style={styles.button}
        onPress={async () => {
          if (!id || !draft.trim()) return;
          await api.postConversation(id, { body: draft.trim(), language }, token ?? undefined);
          setDraft("");
          await load();
        }}
      >
        <Text style={styles.buttonText}>{translate("send")}</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 12, padding: spacing.md, borderWidth: 1, borderColor: colors.border },
  author: { fontWeight: "700", color: colors.text },
  body: { color: colors.text, marginTop: 4 },
  link: { color: colors.orange, fontWeight: "700" },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, backgroundColor: colors.white },
  button: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "700" },
});
