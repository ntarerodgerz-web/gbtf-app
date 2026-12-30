import { Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LanguageSelector } from "./LanguageSelector";
import { colors } from "../theme";

export function AppHeader({ onSearch }: { onSearch?: () => void }) {
  const router = useRouter();

  return (
    <View style={styles.bar}>
      <View style={styles.spacer} />
      <Pressable
        onPress={onSearch ?? (() => router.push("/?search=1" as never))}
        style={styles.iconButton}
        accessibilityRole="button"
        accessibilityLabel="Search"
      >
        <Ionicons name="search" size={22} color={colors.white} />
      </Pressable>
      <LanguageSelector compact />
      <Pressable
        onPress={() => router.push("/pages/menu")}
        style={styles.menuButton}
        accessibilityRole="button"
        accessibilityLabel="Menu"
      >
        <Ionicons name="menu" size={26} color={colors.white} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    flexWrap: "nowrap",
    gap: 8,
    paddingLeft: 12,
    paddingRight: 0,
    paddingVertical: 6,
    backgroundColor: colors.primary,
    minHeight: 44,
  },
  spacer: { flex: 1 },
  iconButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  menuButton: {
    width: 44,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    paddingRight: 4,
  },
});
