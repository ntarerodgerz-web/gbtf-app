import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { WebView } from "react-native-webview";
import { Screen } from "../../src/components/Screen";
import { useLocaleStore } from "../../src/store/locale";
import { colors, spacing } from "../../src/theme";

export default function ResourcesScreen() {
  const router = useRouter();
  const translate = useLocaleStore((state) => state.t);
  return (
    <Screen title="Resources" subtitle="Watch the video below to learn how to use the app efficiently">
      <View style={styles.videoWrap}>
        <WebView
          source={{
            uri: "https://www.youtube.com/embed/7WKSlLbc28g?playsinline=1&rel=0",
            headers: { Referer: "https://com.gbtf.app" },
          }}
          style={styles.video}
          allowsFullscreenVideo
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          javaScriptEnabled
          domStorageEnabled
        />
      </View>
      <Pressable onPress={() => router.push("/pages/faq")} style={styles.tutorials}>
        <Text style={styles.buttonText}>{translate("Tutorials")}</Text>
      </Pressable>
      <Pressable onPress={() => router.push("/pages/contracts")} style={styles.contracts}>
        <Text style={styles.buttonText}>{translate("Contracts")}</Text>
      </Pressable>
      <Pressable onPress={() => router.push("/pages/menu")} style={styles.more}>
        <Text style={styles.moreText}>{translate("All GBTF pages")}</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  videoWrap: {
    height: 220,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  video: { flex: 1, backgroundColor: "#000" },
  tutorials: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  contracts: {
    backgroundColor: "#1D8FE1",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  buttonText: { color: colors.white, fontWeight: "700", fontSize: 16 },
  more: { alignItems: "center", paddingVertical: 8 },
  moreText: { color: colors.primary, fontWeight: "700" },
});
