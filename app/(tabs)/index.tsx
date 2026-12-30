import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, Linking, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { homeCards } from "../../src/content/catalog";
import { AppHeader } from "../../src/components/AppHeader";
import { FeaturedSlider } from "../../src/components/FeaturedSlider";
import { YoutubePlayer } from "../../src/components/YoutubePlayer";
import { youtubeIdFromMedia } from "../../src/lib/youtube";
import { API_URL, api } from "../../src/lib/api";
import { useAuthStore } from "../../src/store/auth";
import { useAppConfig } from "../../src/store/appConfig";
import { useLocaleStore } from "../../src/store/locale";
import { colors, spacing } from "../../src/theme";

const icons = {
  "Submit Report": "document-text",
  "Trainer's Details": "people",
  Requests: "airplane",
  "Doctrinal Stand": "book",
} as const;

type HomePayload = Awaited<ReturnType<typeof api.publicHome>>;
type HomePost = HomePayload["posts"][number];

const sectionTypes: Record<string, string[]> = {
  daily: ["POST"],
  news: ["NEWS"],
  announcements: ["ANNOUNCEMENT"],
  messages: ["MESSAGE"],
  videos: ["VIDEO"],
  articles: ["ARTICLE"],
  livestreams: ["LIVESTREAM"],
};

function formatDate(value?: string | null) {
  return value ? value.slice(0, 10) : "";
}

function excerpt(value: string) {
  return value.length > 160 ? `${value.slice(0, 157).trim()}...` : value;
}

