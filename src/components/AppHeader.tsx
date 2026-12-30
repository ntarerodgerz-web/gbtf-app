import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LanguageSelector } from "./LanguageSelector";
import { useLocaleStore } from "../store/locale";
import { colors } from "../theme";

export function AppHeader({ onSearch, back, showMenu = true }: { onSearch?: () => void; back?: boolean; showMenu?: boolean }) {
  const router = useRouter();
  const translate = useLocaleStore((state) => state.t);

  return (
    <View style={[styles.bar, back && styles.barBack]}>
      {back ? (
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel={translate("Back")}
        >
          <Ionicons name="arrow-back" size={22} color={colors.white} />
        </Pressable>
      ) : (
        <View style={styles.brand}>
          <Image source={require("../../assets/splash-icon.png")} style={styles.logo} />
          <Text style={styles.brandText}>GBTF</Text>
        </View>
      )}
      <View style={styles.spacer} />
      {back ? null : (
        <Pressable
          onPress={onSearch ?? (() => router.navigate("/?search=1" as never))}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel={translate("Search")}
        >
          <Ionicons name="search-outline" size={21} color={colors.white} />
        </Pressable>
      )}
      <LanguageSelector compact />
      {showMenu ? (
        <Pressable
          onPress={() => router.push("/pages/menu")}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel={translate("Menu")}
        >
          <Ionicons name="menu-outline" size={24} color={colors.white} />
        </Pressable>
      ) : (
        <View style={{ width: 6 }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingLeft: 16,
    paddingRight: 8,
    height: 52,
    backgroundColor: colors.primary,
  },
  barBack: { paddingLeft: 6 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10 },
  logo: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: "rgba(255,255,255,0.7)" },
  brandText: { color: colors.white, fontSize: 17, fontWeight: "700", letterSpacing: 0.8 },
  spacer: { flex: 1 },
  iconButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
});
