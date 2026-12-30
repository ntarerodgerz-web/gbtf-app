import { StyleSheet, Text } from "react-native";
import { Screen } from "../src/components/Screen";
import { termsOfUse } from "../src/content/legal";
import { colors } from "../src/theme";

export default function TermsScreen() {
  return (
    <Screen title="Terms of Use">
      <Text style={styles.body}>{termsOfUse}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { color: colors.text, lineHeight: 22 },
});
