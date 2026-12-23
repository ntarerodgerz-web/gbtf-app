import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import type { WebViewNavigation } from 'react-native-webview';

const FORM_URL = 'https://app.jotform.com/242156829331558';
const STATUS_BAR_COLOR = '#FFFFFF';

/** Force JotForm menu links and window.open() to stay in the same WebView. */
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
      host === 'jotform.com' ||
      host.endsWith('.jotform.com') ||
      host.endsWith('.jotform.pro') ||
      host.endsWith('.jotformers.com')
    );
  } catch {
    return false;
  }
}

function AppContent() {
  const webRef = useRef<WebView>(null);
  const insets = useSafeAreaInsets();
  const [uri, setUri] = useState(FORM_URL);
  const [progress, setProgress] = useState(0);
  const [canGoBack, setCanGoBack] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const topInset =
    insets.top > 0 ? insets.top : Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 0;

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
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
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
      <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
        <StatusBar barStyle="dark-content" backgroundColor={STATUS_BAR_COLOR} translucent={false} />
        {progress > 0 && progress < 1 ? (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.min(progress * 100, 100)}%` }]} />
          </View>
        ) : null}
        <WebView
          ref={webRef}
          source={{ uri }}
          style={styles.webview}
          onLoadProgress={({ nativeEvent }) => setProgress(nativeEvent.progress)}
          onLoadStart={() => setLoadError(null)}
          onLoadEnd={() => setProgress(1)}
          onError={() => setLoadError('GBTF could not load. Check your internet connection, then try again.')}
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
            if (request.url.startsWith('about:')) return true;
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
          originWhitelist={['https://*', 'http://*']}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          androidLayerType="hardware"
          userAgent="Mozilla/5.0 (Linux; Android 10; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"
        />
        {loadError ? (
          <View style={styles.error}>
            <Text style={styles.errorTitle}>GBTF App</Text>
            <Text style={styles.errorText}>{loadError}</Text>
            <Pressable onPress={retry} style={styles.retry}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : null}
      </SafeAreaView>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: STATUS_BAR_COLOR,
  },
  statusBarFill: {
    width: '100%',
  },
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  webview: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  progressTrack: {
    height: 3,
    backgroundColor: '#E9D5FF',
  },
  progressFill: {
    height: 3,
    backgroundColor: '#F59E0B',
  },
  error: {
    ...StyleSheet.absoluteFillObject,
    marginTop: 3,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  errorTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#6D28D9',
    marginBottom: 8,
  },
  errorText: {
    fontSize: 15,
    color: '#334155',
    textAlign: 'center',
    marginBottom: 18,
  },
  retry: {
    backgroundColor: '#6D28D9',
    borderRadius: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  retryText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
});
