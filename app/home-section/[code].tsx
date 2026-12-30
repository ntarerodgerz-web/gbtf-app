import { useCallback, useEffect, useState } from "react";
import { Image, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { FeaturedSlider } from "../../src/components/FeaturedSlider";
import { YoutubePlayer } from "../../src/components/YoutubePlayer";
import { youtubeIdFromMedia } from "../../src/lib/youtube";
import { API_URL, api } from "../../src/lib/api";
import { useAuthStore } from "../../src/store/auth";
import { useLocaleStore, useTranslationsReady } from "../../src/store/locale";
import { colors, spacing } from "../../src/theme";

const titles: Record<string, string> = {
  announcements: "Announcements",
  daily: "Daily posts",
  news: "Latest news and updates",
  gallery: "Photographs",
  messages: "Public messages",
  videos: "Videos",
  documents: "Documents",
  articles: "Articles",
  livestreams: "Livestreams",
};

export default function HomeSectionScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const language = useLocaleStore((state) => state.language);
  const label = useLocaleStore((state) => state.label);
  const translate = useLocaleStore((state) => state.t);
  const [home, setHome] = useState<Awaited<ReturnType<typeof api.publicHome>> | null>(null);

  const load = useCallback(() => api.publicHome(language, token ?? undefined).then(setHome).catch(() => undefined), [language, token]);

  useTranslationsReady(load);

  useEffect(() => {
    load();
  }, [load]);

  const section = home?.sections?.find((item) => item.code === code);
  const posts = (home?.posts ?? []).filter((post) => post.homeSection === code || (code === "videos" && post.contentType === "VIDEO"));
  const files = (home?.media ?? []).filter((file) => {
    if (code === "gallery") return file.mimeType.startsWith("image/") && (!file.category || file.category === "Gallery");
    if (code === "documents") return !file.mimeType.startsWith("image/") && !file.mimeType.startsWith("video/");
    return false;
  });

  return (
    <Screen verbatim title={section ? label(section.originalTitle, section.title) : translate(titles[code ?? ""] || "GBTF")} onRefresh={load}>
      {posts.map((post) => (
        <Pressable key={post.id} onPress={() => router.push(`/posts/${post.id}` as never)} style={styles.item}>
          {youtubeIdFromMedia(post.mediaJson) ? <YoutubePlayer videoId={youtubeIdFromMedia(post.mediaJson)!} /> : <FeaturedSlider imageIds={post.featuredImages} />}
          <Text style={styles.title}>{post.title}</Text>
          <Text style={styles.body}>{post.body}</Text>
          <Text style={styles.meta}>{post.publishedAt?.slice(0, 10)}</Text>
        </Pressable>
      ))}
      {files.map((file) => (
        <Pressable
          key={file.id}
          onPress={() => (code === "gallery" ? router.push(`/gallery/${file.id}` as never) : Linking.openURL(`${API_URL}/files/${file.id}`))}
          style={styles.item}
        >
          {file.mimeType.startsWith("image/") ? <Image source={{ uri: `${API_URL}/files/${file.id}/thumb` }} style={styles.photo} /> : null}
          <Text style={styles.title}>{file.caption || file.title}</Text>
          <Text style={styles.meta}>
            {[file.isDemo && code === "documents" ? translate("Demonstration record") : null, file.publishedAt?.slice(0, 10)].filter(Boolean).join(" · ")}
          </Text>
        </Pressable>
      ))}
      {!posts.length && !files.length ? <Text>{translate("No public items in this section yet.")}</Text> : null}
      <View />
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: { backgroundColor: colors.white, borderRadius: 10, padding: spacing.md, borderWidth: 1, borderColor: colors.border, gap: 6 },
  title: { color: colors.text, fontWeight: "600" },
  body: { color: colors.muted, lineHeight: 20 },
  meta: { color: colors.muted, fontSize: 13 },
  photo: { width: "100%", height: 160, borderRadius: 10, backgroundColor: colors.border },
});