export default function HomeScreen() {
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const config = useAppConfig((state) => state.config);
  const loadConfig = useAppConfig((state) => state.load);
  const language = useLocaleStore((state) => state.language);
  const rtl = useLocaleStore((state) => state.rtl);
  const translate = useLocaleStore((state) => state.t);
  const refreshLanguages = useLocaleStore((state) => state.refreshLanguages);
  const cards = config.menus.home?.length
    ? config.menus.home.map((item) => ({ title: item.originalLabel || item.label, href: item.href, icon: item.icon || "apps" }))
    : homeCards.map((card) => ({ title: card.title, href: card.href, icon: icons[card.title] }));
  const [pending, setPending] = useState<{ id: string; title: string; signerFirstName: string; signerLastName: string }[]>([]);
  const [home, setHome] = useState<HomePayload | null>(null);
  const [original, setOriginal] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [refreshing, setRefreshing] = useState(false);
  const searchRef = useRef<TextInput>(null);
  const params = useLocalSearchParams<{ search?: string }>();
  const canCountersign = Boolean(
    user?.roles.some((role) =>
      ["super_administrator", "africa_director", "regional_director", "national_coordinator"].includes(role),
    ),
  );

  const loadHome = useCallback(async () => {
    await Promise.all([
      loadConfig(token ?? undefined, language).catch(() => undefined),
      refreshLanguages().catch(() => undefined),
      api
        .publicHome(language, token ?? undefined)
        .then(setHome)
        .catch(() => undefined),
      token && canCountersign
        ? api
            .pendingContracts(token)
            .then((result) => setPending(result.contracts))
            .catch(() => undefined)
        : Promise.resolve(),
    ]);
  }, [token, canCountersign, loadConfig, language, refreshLanguages]);

  useFocusEffect(
    useCallback(() => {
      loadHome().catch(() => undefined);
    }, [loadHome]),
  );

  async function onRefresh() {
    setRefreshing(true);
    try {
      await loadHome();
    } finally {
      setRefreshing(false);
    }
  }

  const sections = useMemo(
    () => (home?.sections?.length ? [...home.sections].sort((a, b) => a.sortOrder - b.sortOrder) : []),
    [home],
  );
  const categories = useMemo(() => {
    const values = new Set<string>(["All"]);
    for (const post of home?.posts ?? []) if (post.originalCategory || post.category) values.add(post.originalCategory || post.category || "");
    for (const file of home?.media ?? []) if (file.category) values.add(file.category);
    return [...values];
  }, [home]);

  function matchesQuery(...values: Array<string | null | undefined>) {
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    return values.some((value) => String(value || "").toLowerCase().includes(needle));
  }

  function matchesCategory(value?: string | null) {
    return category === "All" || value === category;
  }

  function openMember(href: string) {
    if (!user) {
      router.push("/login");
      return;
    }
    router.push(href as never);
  }

  async function shareItem(title: string, body: string) {
    await Share.share({ title, message: `${title}\n\n${body}` });
  }

  function renderPost(post: HomePost) {
    const title = original ? post.originalTitle : post.title;
    const body = original ? post.originalBody : post.body;
    return (
      <View key={post.id} style={styles.item}>
        <FeaturedSlider imageIds={post.featuredImages} />
        {post.priority === "HIGH" ? <Text style={styles.priority}>{translate("High priority")}</Text> : null}
        <Text style={[styles.itemTitle, rtl && styles.rtl]}>{title}</Text>
        <Text style={[styles.meta, rtl && styles.rtl]}>
          {[post.category, post.authorName, formatDate(post.publishedAt)].filter(Boolean).join(" · ")}
        </Text>
        <Text style={[styles.itemBody, rtl && styles.rtl]}>{excerpt(body)}</Text>
        <View style={styles.actions}>
          <Pressable onPress={() => router.push(`/posts/${post.id}` as never)}>
            <Text style={styles.link}>{translate("Read More")}</Text>
          </Pressable>
          <Pressable onPress={() => shareItem(title, body)}>
            <Text style={styles.link}>{translate("Share")}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const welcome = (home?.posts ?? []).find((post) => post.title === "Welcome to the GBTF Digital Platform" || post.originalTitle === "Welcome to the GBTF Digital Platform");

  useEffect(() => {
    if (params.search !== "1") return;
    const timer = setTimeout(() => searchRef.current?.focus(), 250);
    return () => clearTimeout(timer);
  }, [params.search]);

  function focusSearch() {
    searchRef.current?.focus();
  }

  return (
    <View style={styles.brand}>
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <AppHeader onSearch={focusSearch} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.white} colors={[colors.primary]} />}
      >
        <View style={styles.hero}>
          <Image source={require("../../assets/gbtf-wordmark.jpg")} style={styles.wordmark} resizeMode="contain" />
        </View>
        <View style={styles.panel}>
          {welcome ? (
            <View style={styles.welcome}>
              <FeaturedSlider
                imageIds={
                  welcome.featuredImages?.length
                    ? welcome.featuredImages
                    : (home?.media ?? []).filter((file) => file.mimeType.startsWith("image/")).slice(0, 4).map((file) => file.id)
                }
              />
              <Text style={[styles.blockTitle, rtl && styles.rtl]}>{original ? welcome.originalTitle : welcome.title}</Text>
              <Text style={[styles.itemBody, rtl && styles.rtl]}>{original ? welcome.originalBody : welcome.body}</Text>
            </View>
          ) : null}
          <TextInput
            ref={searchRef}
            value={query}
            onChangeText={setQuery}
            placeholder={translate("Search public content")}
            style={styles.search}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
            {categories.map((item) => (
              <Pressable key={item} onPress={() => setCategory(item)} style={[styles.chip, category === item ? styles.chipOn : null]}>
                <Text style={[styles.chipText, category === item ? styles.chipTextOn : null]}>{translate(item)}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable onPress={() => setOriginal((value) => !value)}>
            <Text style={styles.link}>{original ? translate("translateMine") : translate("viewOriginal")}</Text>
          </Pressable>
          {sections
            .filter((section) => section.visible)
            .map((section) => {
              if (section.code === "member") {
                if (!user) return null;
                return (
                  <View key={section.code} style={styles.block}>
                    <Text style={[styles.blockTitle, rtl && styles.rtl]}>{translate(section.originalTitle || section.title)}</Text>
                    <View style={styles.grid}>
                      {cards.map((card) => (
                        <Pressable key={card.title} onPress={() => openMember(card.href)} style={styles.card}>
                          <View style={styles.iconWrap}>
                            <Ionicons name={(card.icon as never) || "apps"} size={22} color={colors.white} />
                          </View>
                          <Text style={styles.cardTitle}>{translate(card.title)}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                );
              }
              if (section.code === "gallery") {
                const files = (home?.media ?? []).filter(
                  (file) => file.mimeType.startsWith("image/") && (!file.category || file.category === "Gallery") && matchesCategory(file.category) && matchesQuery(file.title, file.caption),
                );
                if (!files.length) return null;
                return (
                  <View key={section.code} style={styles.block}>
                    <View style={styles.sectionHead}>
                      <Text style={[styles.blockTitle, rtl && styles.rtl]}>{translate(section.originalTitle || section.title)}</Text>
                      <Pressable onPress={() => router.push("/home-section/gallery" as never)}>
                        <Text style={styles.link}>{translate("View All")}</Text>
                      </Pressable>
                    </View>
                    {files.length ? (
                      files.map((file) => (
                        <Pressable key={file.id} onPress={() => router.push(`/gallery/${file.id}` as never)} style={styles.item}>
                          <Image source={{ uri: `${API_URL}/files/${file.id}/thumb` }} style={styles.photo} />
                          <Text style={[styles.itemTitle, rtl && styles.rtl]}>{original ? file.originalCaption || file.caption : file.caption || file.title}</Text>
                          <Text style={[styles.meta, rtl && styles.rtl]}>
                            {[file.isDemo ? translate("Demonstration photograph") : null, formatDate(file.publishedAt)].filter(Boolean).join(" · ")}
                          </Text>
                        </Pressable>
                      ))
                    ) : (
                      <Text style={styles.empty}>{translate("No public items in this section yet.")}</Text>
                    )}
                  </View>
                );
              }
              if (section.code === "documents") {
                const files = (home?.media ?? []).filter(
                  (file) =>
                    !file.mimeType.startsWith("image/") &&
                    !file.mimeType.startsWith("video/") &&
                    matchesCategory(file.category) &&
                    matchesQuery(file.title, file.caption),
                );
                if (!files.length) return null;
                return (
                  <View key={section.code} style={styles.block}>
                    <View style={styles.sectionHead}>
                      <Text style={[styles.blockTitle, rtl && styles.rtl]}>{translate(section.originalTitle || section.title)}</Text>
                      <Pressable onPress={() => router.push("/home-section/documents" as never)}>
                        <Text style={styles.link}>{translate("View All")}</Text>
                      </Pressable>
                    </View>
                    {files.length ? (
                      files.map((file) => (
                        <Pressable key={file.id} onPress={() => Linking.openURL(`${API_URL}/files/${file.id}`)} style={styles.item}>
                          <Text style={[styles.itemTitle, rtl && styles.rtl]}>{file.title}</Text>
                          <Text style={[styles.itemBody, rtl && styles.rtl]}>{file.caption}</Text>
                          <Text style={[styles.meta, rtl && styles.rtl]}>
                            {[file.isDemo ? translate("Demonstration record") : null, formatDate(file.publishedAt)].filter(Boolean).join(" · ")}
                          </Text>
                        </Pressable>
                      ))
                    ) : (
                      <Text style={styles.empty}>{translate("No public items in this section yet.")}</Text>
                    )}
                  </View>
                );
              }
              if (section.code === "videos") {
                const videos = (home?.posts ?? []).filter(
                  (post) =>
                    (post.homeSection === "videos" || post.contentType === "VIDEO") &&
                    matchesCategory(post.originalCategory || post.category) &&
                    matchesQuery(post.title, post.body, post.originalTitle),
                );
                if (!videos.length) return null;
                return (
                  <View key={section.code} style={styles.block}>
                    <View style={styles.sectionHead}>
                      <Text style={[styles.blockTitle, rtl && styles.rtl]}>{translate(section.originalTitle || section.title)}</Text>
                      <Pressable onPress={() => router.push("/home-section/videos" as never)}>
                        <Text style={styles.link}>{translate("View All")}</Text>
                      </Pressable>
                    </View>
                    {videos.length ? (
                      videos.map((post) => {
                        const youtubeId = youtubeIdFromMedia(post.mediaJson);
                        return (
                          <Pressable key={post.id} onPress={() => router.push(`/posts/${post.id}` as never)} style={styles.videoCard}>
                            {youtubeId ? <YoutubePlayer videoId={youtubeId} /> : <FeaturedSlider imageIds={post.featuredImages} />}
                            <Text style={[styles.itemTitle, rtl && styles.rtl]}>{original ? post.originalTitle : post.title}</Text>
                            <Text style={[styles.itemBody, rtl && styles.rtl]}>{original ? post.originalBody : post.body}</Text>
                          </Pressable>
                        );
                      })
                    ) : (
                      <Text style={styles.empty}>{translate("No public items in this section yet.")}</Text>
                    )}
                  </View>
                );
              }
              if (section.code === "conversations") {
                const conversations = (home?.conversations ?? []).filter((item) => matchesQuery(item.title, item.body));
                if (!conversations.length) return null;
                return (
                  <View key={section.code} style={styles.block}>
                    <Text style={[styles.blockTitle, rtl && styles.rtl]}>{translate(section.originalTitle || section.title)}</Text>
                    {conversations.map((item) => (
                      <Pressable key={item.id} onPress={() => router.push(`/conversation/${item.id}` as never)} style={styles.item}>
                        <Text style={[styles.itemTitle, rtl && styles.rtl]}>{original ? item.originalTitle : item.title}</Text>
                        <Text style={[styles.itemBody, rtl && styles.rtl]}>{item.body}</Text>
                      </Pressable>
                    ))}
                  </View>
                );
              }
              if (section.code === "website" || section.code === "resources") {
                const links = (home?.links ?? []).filter((item) => {
                  const websiteLink = /website/i.test(item.category || "");
                  if (section.code === "website" ? !websiteLink && item.category : websiteLink) return false;
                  return matchesQuery(item.title, item.description);
                });
                if (!links.length && section.code === "resources") return null;
                return (
                  <View key={section.code} style={styles.block}>
                    <Text style={[styles.blockTitle, rtl && styles.rtl]}>{translate(section.originalTitle || section.title)}</Text>
                    {section.code === "website"
                      ? links.map((item) => (
                          <Pressable
                            key={item.id}
                            onPress={() => (item.url ? Linking.openURL(item.url) : undefined)}
                            style={styles.websiteCard}
                          >
                            <View style={styles.websiteText}>
                              <Text style={[styles.itemTitle, rtl && styles.rtl]}>{original ? item.originalTitle || item.title : item.title}</Text>
                              <Text style={[styles.itemBody, rtl && styles.rtl]}>
                                {original ? item.originalDescription || item.description : item.description}
                              </Text>
                              {!item.url ? <Text style={styles.meta}>{translate("Website URL can be added by Super Admin.")}</Text> : null}
                            </View>
                            <Ionicons name="open-outline" size={20} color={colors.orange} />
                          </Pressable>
                        ))
                      : links.map((item) => (
                          <Pressable key={item.id} onPress={() => item.url && Linking.openURL(item.url)} style={styles.item}>
                            <Text style={[styles.itemTitle, rtl && styles.rtl]}>{item.title}</Text>
                          </Pressable>
                        ))}
                    {section.code === "website" && !links.length ? (
                      <Pressable onPress={() => Linking.openURL(home?.website || "https://gbtfinafrica.com")}>
                        <Text style={styles.link}>{translate("website")}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                );
              }
              if (section.code === "social") {
                return (
                  <View key={section.code} style={styles.block}>
                    <Text style={[styles.blockTitle, rtl && styles.rtl]}>{translate(section.originalTitle || section.title)}</Text>
                    {(home?.social ?? []).length ? (
                      home?.social.map((item) => (
                        <Pressable key={item.url} onPress={() => Linking.openURL(item.url)}>
                          <Text style={styles.link}>{item.title}</Text>
                        </Pressable>
                      ))
                    ) : (
                      <Text style={styles.empty}>{translate("Social links appear here when GBTF publishes them.")}</Text>
                    )}
                  </View>
                );
              }
              const types = sectionTypes[section.code] ?? [];
              const posts = (home?.posts ?? []).filter(
                (post) =>
                  (post.homeSection === section.code || types.includes(post.contentType)) &&
                  matchesCategory(post.originalCategory || post.category) &&
                  matchesQuery(post.title, post.body, post.originalTitle, post.category),
              );
              if (!posts.length) return null;
              return (
                <View key={section.code} style={styles.block}>
                  <View style={styles.sectionHead}>
                    <Text style={[styles.blockTitle, rtl && styles.rtl]}>{translate(section.originalTitle || section.title)}</Text>
                    <Pressable onPress={() => router.push(`/home-section/${section.code}` as never)}>
                      <Text style={styles.link}>{translate("View All")}</Text>
                    </Pressable>
                  </View>
                  {posts.length ? posts.map(renderPost) : <Text style={styles.empty}>{translate("No public items in this section yet.")}</Text>}
                </View>
              );
            })}
        </View>
        {pending.length ? (
          <View style={styles.pending}>
            <Text style={styles.pendingTitle}>{translate("Agreements waiting for your signature")}</Text>
            {pending.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => router.push({ pathname: "/contract-countersign", params: { id: item.id } })}
                style={styles.pendingItem}
              >
                <Text style={styles.pendingName}>
                  {item.signerFirstName} {item.signerLastName}
                </Text>
                <Text style={styles.pendingMeta}>{translate(item.title)} · {translate("Pending")}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {user ? (
          <Pressable onPress={() => router.push("/pages/menu")} style={styles.more}>
            <Text style={styles.moreText}>{translate("All GBTF pages")}</Text>
          </Pressable>
        ) : null}
        <View style={styles.footer}>
          <Image source={require("../../assets/gbtf-wordmark.jpg")} style={styles.footerLogo} resizeMode="contain" />
          <Pressable onPress={() => Linking.openURL(home?.website || "https://gbtfinafrica.com")}>
            <Text style={styles.footerLink}>{translate("website")}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  brand: { flex: 1, backgroundColor: colors.primary },
  safe: { flex: 1, backgroundColor: colors.primary },
  content: { paddingBottom: 32, backgroundColor: colors.background },
  hero: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: 56,
    alignItems: "center",
  },
  wordmark: { width: "100%", height: 148 },
  panel: {
    marginTop: -36,
    marginHorizontal: spacing.md,
    backgroundColor: colors.white,
    borderRadius: 20,
    padding: spacing.md,
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  welcome: { backgroundColor: "#F5F1FA", borderRadius: 16, padding: spacing.md, gap: 8 },
  search: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.white,
  },
  filters: { gap: 8, paddingVertical: 4 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text, fontWeight: "700" },
  chipTextOn: { color: colors.white },
  block: { gap: spacing.sm },
  blockTitle: { color: colors.text, fontWeight: "700", fontSize: 16 },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  card: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 18,
    alignItems: "center",
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  cardTitle: { color: colors.text, fontWeight: "700", textAlign: "center" },
  item: { backgroundColor: colors.background, borderRadius: 12, padding: spacing.md, gap: 6 },
  itemTitle: { color: colors.text, fontWeight: "700" },
  itemBody: { color: colors.muted, lineHeight: 20 },
  meta: { color: colors.muted, fontSize: 13 },
  priority: { color: colors.primary, fontWeight: "700", fontSize: 12 },
  actions: { flexDirection: "row", gap: 16, marginTop: 4 },
  photo: { width: "100%", height: 180, borderRadius: 12, backgroundColor: colors.border },
  videoCard: { backgroundColor: colors.background, borderRadius: 12, overflow: "hidden", gap: 8, paddingBottom: spacing.md },
  videoPlaceholder: { height: 160, backgroundColor: "#2A1840", alignItems: "center", justifyContent: "center", gap: 8 },
  videoLabel: { color: colors.white, fontWeight: "700" },
  websiteCard: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  websiteText: { flex: 1, gap: 6 },
  empty: { color: colors.muted },
  link: { color: colors.orange, fontWeight: "700" },
  signIn: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  signInText: { color: colors.white, fontWeight: "700" },
  more: { marginTop: spacing.lg, alignItems: "center" },
  moreText: { color: colors.orange, fontWeight: "700" },
  pending: { marginHorizontal: spacing.md, marginTop: spacing.lg, gap: spacing.sm },
  pendingTitle: { color: colors.text, fontWeight: "700", fontSize: 16 },
  pendingItem: {
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pendingName: { color: colors.text, fontWeight: "700" },
  pendingMeta: { color: colors.muted, marginTop: 4 },
  footer: { marginTop: spacing.lg, marginHorizontal: spacing.md, padding: spacing.lg, alignItems: "center", gap: 6 },
  footerLogo: { width: "100%", height: 92 },
  footerLink: { color: colors.orange, fontWeight: "700" },
  rtl: { writingDirection: "rtl", textAlign: "right" },
});
