import { Linking, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Screen } from "../../src/components/Screen";
import { CardButton } from "../../src/components/CardButton";
import { ui } from "../../src/components/ReviewUi";
import { aboutGbtf } from "../../src/content/legal";
import { useLocaleStore } from "../../src/store/locale";
import { colors } from "../../src/theme";

export default function AboutScreen() {
  const translate = useLocaleStore((state) => state.t);
  const rtl = useLocaleStore((state) => state.rtl);
  return (
    <Screen title="About" subtitle="Global Baptist Training Foundation">
      <View style={ui.panel}>
        {aboutGbtf.paragraphs.map((paragraph) => (
          <Text key={paragraph} style={[styles.body, rtl && ui.rtl]}>
            {translate(paragraph)}
          </Text>
        ))}
        <Text style={[ui.meta, styles.contact, rtl && ui.rtl]}>{aboutGbtf.contact}</Text>
      </View>
      <CardButton
        icon="globe-outline"
        title="website"
        right={<Ionicons name="open-outline" size={17} color={colors.subtle} />}
        onPress={() => Linking.openURL(aboutGbtf.website)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { color: colors.text, fontSize: 15, lineHeight: 23 },
  contact: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 14 },
});
