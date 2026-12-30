import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { FeaturedSlider } from "../../src/components/FeaturedSlider";
import { api } from "../../src/lib/api";
import { useLocaleStore } from "../../src/store/locale";
import { colors, spacing } from "../../src/theme";

export default function UpdatesScreen() {
  const router = useRouter();
  const language = useLocaleStore((state) => state.language);
  const translate = useLocaleStore((state) => state.t);
  const [posts, setPosts] = useState<Awaited<ReturnType<typeof api.publicHome>>["posts"]>([]);

  const loadPosts = useCallback(() => {
    return api
      .publicHome(language)
      .then((home) =>
        setPosts(
          home.posts.filter((post) =>
            ["ANNOUNCEMENT", "NEWS", "POST", "MESSAGE", "ARTICLE"].includes(post.contentType),
          ),
        ),
      )
      .catch(() => undefined);
  }, [language]);

  useFocusEffect(
    useCallback(() => {
      loadPosts();
    }, [loadPosts]),
  );

  return (
    <Screen title="Updates" subtitle="Public GBTF announcements, news, and updates." onRefresh={loadPosts}>
      {posts.length ? (
        posts.map((post) => (
          <Pressable key={post.id} onPress={() => router.push(`/posts/${post.id}` as never)} style={styles.card}>
            <FeaturedSlider imageIds={post.featuredImages} />
            <Text style={styles.title}>{post.title}</Text>
            <Text style={styles.body}>{post.body.length > 180 ? `${post.body.slice(0, 177).trim()}...` : post.body}</Text>
            <Text style={styles.meta}>{[post.category, post.publishedAt?.slice(0, 10)].filter(Boolean).join(" · ")}</Text>
          </Pressable>
        ))
      ) : (
        <Text style={styles.meta}>{translate("No public items in this section yet.")}</Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 12, padding: spacing.md, borderWidth: 1, borderColor: colors.border, gap: 6 },
  title: { color: colors.text, fontWeight: "700" },
  body: { color: colors.muted, lineHeight: 20 },
  meta: { color: colors.muted, fontSize: 13 },
});
