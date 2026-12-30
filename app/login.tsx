import { useRef, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useDemoAccounts } from "../src/components/DemoAccounts";
import { FieldLabel } from "../src/components/FormField";
import { LanguageSelector } from "../src/components/LanguageSelector";
import { Button, ui } from "../src/components/ReviewUi";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore } from "../src/store/locale";
import { colors, spacing } from "../src/theme";

const DEFAULT_EMAIL = "ntarerodgerz@gmail.com";
const DEFAULT_PASSWORD = "ntare2022@gmail.com";

export default function LoginScreen() {
  const login = useAuthStore((state) => state.login);
  const router = useRouter();
  const translate = useLocaleStore((state) => state.t);
  const passwordRef = useRef<TextInput>(null);
  const [email, setEmail] = useState(DEFAULT_EMAIL);
  const [password, setPassword] = useState(DEFAULT_PASSWORD);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const demoAccounts = useDemoAccounts();

  async function onSubmit() {
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  function toggleVisibility() {
    setVisible((current) => !current);
    requestAnimationFrame(() => passwordRef.current?.focus());
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.top}>
            <LanguageSelector />
          </View>
          <View style={styles.form}>
            <Image source={require("../assets/splash-icon.png")} style={styles.logo} />
            <Text style={styles.title}>{translate("GBTF App")}</Text>
            <Text style={styles.subtitle}>{translate("Sign in to the Global Baptist Training Foundation platform.")}</Text>
            <View style={styles.fields}>
              <View>
                <FieldLabel label="Email" />
                <TextInput
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  accessibilityLabel={translate("Email")}
                  value={email}
                  onChangeText={setEmail}
                  style={ui.input}
                />
              </View>
              <View>
                <FieldLabel label="Password" />
                <View style={styles.passwordWrap}>
                  <TextInput
                    ref={passwordRef}
                    accessibilityLabel={translate("Password")}
                    secureTextEntry={!visible}
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType="password"
                    value={password}
                    onChangeText={setPassword}
                    onSubmitEditing={onSubmit}
                    style={styles.passwordInput}
                  />
                  <Pressable
                    onPress={toggleVisibility}
                    style={styles.eye}
                    accessibilityRole="button"
                    accessibilityLabel={visible ? translate("Hide password") : translate("Show password")}
                  >
                    <Ionicons name={visible ? "eye-off-outline" : "eye-outline"} size={20} color={colors.muted} />
                  </Pressable>
                </View>
              </View>
              {error ? <Text style={ui.error}>{translate(error)}</Text> : null}
              <Button title={busy ? "Signing in..." : "Sign in"} onPress={onSubmit} disabled={busy} />
              {demoAccounts?.length ? <Button title="Try a demo account" tone="secondary" onPress={() => router.push("/demo" as never)} /> : null}
            </View>
            <View style={styles.links}>
              <Pressable onPress={() => router.push("/register")} style={styles.link} accessibilityRole="button">
                <Text style={ui.link}>{translate("Create account")}</Text>
              </Pressable>
              <Pressable onPress={() => router.replace("/(tabs)")} style={styles.link} accessibilityRole="button">
                <Text style={styles.visitor}>{translate("Continue without signing in")}</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.primary },
  flex: { flex: 1, backgroundColor: colors.white },
  scroll: { flexGrow: 1, padding: spacing.lg, paddingTop: 12 },
  top: { alignItems: "flex-end" },
  form: { flex: 1, justifyContent: "center", width: "100%", maxWidth: 400, alignSelf: "center", paddingVertical: spacing.lg },
  logo: { width: 64, height: 64, alignSelf: "center" },
  title: { marginTop: spacing.md, fontSize: 24, fontWeight: "600", textAlign: "center", color: colors.text },
  subtitle: { marginTop: 6, textAlign: "center", color: colors.muted, fontSize: 14, lineHeight: 20 },
  fields: { marginTop: 28, gap: 14 },
  passwordWrap: { borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 10, backgroundColor: colors.white, flexDirection: "row", alignItems: "center" },
  passwordInput: { flex: 1, minWidth: 0, paddingHorizontal: 12, paddingVertical: 11, color: colors.text, fontSize: 15 },
  eye: { paddingHorizontal: 12, paddingVertical: 10 },
  links: { marginTop: 20, alignItems: "center", gap: 4 },
  link: { paddingVertical: 8 },
  visitor: { color: colors.muted, fontWeight: "500", fontSize: 14 },
});
