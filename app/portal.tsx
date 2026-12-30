import { createElement, useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Linking, Platform, Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import type { WebViewNavigation } from "react-native-webview";
import { JOTFORM_APP_URL } from "../src/content/catalog";
import { useLocaleStore } from "../src/store/locale";

const STATUS_BAR_COLOR = "#FFFFFF";

const POPUP_PATCH = `
(function () {
  try {
    window.open = function (url) {
      if (url) window.location.assign(url);
      return null;
    };
    document.addEventListener('click', function (e) {
      var el = e.target;
      while (el && el.tagName !== 'A') el = el.parentElement;
      if (!el || !el.href) return;
      if (el.target === '_blank' || el.target === '_new') {
        e.preventDefault();
        window.location.assign(el.href);
      }
    }, true);
  } catch (e) {}
})();
true;
`;

function isAllowedUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host === "jotform.com" ||
      host.endsWith(".jotform.com") ||
      host.endsWith(".jotform.pro") ||
      host.endsWith(".jotformers.com") ||
      host === "gbtfinafrica.com" ||
      host.endsWith(".gbtfinafrica.com") ||
      host === "youtube.com" ||
      host.endsWith(".youtube.com") ||
      host === "youtu.be"
    );
  } catch {
    return false;
  }
}

export default function PortalScreen() {
  const params = useLocalSearchParams<{ url?: string }>();
  const translate = useLocaleStore((state) => state.t);
  const webRef = useRef<WebView>(null);
  const insets = useSafeAreaInsets();
  const [uri, setUri] = useState(params.url || JOTFORM_APP_URL);
  const [progress, setProgress] = useState(0);
  const [canGoBack, setCanGoBack] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const topInset =
    insets.top > 0 ? insets.top : Platform.OS === "android" ? (StatusBar.currentHeight ?? 24) : 0;

  const openUrl = useCallback((url: string) => {
    if (!isAllowedUrl(url)) return;
    setLoadError(null);
    setProgress(0);
    setUri(url);
  }, []);

  const retry = useCallback(() => {
    setLoadError(null);
    setProgress(0);
    webRef.current?.reload();
  }, []);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (canGoBack && webRef.current) {
        webRef.current.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [canGoBack]);

  return (
    <View style={styles.root}>
      <View style={[styles.statusBarFill, { height: topInset, backgroundColor: STATUS_BAR_COLOR }]} />
      <SafeAreaView style={styles.container} edges={["left", "right", "bottom"]}>
        <StatusBar barStyle="dark-content" backgroundColor={STATUS_BAR_COLOR} translucent={false} />
        {progress > 0 && progress < 1 ? (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.min(progress * 100, 100)}%` }]} />
          </View>
        ) : null}
        {Platform.OS === "web" ? (
          createElement("iframe", {
            src: uri,
            title: "GBTF portal",
            style: { flex: 1, width: "100%", height: "100%", border: "none", backgroundColor: "#FFFFFF" },
          })
        ) : (
        <WebView
          ref={webRef}
          pullToRefreshEnabled
          source={{ uri }}
          style={styles.webview}
          onLoadProgress={({ nativeEvent }) => setProgress(nativeEvent.progress)}
          onLoadStart={() => setLoadError(null)}
          onLoadEnd={() => setProgress(1)}
          onError={() => setLoadError("GBTF could not load. Check your internet connection, then try again.")}
          onHttpError={({ nativeEvent }) => {
            if (nativeEvent.statusCode >= 400) {
              setLoadError(`GBTF returned an error (${nativeEvent.statusCode}). Try again.`);
            }
          }}
          onNavigationStateChange={(nav: WebViewNavigation) => setCanGoBack(nav.canGoBack)}
          onOpenWindow={({ nativeEvent }) => {
            if (nativeEvent.targetUrl) openUrl(nativeEvent.targetUrl);
          }}
          onShouldStartLoadWithRequest={(request) => {
            if (request.url.startsWith("about:")) return true;
            return isAllowedUrl(request.url);
          }}
          injectedJavaScript={POPUP_PATCH}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          cacheEnabled
          cacheMode="LOAD_DEFAULT"
          setSupportMultipleWindows
          mixedContentMode="always"
          originWhitelist={["https://*", "http://*"]}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          androidLayerType="hardware"
          userAgent="Mozilla/5.0 (Linux; Android 10; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"
        />
        )}
        {Platform.OS === "web" ? (
          <Pressable onPress={() => Linking.openURL(uri)} style={styles.webOpen}>
            <Text style={styles.webOpenText}>{translate("Open this page in the browser")}</Text>
          </Pressable>
        ) : null}
        {loadError ? (
          <View style={styles.error}>
            <Text style={styles.errorTitle}>{translate("GBTF App")}</Text>
            <Text style={styles.errorText}>{translate(loadError)}</Text>
            <Pressable onPress={retry} style={styles.retry}>
              <Text style={styles.retryText}>{translate("Try again")}</Text>
            </Pressable>
          </View>
        ) : null}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: STATUS_BAR_COLOR },
  statusBarFill: { width: "100%" },
  container: { flex: 1, backgroundColor: "#FFFFFF" },
  webview: { flex: 1, backgroundColor: "#FFFFFF" },
  progressTrack: { height: 3, backgroundColor: "#F3E8FF" },
  progressFill: { height: 3, backgroundColor: "#FDC200" },
  error: {
    ...StyleSheet.absoluteFillObject,
    marginTop: 3,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
  },
  errorTitle: { fontSize: 22, fontWeight: "700", color: "#9111FF", marginBottom: 8 },
  errorText: { fontSize: 15, color: "#334155", textAlign: "center", marginBottom: 18 },
  retry: { backgroundColor: "#9111FF", borderRadius: 8, paddingHorizontal: 18, paddingVertical: 10 },
  retryText: { color: "#FFFFFF", fontWeight: "600" },
  webOpen: { padding: 12, alignItems: "center", backgroundColor: "#FFFFFF", borderTopWidth: 1, borderTopColor: "#E6DDF2" },
  webOpenText: { color: "#F3711D", fontWeight: "700" },
});
