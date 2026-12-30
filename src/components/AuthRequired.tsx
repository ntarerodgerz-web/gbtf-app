import { Pressable, StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import { Screen } from "./Screen";
import { useLocaleStore } from "../store/locale";
import { colors } from "../theme";

export function AuthRequired({ title }: { title: string }) {
  const router = useRouter();
  const translate = useLocaleStore((state) => state.t);
  return (
    <Screen title={title} subtitle={translate("signInRequired")}>
      <Pressable onPress={() => router.push("/login")} style={styles.button}>
        <Text style={styles.buttonText}>{translate("signIn")}</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  button: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "700" },
});
