import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Linking, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { homeCards } from "../../src/content/catalog";
import { AppHeader } from "../../src/components/AppHeader";
import { CardButton, ListGroup } from "../../src/components/CardButton";
import { Button, Empty, ui } from "../../src/components/ReviewUi";
import { Dashboard, dashboardOnProfile, DemoBanner, PendingAgreements } from "../../src/components/Dashboard";
import { useDemoAccounts } from "../../src/components/DemoAccounts";
import { FeaturedSlider } from "../../src/components/FeaturedSlider";
import { YoutubePlayer } from "../../src/components/YoutubePlayer";
import { youtubeIdFromMedia } from "../../src/lib/youtube";
import { API_URL, api, type Dashboard as DashboardData } from "../../src/lib/api";
import { useAuthStore } from "../../src/store/auth";
import { useAppConfig } from "../../src/store/appConfig";
import { useLocaleStore, useTranslationsReady } from "../../src/store/locale";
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
  const label = useLocaleStore((state) => state.label);
  const demoAccounts = useDemoAccounts();
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const latest = useRef(0);
  const cards = config.menus.home?.length
    ? config.menus.home.map((item) => ({ title: item.originalLabel || item.label, shown: label(item.originalLabel, item.label), href: item.href, icon: item.icon || "apps" }))
    : homeCards.map((card) => ({ title: card.title as string, shown: translate(card.title), href: card.href as string, icon: icons[card.title] as string }));
  const [pending, setPending] = useState<{ id: string; title: string; signerFirstName: string; signerLastName: string }[]>([]);
  const [home, setHome] = useState<HomePayload | null>(null);
  const [original, setOriginal] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [refreshing, setRefreshing] = useState(false);
  const [searching, setSearching] = useState(false);
  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const searchRef = useRef<TextInput>(null);
  const scroller = useRef<ScrollView>(null);
  const params = useLocalSearchParams<{ search?: string }>();
  const canCountersign = Boolean(
    user?.roles.some((role) =>
      ["super_administrator", "africa_director", "regional_director", "national_coordinator"].includes(role),
    ),
  );

  const userId = user?.id;
  const moved = dashboardOnProfile(user);
  useEffect(() => {
    setDashboard(null);
    setLoadingDashboard(true);
    setPending([]);
  }, [userId]);

  const loadContent = useCallback(async () => {
    const turn = ++latest.current;
    const result = await api.publicHome(language, token ?? undefined).catch(() => null);
    if (result && turn === latest.current) setHome(result);
  }, [language, token]);
  useTranslationsReady(loadContent);

  const loadHome = useCallback(async () => {
    const current = () => useAuthStore.getState().user?.id === userId;
    await Promise.all([
      loadConfig(token ?? undefined, language).catch(() => undefined),
      refreshLanguages().catch(() => undefined),
      loadContent(),
      token && !moved
        ? api
            .dashboard(token)
            .then((result) => current() && setDashboard(result))
            .catch(() => undefined)
            .finally(() => current() && setLoadingDashboard(false))
        : Promise.resolve(),
      token && canCountersign && !moved
        ? api
            .pendingContracts(token)
            .then((result) => current() && setPending(result.contracts))
            .catch(() => undefined)
        : Promise.resolve(),
    ]);
  }, [token, userId, moved, canCountersign, loadConfig, loadContent, language, refreshLanguages]);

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
    const values = new Map<string, string | null>([["All", null]]);
    for (const post of home?.posts ?? []) if (post.originalCategory || post.category) values.set(post.originalCategory || post.category || "", post.category ?? null);
    for (const file of home?.media ?? []) if (file.category && !values.has(file.category)) values.set(file.category, null);
    return [...values];
  }, [home]);
  const sectionTitle = (section: { title: string; originalTitle?: string }) => (original ? section.originalTitle || section.title : label(section.originalTitle, section.title));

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
    const open = () => router.push(`/posts/${post.id}` as never);
    return (
      <View key={post.id} style={styles.item}>
        <FeaturedSlider imageIds={post.featuredImages} />
        {post.priority === "HIGH" ? <Text style={[styles.priority, rtl && styles.rtl]}>{translate("High priority")}</Text> : null}
        <Text style={[styles.itemTitle, rtl && styles.rtl]}>{title}</Text>
        <Text style={[styles.meta, rtl && styles.rtl]}>
          {[original ? post.originalCategory || post.category : post.category, post.authorName, formatDate(post.publishedAt)].filter(Boolean).join(" · ")}
        </Text>
        <Text style={[styles.itemBody, rtl && styles.rtl]}>{excerpt(body)}</Text>
        <View style={[styles.actions, rtl && styles.reverse]}>
          <Pressable onPress={open} hitSlop={8} accessibilityRole="button">
            <Text style={styles.link}>{translate("Read More")}</Text>
          </Pressable>
          <Pressable onPress={() => shareItem(title, body)} hitSlop={8} style={styles.share} accessibilityRole="button">
            <Ionicons name="share-social-outline" size={16} color={colors.muted} />
            <Text style={styles.shareText}>{translate("Share")}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  function sectionHead(section: { code: string; title: string; originalTitle?: string }, all = true) {
    return (
      <View style={[styles.sectionHead, rtl && styles.reverse]}>
        <Text style={[styles.blockTitle, rtl && styles.rtl]}>{sectionTitle(section)}</Text>
        {all ? (
          <Pressable onPress={() => router.push(`/home-section/${section.code}` as never)} hitSlop={8} accessibilityRole="button">
            <Text style={styles.link}>{translate("View All")}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  const external = <Ionicons name="open-outline" size={17} color={colors.subtle} />;
  const welcome = (home?.posts ?? []).find((post) => post.title === "Welcome to the GBTF Digital Platform" || post.originalTitle === "Welcome to the GBTF Digital Platform");

  function focusSearch() {
    setSearching(true);
    scroller.current?.scrollTo({ y: 0, animated: true });
    setTimeout(() => searchRef.current?.focus(), 250);
  }

  function closeSearch() {
    setSearching(false);
    setQuery("");
    setCategory("All");
  }

  useEffect(() => {
    if (params.search !== "1") return;
    focusSearch();
    router.setParams({ search: undefined });
  }, [params.search]);

  const agreements = <PendingAgreements items={pending} />;

  const filtering = searching && (Boolean(query.trim()) || category !== "All");
  const blocks = sections
    .filter((section) => section.visible)
    .map((section) => {
      if (section.code === "member") {
        if (!user || filtering) return null;
        // The dashboard already offers these services to the roles that can use them.
        const shown = dashboard || moved ? cards.filter((card) => !/report|trainer-form|travel-form|faith-form/.test(card.href)) : cards;
        if (!shown.length) return null;
        return (
          <View key={section.code} style={styles.block}>
            {sectionHead(section, false)}
            <ListGroup>
              {shown.map((card) => (
                <CardButton key={card.title} verbatim icon={card.icon || "apps"} title={card.shown} onPress={() => openMember(card.href)} />
              ))}
            </ListGroup>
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
            {sectionHead(section)}
            <View style={styles.gallery}>
              {files.map((file) => (
                <Pressable key={file.id} onPress={() => router.push(`/gallery/${file.id}` as never)} style={styles.galleryItem} accessibilityRole="button">
                  <Image source={{ uri: `${API_URL}/files/${file.id}/thumb` }} style={styles.photo} />
                  <Text style={[styles.caption, rtl && styles.rtl]} numberOfLines={2}>
                    {original ? file.originalCaption || file.caption || file.title : file.caption || file.title}
                  </Text>
                  <Text style={[styles.meta, rtl && styles.rtl]} numberOfLines={1}>
                    {[file.isDemo ? translate("Demonstration photograph") : null, formatDate(file.publishedAt)].filter(Boolean).join(" · ")}
                  </Text>
                </Pressable>
              ))}
            </View>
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
            {sectionHead(section)}
            <ListGroup>
              {files.map((file) => (
                <CardButton
                  key={file.id}
                  verbatim
                  icon="document-outline"
                  title={file.title}
                  subtitle={[original ? file.originalCaption || file.caption : file.caption, file.isDemo ? translate("Demonstration record") : null, formatDate(file.publishedAt)]
                    .filter(Boolean)
                    .join(" · ")}
                  onPress={() => Linking.openURL(`${API_URL}/files/${file.id}`)}
                />
              ))}
            </ListGroup>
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
            {sectionHead(section)}
            {videos.map((post) => {
              const youtubeId = youtubeIdFromMedia(post.mediaJson);
              return (
                <Pressable key={post.id} onPress={() => router.push(`/posts/${post.id}` as never)} style={styles.item}>
                  {youtubeId ? <YoutubePlayer videoId={youtubeId} /> : <FeaturedSlider imageIds={post.featuredImages} />}
                  <Text style={[styles.itemTitle, rtl && styles.rtl]}>{original ? post.originalTitle : post.title}</Text>
                  <Text style={[styles.itemBody, rtl && styles.rtl]}>{original ? post.originalBody : post.body}</Text>
                </Pressable>
              );
            })}
          </View>
        );
      }
      if (section.code === "conversations") {
        const conversations = (home?.conversations ?? []).filter((item) => matchesQuery(item.title, item.body));
        if (!conversations.length) return null;
        return (
          <View key={section.code} style={styles.block}>
            {sectionHead(section, false)}
            <ListGroup>
              {conversations.map((item) => (
                <CardButton
                  key={item.id}
                  verbatim
                  icon="chatbubbles-outline"
                  title={(original ? item.originalTitle : item.title) || item.title}
                  subtitle={(original ? item.originalBody || item.body : item.body) || undefined}
                  onPress={() => router.push(`/conversation/${item.id}` as never)}
                />
              ))}
            </ListGroup>
          </View>
        );
      }
      if (section.code === "website" || section.code === "resources") {
        const links = (home?.links ?? []).filter((item) => {
          const group = item.originalCategory ?? item.category ?? "";
          const websiteLink = /website/i.test(group);
          if (section.code === "website" ? !websiteLink && group : websiteLink) return false;
          return matchesQuery(item.title, item.description);
        });
        if (!links.length && (section.code === "resources" || filtering)) return null;
        return (
          <View key={section.code} style={styles.block}>
            {sectionHead(section, false)}
            <ListGroup>
              {links.map((item) => (
                <CardButton
                  key={item.id}
                  verbatim
                  icon={section.code === "website" ? "globe-outline" : "link-outline"}
                  title={(original ? item.originalTitle || item.title : item.title) || item.title}
                  subtitle={
                    section.code === "website"
                      ? [(original ? item.originalDescription || item.description : item.description), item.url ? "" : translate("Website URL can be added by Super Admin.")]
                          .filter(Boolean)
                          .join(" ") || undefined
                      : undefined
                  }
                  right={external}
                  onPress={item.url ? () => Linking.openURL(item.url!) : undefined}
                />
              ))}
              {section.code === "website" && !links.length ? (
                <CardButton icon="globe-outline" title="website" right={external} onPress={() => Linking.openURL(home?.website || "https://gbtfinafrica.com")} />
              ) : null}
            </ListGroup>
          </View>
        );
      }
      if (section.code === "social") {
        if (!home?.social?.length || filtering) return null;
        return (
          <View key={section.code} style={styles.block}>
            {sectionHead(section, false)}
            <ListGroup>
              {home.social.map((item) => (
                <CardButton
                  key={item.url}
                  verbatim
                  icon="share-social-outline"
                  title={(original ? item.originalTitle || item.title : item.title) || item.title}
                  right={external}
                  onPress={() => Linking.openURL(item.url)}
                />
              ))}
            </ListGroup>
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
          {sectionHead(section)}
          {posts.map(renderPost)}
        </View>
      );
    })
    .filter(Boolean);

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <AppHeader onSearch={searching ? closeSearch : focusSearch} />
      {searching ? (
        <View style={styles.searchBar}>
          <View style={styles.searchRow}>
            <View style={[ui.search, styles.flex]}>
              <Ionicons name="search-outline" size={18} color={colors.subtle} />
              <TextInput
                ref={searchRef}
                value={query}
                onChangeText={setQuery}
                placeholder={translate("Search public content")}
                placeholderTextColor={colors.subtle}
                returnKeyType="search"
                style={[ui.searchInput, rtl && styles.rtl]}
              />
            </View>
            <Pressable onPress={closeSearch} hitSlop={8} accessibilityRole="button" accessibilityLabel={translate("Close")}>
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>
          {categories.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.filters}>
              {categories.map(([item, shown]) => (
                <Pressable key={item} onPress={() => setCategory(item)} style={[ui.chip, category === item ? ui.chipOn : null]}>
                  <Text style={[ui.chipText, category === item ? ui.chipTextOn : null]}>{original ? item : label(item, shown)}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
        </View>
      ) : null}
      <ScrollView
        ref={scroller}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
      >
        {(!user || moved) && !filtering ? (
          <View style={styles.hero}>
            <Image source={require("../../assets/gbtf-wordmark.jpg")} style={styles.wordmark} resizeMode="contain" accessibilityLabel="Global Baptist Training Foundation" />
          </View>
        ) : null}
        <View style={styles.panel}>
          {filtering ? null : moved ? (
            user?.isDemo ? <DemoBanner /> : null
          ) : user ? (
            dashboard ? (
              <Dashboard key={user.id} data={dashboard} onRefresh={loadHome}>
                {agreements}
              </Dashboard>
            ) : (
              <>
                {loadingDashboard ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : null}
                {agreements}
              </>
            )
          ) : (
            <View style={styles.block}>
              <Button title="Sign in" onPress={() => router.push("/login")} />
              {demoAccounts?.length ? <Button title="Try a demo account" tone="secondary" onPress={() => router.push("/demo" as never)} /> : null}
            </View>
          )}
          {welcome && !filtering ? (
            <View style={styles.item}>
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
          {language !== "en" ? (
            <Pressable onPress={() => setOriginal((value) => !value)} style={[styles.share, rtl && styles.reverse]} accessibilityRole="button">
              <Ionicons name="language-outline" size={16} color={colors.primary} />
              <Text style={styles.link}>{original ? translate("translateMine") : translate("viewOriginal")}</Text>
            </Pressable>
          ) : null}
          {blocks}
          {filtering && !blocks.length ? <Empty icon="search-outline" text="No results found." /> : null}
          {user && !filtering ? <CardButton icon="grid-outline" title="All GBTF pages" onPress={() => router.push("/pages/menu")} /> : null}
          {filtering ? null : (
            <View style={styles.footer}>
              <Text style={styles.footerName}>Global Baptist Training Foundation</Text>
              <Text style={styles.meta}>{translate("Taking Biblical Education to Nationals")}</Text>
              <Pressable onPress={() => Linking.openURL(home?.website || "https://gbtfinafrica.com")} hitSlop={8}>
                <Text style={styles.link}>{translate("website")}</Text>
              </Pressable>
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.primary },
  flex: { flex: 1 },
  scroll: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1 },
  hero: { backgroundColor: colors.primary, alignItems: "center", paddingHorizontal: spacing.lg, paddingBottom: 20, paddingTop: 8 },
  wordmark: { width: "100%", maxWidth: 300, height: 100, borderRadius: 10 },
  panel: { width: "100%", maxWidth: 720, alignSelf: "center", padding: spacing.md, paddingTop: 20, paddingBottom: 32, gap: 24 },
  loading: { paddingVertical: 32 },
  searchBar: { backgroundColor: colors.white, padding: 12, gap: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  filters: { gap: 8 },
  block: { gap: 10 },
  blockTitle: { color: colors.text, fontWeight: "600", fontSize: 16, flexShrink: 1 },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  item: { backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: 8 },
  itemTitle: { color: colors.text, fontWeight: "600", fontSize: 15, lineHeight: 21 },
  itemBody: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  meta: { color: colors.muted, fontSize: 12.5, lineHeight: 18 },
  priority: { color: colors.danger, fontWeight: "600", fontSize: 12 },
  actions: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  share: { flexDirection: "row", alignItems: "center", gap: 6 },
  shareText: { color: colors.muted, fontWeight: "500", fontSize: 14 },
  gallery: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 14 },
  galleryItem: { width: "48.5%", gap: 4 },
  photo: { width: "100%", aspectRatio: 4 / 3, borderRadius: 10, backgroundColor: colors.border, marginBottom: 4 },
  caption: { color: colors.text, fontWeight: "500", fontSize: 14, lineHeight: 19 },
  link: { color: colors.primary, fontWeight: "600", fontSize: 14 },
  footer: { alignItems: "center", gap: 6, paddingTop: 8 },
  footerName: { color: colors.text, fontWeight: "600", fontSize: 14, textAlign: "center" },
  reverse: { flexDirection: "row-reverse" },
  rtl: { writingDirection: "rtl", textAlign: "right" },
});
