import { StyleSheet, Text } from "react-native";
import { Screen } from "../src/components/Screen";
import { privacyPolicy } from "../src/content/legal";
import { colors } from "../src/theme";

export default function PrivacyScreen() {
  return (
    <Screen title="Privacy Policy">
      <Text style={styles.body}>{privacyPolicy}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { color: colors.text, lineHeight: 22 },
});
