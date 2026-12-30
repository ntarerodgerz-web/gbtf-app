import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { Screen } from "../src/components/Screen";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore } from "../src/store/locale";
import { colors, spacing } from "../src/theme";

export default function RegisterScreen() {
  const register = useAuthStore((state) => state.register);
  const router = useRouter();
  const translate = useLocaleStore((state) => state.t);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit() {
    if (password !== confirm) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await register({ firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim(), phone: phone.trim() || undefined, password });
      router.replace("/(tabs)");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The account could not be created.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Create account" subtitle="Register to use GBTF member services.">
      <TextInput placeholder={translate("First Name")} value={firstName} onChangeText={setFirstName} style={styles.input} />
      <TextInput placeholder={translate("Last Name")} value={lastName} onChangeText={setLastName} style={styles.input} />
      <TextInput autoCapitalize="none" keyboardType="email-address" placeholder={translate("Email")} value={email} onChangeText={setEmail} style={styles.input} />
      <TextInput keyboardType="phone-pad" placeholder={translate("Phone")} value={phone} onChangeText={setPhone} style={styles.input} />
      <TextInput secureTextEntry placeholder={translate("Password")} value={password} onChangeText={setPassword} style={styles.input} />
      <TextInput secureTextEntry placeholder={translate("Confirm password")} value={confirm} onChangeText={setConfirm} style={styles.input} />
      {error ? <Text style={styles.error}>{translate(error)}</Text> : null}
      <Text style={styles.note}>{translate("By creating an account you agree to the Privacy Policy and Terms of Use.")}</Text>
      <Pressable onPress={onSubmit} disabled={busy} style={styles.button}>
        <Text style={styles.buttonText}>{translate(busy ? "Saving..." : "Create account")}</Text>
      </Pressable>
      <Pressable onPress={() => router.push("/privacy")}>
        <Text style={styles.link}>{translate("Privacy Policy")}</Text>
      </Pressable>
      <Pressable onPress={() => router.push("/terms")}>
        <Text style={styles.link}>{translate("Terms of Use")}</Text>
      </Pressable>
      <View />
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.white,
    color: colors.text,
  },
  error: { color: colors.danger },
  note: { color: colors.muted, lineHeight: 20 },
  button: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "700" },
  link: { color: colors.primary, fontWeight: "700" },
});
