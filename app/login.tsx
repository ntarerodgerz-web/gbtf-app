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

  async function onSubmit() {
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? translate(err.message) : translate("Could not sign in."));
    } finally {
      setBusy(false);
    }
  }

  function toggleVisibility() {
    setVisible((current) => !current);
    requestAnimationFrame(() => passwordRef.current?.focus());
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <Image source={require("../assets/splash-icon.png")} style={styles.logo} />
            <Text style={styles.title}>{translate("GBTF App")}</Text>
            <Text style={styles.subtitle}>{translate("Sign in to the Global Baptist Training Foundation platform.")}</Text>
            <TextInput
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              placeholder={translate("Email")}
              value={email}
              onChangeText={setEmail}
              style={styles.input}
            />
            <View style={styles.passwordWrap}>
              <TextInput
                ref={passwordRef}
                placeholder={translate("Password")}
                secureTextEntry={!visible}
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="password"
                value={password}
                onChangeText={setPassword}
                style={styles.passwordInput}
              />
              <Pressable
                onPress={toggleVisibility}
                style={styles.eye}
                accessibilityRole="button"
                accessibilityLabel={visible ? translate("Hide password") : translate("Show password")}
              >
                <Ionicons name={visible ? "eye-off" : "eye"} size={22} color={colors.muted} />
              </Pressable>
            </View>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable onPress={onSubmit} style={styles.button} disabled={busy}>
              <Text style={styles.buttonText}>{busy ? translate("Signing in...") : translate("Sign in")}</Text>
            </Pressable>
            <Pressable onPress={() => router.push("/register")} style={styles.visitor}>
              <Text style={styles.visitorText}>{translate("Create account")}</Text>
            </Pressable>
            <Pressable onPress={() => router.replace("/(tabs)")} style={styles.visitor}>
              <Text style={styles.visitorText}>{translate("Continue without signing in")}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.primary },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: "center", padding: spacing.lg },
  card: { backgroundColor: colors.white, borderRadius: 24, padding: spacing.lg },
  logo: { width: 84, height: 84, alignSelf: "center" },
  title: { marginTop: spacing.md, fontSize: 28, fontWeight: "700", textAlign: "center", color: colors.text },
  subtitle: { marginTop: 8, marginBottom: spacing.lg, textAlign: "center", color: colors.muted },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: spacing.sm,
    backgroundColor: colors.white,
    color: colors.text,
  },
  passwordWrap: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    marginBottom: spacing.sm,
    backgroundColor: colors.white,
    flexDirection: "row",
    alignItems: "center",
  },
  passwordInput: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.text,
  },
  eye: { paddingHorizontal: 12, paddingVertical: 10 },
  error: { color: colors.danger, marginBottom: spacing.sm },
  button: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "700", fontSize: 16 },
  visitor: { marginTop: spacing.md, alignItems: "center" },
  visitorText: { color: colors.primary, fontWeight: "700" },
});
