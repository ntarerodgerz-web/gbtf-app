import { useCallback, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Screen } from "../../src/components/Screen";
import { FormField, DropdownField } from "../../src/components/FormField";
import { Button, StatusBadge, ui } from "../../src/components/ReviewUi";
import { AuthRequired } from "../../src/components/AuthRequired";
import { API_URL, api } from "../../src/lib/api";
import { useAuthStore } from "../../src/store/auth";
import { useLocaleStore, useTranslationsReady } from "../../src/store/locale";
import { colors } from "../../src/theme";

const types = ["Post", "Announcement", "Update", "Message", "Article", "Video", "Livestream"] as const;
const typeCodes: Record<(typeof types)[number], string> = {
  Post: "POST",
  Announcement: "ANNOUNCEMENT",
  Update: "NEWS",
  Message: "MESSAGE",
  Article: "ARTICLE",
  Video: "VIDEO",
  Livestream: "LIVESTREAM",
};

export default function CreateScreen() {
  const token = useAuthStore((state) => state.accessToken);
  const language = useLocaleStore((state) => state.language);
  const translate = useLocaleStore((state) => state.t);
  const [type, setType] = useState<(typeof types)[number]>("Post");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState("");
  const [images, setImages] = useState<{ id: string; uri: string }[]>([]);
  const [mine, setMine] = useState<{ id: string; title: string; status: string; reviewNote?: string | null }[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadMine = useCallback(() => {
    if (!token) return;
    return api.myPosts(token, language).then((result) => setMine(result.posts)).catch(() => undefined);
  }, [token, language]);
  useTranslationsReady(loadMine);

  useFocusEffect(
    useCallback(() => {
      loadMine();
    }, [loadMine]),
  );

  if (!token) return <AuthRequired title="Create" />;

  async function addImages() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      quality: 0.8,
      selectionLimit: 8,
    });
    if (result.canceled || !token) return;
    setBusy(true);
    try {
      const uploaded: { id: string; uri: string }[] = [];
      for (const asset of result.assets) {
        const saved = await api.uploadFile(token, {
          uri: asset.uri,
          name: asset.fileName || `gbtf-${Date.now()}.jpg`,
          type: asset.mimeType || "image/jpeg",
          visibility: "REGISTERED",
          category: "Post images",
        });
        uploaded.push({ id: saved.id, uri: asset.uri });
      }
      setImages((current) => [...current, ...uploaded].slice(0, 8));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The file could not be uploaded.");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!token) return;
    setBusy(true);
    setMessage(null);
    try {
      await api.createPost(token, {
        title: title.trim(),
        body: body.trim(),
        contentType: typeCodes[type],
        category: category.trim() || undefined,
        imageIds: images.map((item) => item.id),
        language,
      });
      setTitle("");
      setBody("");
      setCategory("");
      setImages([]);
      setMessage("Your submission is waiting for Super Admin approval.");
      loadMine();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The submission could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen onRefresh={loadMine} title="Create" subtitle="Submit a post, announcement, update, or other public item for approval.">
      <View style={ui.panel}>
      <DropdownField label="Content type" options={types} value={type} onChange={(value) => setType(value as (typeof types)[number])} />
      <FormField label="Title" value={title} onChangeText={setTitle} required />
      <FormField label="Content" value={body} onChangeText={setBody} multiline required />
      <FormField label="Category" value={category} onChangeText={setCategory} />
      <Button title="Add featured images" icon="image-outline" tone="secondary" onPress={addImages} />
      {images.length ? (
        <View style={styles.previewRow}>
          {images.map((item) => (
            <Image key={item.id} source={{ uri: item.uri || `${API_URL}/files/${item.id}/thumb` }} style={styles.preview} />
          ))}
        </View>
      ) : null}
      <Button title={busy ? "Saving..." : "Submit for approval"} onPress={submit} disabled={busy} />
      {message ? <Text style={ui.body}>{translate(message)}</Text> : null}
      </View>
      {mine.length ? <Text style={[ui.heading, styles.heading]}>{translate("My submissions")}</Text> : null}
      {mine.map((item) => (
        <View key={item.id} style={ui.row}>
          <View style={ui.rowHead}>
            <Text style={ui.rowTitle}>{item.title}</Text>
            <StatusBadge status={item.status} />
          </View>
          {item.reviewNote ? <Text style={ui.meta}>{item.reviewNote}</Text> : null}
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  previewRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  preview: { width: 72, height: 72, borderRadius: 8, backgroundColor: colors.border },
  heading: { marginTop: 8 },
});
