import { Linking, Pressable, StyleSheet, Text } from "react-native";
import { Screen } from "../../src/components/Screen";
import { aboutGbtf } from "../../src/content/legal";
import { useLocaleStore } from "../../src/store/locale";
import { colors } from "../../src/theme";

export default function AboutScreen() {
  const translate = useLocaleStore((state) => state.t);
  const rtl = useLocaleStore((state) => state.rtl);
  return (
    <Screen title="About" subtitle="Global Baptist Training Foundation">
      {aboutGbtf.paragraphs.map((paragraph) => (
        <Text key={paragraph} style={[styles.body, rtl && styles.rtl]}>
          {paragraph}
        </Text>
      ))}
      <Text style={styles.contact}>{aboutGbtf.contact}</Text>
      <Pressable onPress={() => Linking.openURL(aboutGbtf.website)}>
        <Text style={styles.link}>{translate("website")}</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { color: colors.text, lineHeight: 22 },
  contact: { color: colors.muted, lineHeight: 22 },
  link: { color: colors.primary, fontWeight: "700" },
  rtl: { writingDirection: "rtl", textAlign: "right" },
});
