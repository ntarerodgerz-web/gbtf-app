import { Platform, StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { youtubeEmbedUrl } from "../lib/youtube";
import { colors } from "../theme";

export function YoutubePlayer({ videoId }: { videoId: string }) {
  const uri = youtubeEmbedUrl(videoId);
  return (
    <View style={styles.wrap}>
      {Platform.OS === "web" ? (
        <iframe
          src={uri}
          title="GBTF video"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          style={{ borderWidth: 0, width: "100%", height: "100%" }}
        />
      ) : (
        <WebView
          source={{
            uri,
            headers: { Referer: "https://com.gbtf.app" },
          }}
          style={styles.video}
          allowsFullscreenVideo
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          javaScriptEnabled
          domStorageEnabled
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%", aspectRatio: 16 / 9, borderRadius: 10, overflow: "hidden", backgroundColor: colors.text },
  video: { flex: 1, backgroundColor: colors.text },
});
