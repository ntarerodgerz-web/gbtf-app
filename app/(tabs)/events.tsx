import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { FeaturedSlider } from "../../src/components/FeaturedSlider";
import { API_URL, api } from "../../src/lib/api";
import { useLocaleStore } from "../../src/store/locale";
import { colors, spacing } from "../../src/theme";
import { Image } from "react-native";

export default function EventsScreen() {
  const router = useRouter();
  const language = useLocaleStore((state) => state.language);
  const translate = useLocaleStore((state) => state.t);
  const [events, setEvents] = useState<Awaited<ReturnType<typeof api.publicEvents>>["events"]>([]);
  const [posts, setPosts] = useState<Awaited<ReturnType<typeof api.publicHome>>["posts"]>([]);

  const loadEvents = useCallback(() => {
    return Promise.all([
      api.publicEvents(language).then((result) => setEvents(result.events)).catch(() => undefined),
      api
        .publicHome(language)
        .then((home) => setPosts(home.posts.filter((post) => post.contentType === "LIVESTREAM" || post.homeSection === "livestreams")))
        .catch(() => undefined),
    ]);
  }, [language]);

  useFocusEffect(
    useCallback(() => {
      loadEvents();
    }, [loadEvents]),
  );

  return (
    <Screen title="Events" subtitle="Published GBTF events and livestreams." onRefresh={loadEvents}>
      {events.map((event) => (
        <Pressable key={event.id} style={styles.card}>
          {event.imageFileId ? <Image source={{ uri: `${API_URL}/files/${event.imageFileId}/thumb` }} style={styles.image} /> : null}
          <Text style={styles.title}>{event.title}</Text>
          <Text style={styles.meta}>{[event.eventType, event.startsAt?.slice(0, 10), event.location].filter(Boolean).join(" · ")}</Text>
          {event.note ? <Text style={styles.body}>{event.note}</Text> : null}
        </Pressable>
      ))}
      {posts.map((post) => (
        <Pressable key={post.id} onPress={() => router.push(`/posts/${post.id}` as never)} style={styles.card}>
          <FeaturedSlider imageIds={post.featuredImages} />
          <Text style={styles.title}>{post.title}</Text>
          <Text style={styles.body}>{post.body}</Text>
          <Text style={styles.meta}>{post.publishedAt?.slice(0, 10)}</Text>
        </Pressable>
      ))}
      {!events.length && !posts.length ? <Text style={styles.meta}>{translate("No public items in this section yet.")}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 12, padding: spacing.md, borderWidth: 1, borderColor: colors.border, gap: 6 },
  image: { width: "100%", height: 160, borderRadius: 12, backgroundColor: colors.border },
  title: { color: colors.text, fontWeight: "700" },
  body: { color: colors.muted, lineHeight: 20 },
  meta: { color: colors.muted, fontSize: 13 },
});
