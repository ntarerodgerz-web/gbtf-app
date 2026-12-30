import { useCallback, useEffect, useState } from "react";
import { Pressable, Share, StyleSheet, Text } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { FeaturedSlider } from "../../src/components/FeaturedSlider";
import { YoutubePlayer } from "../../src/components/YoutubePlayer";
import { youtubeIdFromMedia } from "../../src/lib/youtube";
import { api } from "../../src/lib/api";
import { useLocaleStore } from "../../src/store/locale";
import { colors } from "../../src/theme";

export default function PublicPostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const language = useLocaleStore((state) => state.language);
  const translate = useLocaleStore((state) => state.t);
  const rtl = useLocaleStore((state) => state.rtl);
  const [original, setOriginal] = useState(false);
  const [post, setPost] = useState<{
    title: string;
    body: string;
    originalTitle: string;
    originalBody: string;
    category?: string | null;
    authorName?: string | null;
    publishedAt?: string | null;
    featuredImages?: string[];
    mediaJson?: unknown;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshData = useCallback(() => {
    if (!id) return;
    return api
      .publicPost(id, language)
      .then((result) => setPost(result.post))
      .catch((err) => setError(err instanceof Error ? err.message : "This published page is not available."));
  }, [id, language]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  if (!post) {
    return (
      <Screen onRefresh={refreshData} title="GBTF">
        <Text>{error ? translate(error) : translate("Loading...")}</Text>
      </Screen>
    );
  }

  const title = original ? post.originalTitle : post.title;
  const body = original ? post.originalBody : post.body;

  return (
    <Screen onRefresh={refreshData} title={title} subtitle={[post.category, post.authorName, post.publishedAt?.slice(0, 10)].filter(Boolean).join(" · ")}>
      {youtubeIdFromMedia(post.mediaJson) ? <YoutubePlayer videoId={youtubeIdFromMedia(post.mediaJson)!} /> : <FeaturedSlider imageIds={post.featuredImages} />}
      <Pressable onPress={() => setOriginal((value) => !value)}>
        <Text style={styles.link}>{original ? translate("translateMine") : translate("viewOriginal")}</Text>
      </Pressable>
      <Text style={[styles.body, rtl && styles.rtl]}>{body}</Text>
      <Pressable onPress={() => Share.share({ title, message: `${title}\n\n${body}` })}>
        <Text style={styles.link}>{translate("Share")}</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { color: colors.text, lineHeight: 22 },
  link: { color: colors.orange, fontWeight: "700" },
  rtl: { writingDirection: "rtl", textAlign: "right" },
});
