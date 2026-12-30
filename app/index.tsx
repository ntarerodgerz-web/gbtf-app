import { Redirect } from "expo-router";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore } from "../src/store/locale";

export default function Index() {
  const ready = useAuthStore((state) => state.ready);
  const localeReady = useLocaleStore((state) => state.ready);
  if (!ready || !localeReady) return null;
  return <Redirect href="/(tabs)" />;
}
