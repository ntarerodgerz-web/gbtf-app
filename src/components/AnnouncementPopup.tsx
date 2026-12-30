import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, AppState, Image, Modal, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { API_URL, api, type PopupAnnouncement } from "../lib/api";
import { readCache, writeCache } from "../lib/cache";
import { onAnnouncementPush, playAnnouncementTone } from "../lib/push";
import { useAuthStore } from "../store/auth";
import { useLocaleStore, useTranslationsReady } from "../store/locale";
import { colors } from "../theme";
import { Button, useDirection } from "./ReviewUi";

const SEEN_KEY = "announcements-seen";
const CHECK_EVERY_MS = 90_000;

let seen: Set<string> | null = null;
async function seenIds() {
  seen ??= new Set((await readCache<string[]>(SEEN_KEY)) ?? []);
  return seen;
}

export async function rememberAnnouncement(id: string) {
  const ids = await seenIds();
  if (!ids.has(id)) {
    ids.add(id);
    await writeCache(SEEN_KEY, [...ids].slice(-100));
  }
  const token = useAuthStore.getState().accessToken;
  if (token) api.announcementSeen(token, id).catch(() => undefined);
}

function Poster({ images, height }: { images: string[]; height: number }) {
  const [index, setIndex] = useState(0);
  const [broken, setBroken] = useState<string[]>([]);
  const usable = images.filter((id) => !broken.includes(id));
  const count = usable.length;
  useEffect(() => {
    if (count < 2) return;
    const timer = setInterval(() => setIndex((value) => value + 1), 4000);
    return () => clearInterval(timer);
  }, [count]);
  if (!count) {
    return (
      <View style={[styles.plain, { height: Math.min(height, 130) }]}>
        <View style={styles.megaphone}>
          <Ionicons name="megaphone" size={38} color={colors.primary} />
        </View>
      </View>
    );
  }
  const current = index % count;
  return (
    <View style={{ height, backgroundColor: colors.primaryDark }}>
      <Image source={{ uri: `${API_URL}/files/${usable[current]}` }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setBroken((list) => [...list, usable[current]])} />
      {count > 1 ? (
        <View style={styles.dots}>
          {usable.map((id, at) => (
            <View key={id} style={[styles.dot, at === current && styles.dotOn]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

// Shows each new announcement once, over the main tabs.
export function AnnouncementPopup({ allowed }: { allowed: boolean }) {
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const language = useLocaleStore((state) => state.language);
  const translate = useLocaleStore((state) => state.t);
  const rtl = useLocaleStore((state) => state.rtl);
  const direction = useDirection();
  const { width, height } = useWindowDimensions();
  const [queue, setQueue] = useState<PopupAnnouncement[]>([]);
  const scale = useRef(new Animated.Value(0.85)).current;
  const turn = useRef(0);

  const check = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const [result, ids] = await Promise.all([api.popupAnnouncements(language, useAuthStore.getState().accessToken ?? undefined), seenIds()]);
      if (mine !== turn.current) return;
      setQueue(result.announcements.filter((item) => !ids.has(item.id)));
    } catch {
      // Try again at the next check.
    }
  }, [language]);

  useTranslationsReady(check);

  useEffect(() => {
    setQueue([]);
    void check();
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void check();
    }, CHECK_EVERY_MS);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    const stop = onAnnouncementPush(() => void check());
    return () => {
      turn.current += 1;
      clearInterval(timer);
      subscription.remove();
      stop();
    };
  }, [check, userId]);

  // Opening an announcement from a notification counts as seeing it.
  useEffect(() => {
    if (allowed && seen) setQueue((list) => (list.some((item) => seen!.has(item.id)) ? list.filter((item) => !seen!.has(item.id)) : list));
  }, [allowed]);

  const item = allowed ? queue[0] : undefined;
  const shown = item?.id;
  const first = useRef(true);

  useEffect(() => {
    if (!item) return;
    scale.setValue(0.85);
    Animated.spring(scale, { toValue: 1, friction: 7, tension: 80, useNativeDriver: Platform.OS !== "web" }).start();
    if (!first.current) return;
    first.current = false;
    const sound = async () => {
      if (token) {
        const prefs = await api.notificationPreferences(token).catch(() => null);
        if (prefs && (!prefs.push || prefs.announcements === false)) return;
      }
      await playAnnouncementTone(item);
    };
    void sound();
  }, [shown]);

  if (!item) return null;

  const dismiss = () => {
    void rememberAnnouncement(item.id);
    if (queue.length === 1) first.current = true;
    setQueue((list) => list.filter((other) => other.id !== item.id));
  };
  const open = () => {
    dismiss();
    router.push(`/posts/${item.id}` as never);
  };

  const cardWidth = Math.min(width - 40, 400);
  const posterHeight = Math.round(Math.min(cardWidth * 0.75, height * 0.36));

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={dismiss}>
      <View style={styles.backdrop}>
        <Animated.View style={[styles.frame, { width: cardWidth, transform: [{ scale }] }]} accessibilityViewIsModal>
          <Pressable onPress={dismiss} hitSlop={10} accessibilityRole="button" accessibilityLabel={translate("Close")} style={[styles.close, rtl && styles.closeLeft]}>
            <Ionicons name="close" size={22} color={colors.white} />
          </Pressable>
          <View style={styles.card}>
            <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={item.title}>
              <Poster key={item.id} images={item.images} height={posterHeight} />
              <View style={[styles.tag, rtl && styles.tagRight]}>
                <Ionicons name="megaphone" size={13} color={colors.text} />
                <Text style={styles.tagText} numberOfLines={1}>
                  {item.category || translate("Announcement")}
                </Text>
              </View>
            </Pressable>
            <View style={styles.content}>
              <Text style={[styles.title, direction]} numberOfLines={3} accessibilityRole="header">
                {item.title}
              </Text>
              <Text style={[styles.body, direction]} numberOfLines={height < 640 ? 3 : 5}>
                {item.body.replace(/\s*\n\s*/g, " ")}
              </Text>
              <Text style={[styles.meta, direction]} numberOfLines={1}>
                {[item.authorName, item.publishedAt?.slice(0, 10)].filter(Boolean).join(" · ")}
              </Text>
              <Button title="Read More" icon={rtl ? "arrow-back" : "arrow-forward"} onPress={open} />
              <Pressable onPress={dismiss} accessibilityRole="button" style={styles.later}>
                <Text style={styles.laterText}>{queue.length > 1 ? `${translate("Next announcement")} (${queue.length - 1})` : translate("Not now")}</Text>
              </Pressable>
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(20, 8, 36, 0.72)", alignItems: "center", justifyContent: "center", padding: 20 },
  frame: { gap: 12 },
  close: { alignSelf: "flex-end", width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: colors.white, backgroundColor: "rgba(0,0,0,0.35)", alignItems: "center", justifyContent: "center" },
  closeLeft: { alignSelf: "flex-start" },
  card: { backgroundColor: colors.white, borderRadius: 20, overflow: "hidden", borderBottomWidth: 5, borderBottomColor: colors.gold },
  plain: { backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  megaphone: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
  dots: { position: "absolute", bottom: 10, left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.55)" },
  dotOn: { width: 18, backgroundColor: colors.white },
  tag: { position: "absolute", top: 12, left: 12, maxWidth: "85%", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.gold, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  tagRight: { left: undefined, right: 12, flexDirection: "row-reverse" },
  tagText: { color: colors.text, fontSize: 12, fontWeight: "700", flexShrink: 1 },
  content: { padding: 20, paddingBottom: 10, gap: 10 },
  title: { color: colors.text, fontSize: 21, lineHeight: 27, fontWeight: "700" },
  body: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  meta: { color: colors.subtle, fontSize: 12, marginBottom: 4 },
  later: { alignItems: "center", paddingVertical: 8 },
  laterText: { color: colors.muted, fontWeight: "600", fontSize: 14 },
});
