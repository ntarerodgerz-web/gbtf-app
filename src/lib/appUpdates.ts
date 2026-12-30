import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";

const CHECK_EVERY_MS = 60_000;
const STARTUP_WINDOW_MS = 20_000;

// Reloading is only safe on the main tabs. Forms and the Create and Reports tabs may hold unsaved typing.
function safeToReload(route: string) {
  return route === "" || (route.startsWith("(tabs)") && route !== "(tabs)/create" && route !== "(tabs)/reports");
}

function webBundle(html: string) {
  return html.match(/_expo\/static\/js\/web\/[^"']+\.js/)?.[0] ?? "";
}

// Keeps the installed app and open web pages on the newest published version.
// Expo sessions already reload from the computer, so they skip this.
export function useAppUpdates(segments: readonly string[]) {
  const route = useRef("");
  const apply = useRef<() => void>(() => undefined);
  const current = segments.join("/");

  useEffect(() => {
    route.current = current;
    apply.current();
  }, [current]);

  useEffect(() => {
    if (__DEV__) return;
    const started = Date.now();
    let stopped = false;
    let checking = false;
    let checkedAt = 0;
    let mayReload = true;
    let reload: (() => void) | null = null;

    apply.current = () => {
      if (!reload || stopped || !safeToReload(route.current)) return;
      if (!mayReload && Date.now() - started > STARTUP_WINDOW_MS) return;
      const run = reload;
      reload = null;
      run();
    };

    async function findUpdate(): Promise<(() => void) | null> {
      if (Platform.OS === "web") {
        const loaded = webBundle(document.documentElement.innerHTML);
        const response = await fetch("/index.html", { cache: "no-store" });
        if (!response.ok) return null;
        const latest = webBundle(await response.text());
        return loaded && latest && latest !== loaded ? () => window.location.reload() : null;
      }
      const Updates = await import("expo-updates");
      if (!Updates.isEnabled) return null;
      const found = await Updates.checkForUpdateAsync();
      if (!found.isAvailable) return null;
      const fetched = await Updates.fetchUpdateAsync();
      return fetched.isNew ? () => void Updates.reloadAsync().catch(() => undefined) : null;
    }

    async function check() {
      if (checking || stopped) return;
      if (!reload && Date.now() - checkedAt >= CHECK_EVERY_MS) {
        checking = true;
        checkedAt = Date.now();
        try {
          reload = await findUpdate();
        } catch {
          // Offline or the update server is busy. The next check tries again.
        } finally {
          checking = false;
        }
      }
      apply.current();
      mayReload = false;
    }

    void check();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      mayReload = true;
      void check();
    });
    return () => {
      stopped = true;
      apply.current = () => undefined;
      subscription.remove();
    };
  }, []);
}
