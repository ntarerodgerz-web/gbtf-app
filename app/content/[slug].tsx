import { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { useAppConfig } from "../../src/store/appConfig";
import { useLocaleStore } from "../../src/store/locale";
import { colors, spacing } from "../../src/theme";

export default function ContentPageScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const page = useAppConfig((state) => state.config.pages.find((item) => item.slug === slug));
  const translate = useLocaleStore((state) => state.t);
  const rtl = useLocaleStore((state) => state.rtl);
  const [original, setOriginal] = useState(false);

  if (!page) {
    return (
      <Screen title="Page not found">
        <Text>{translate("This published page is not available.")}</Text>
      </Screen>
    );
  }

  return (
    <Screen verbatim title={original ? page.originalTitle || page.title : page.title} subtitle={(original ? page.originalSummary : page.summary) ?? undefined}>
      <Pressable onPress={() => setOriginal((value) => !value)}>
        <Text style={styles.link}>{original ? translate("translateMine") : translate("viewOriginal")}</Text>
      </Pressable>
      {(page.blocks ?? []).map((block, index) => {
        const text = original ? block.originalText || block.text : block.text;
        return (
        <View key={`${block.type}-${index}`} style={styles.block}>
          {block.type === "heading" ? <Text style={[styles.heading, rtl && styles.rtl]}>{text}</Text> : null}
          {block.type === "paragraph" || block.type === "card" ? <Text style={[styles.body, rtl && styles.rtl]}>{text}</Text> : null}
          {block.url ? (
            <Pressable onPress={() => Linking.openURL(block.url!)}>
              <Text style={styles.link}>{text || block.url}</Text>
            </Pressable>
          ) : null}
        </View>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { backgroundColor: colors.white, borderRadius: 10, padding: spacing.md, borderWidth: 1, borderColor: colors.border, gap: 8 },
  heading: { fontSize: 22, fontWeight: "600", color: colors.text },
  body: { color: colors.text, lineHeight: 22 },
  link: { color: colors.primary, fontWeight: "600" },
  rtl: { writingDirection: "rtl", textAlign: "right" },
});
