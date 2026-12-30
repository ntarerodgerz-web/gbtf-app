import { useCallback, useEffect, useState } from "react";
import { Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { API_URL, api } from "../../src/lib/api";
import { useAuthStore } from "../../src/store/auth";
import { useLocaleStore, useTranslationsReady } from "../../src/store/locale";
import { colors } from "../../src/theme";

export default function GalleryPhotoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const token = useAuthStore((state) => state.accessToken);
  const language = useLocaleStore((state) => state.language);
  const translate = useLocaleStore((state) => state.t);
  const [photo, setPhoto] = useState<{ id: string; title: string; caption?: string | null; publishedAt?: string | null; isDemo?: boolean } | null>(null);
  const [full, setFull] = useState(false);

  const refreshData = useCallback(() => {
    return api
      .publicHome(language, token ?? undefined)
      .then((home) => setPhoto(home.media.find((item) => item.id === id) ?? null))
      .catch(() => undefined);
  }, [id, language, token]);

  useTranslationsReady(refreshData);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  if (!photo) {
    return (
      <Screen onRefresh={refreshData} title="Photographs">
        <Text>{translate("Loading...")}</Text>
      </Screen>
    );
  }

  return (
    <Screen verbatim onRefresh={refreshData}
      title={photo.caption || photo.title}
      subtitle={[photo.isDemo ? translate("Demonstration photograph") : null, photo.publishedAt?.slice(0, 10)].filter(Boolean).join(" · ")}
    >
      <Pressable onPress={() => setFull(true)}>
        <Image source={{ uri: `${API_URL}/files/${photo.id}` }} style={styles.preview} resizeMode="contain" />
      </Pressable>
      <Text style={styles.caption}>{photo.caption || photo.title}</Text>
      <Pressable onPress={() => setFull(true)}>
        <Text style={styles.link}>{translate("View full screen")}</Text>
      </Pressable>
      <Modal visible={full} animationType="fade" onRequestClose={() => setFull(false)}>
        <Pressable style={styles.fullScreen} onPress={() => setFull(false)}>
          <Image source={{ uri: `${API_URL}/files/${photo.id}` }} style={styles.full} resizeMode="contain" />
          <Text style={styles.fullClose}>{translate("Close full screen")}</Text>
        </Pressable>
      </Modal>
      <View />
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: { width: "100%", height: 240, borderRadius: 10, backgroundColor: colors.border },
  fullScreen: { flex: 1, backgroundColor: "#000", justifyContent: "center", alignItems: "center", padding: 16 },
  full: { width: "100%", height: "86%" },
  fullClose: { color: colors.white, fontWeight: "600", marginTop: 16 },
  caption: { color: colors.text, fontWeight: "600" },
  link: { color: colors.primary, fontWeight: "600" },
});
