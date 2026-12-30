import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { useRouter } from "expo-router";
import { Screen } from "../src/components/Screen";
import { FieldLabel } from "../src/components/FormField";
import { Button, ui } from "../src/components/ReviewUi";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore } from "../src/store/locale";

function Field({ label, required = true, half, ...props }: TextInputProps & { label: string; required?: boolean; half?: boolean }) {
  const translate = useLocaleStore((state) => state.t);
  return (
    <View style={half ? styles.field : undefined}>
      <FieldLabel label={label} required={required} />
      <TextInput accessibilityLabel={translate(label)} style={ui.input} {...props} />
    </View>
  );
}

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
      <View style={ui.panel}>
        <View style={styles.row}>
          <Field half label="First Name" value={firstName} onChangeText={setFirstName} />
          <Field half label="Last Name" value={lastName} onChangeText={setLastName} />
        </View>
        <Field label="Email" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" value={email} onChangeText={setEmail} />
        <Field label="Phone" required={false} keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
        <Field label="Password" secureTextEntry autoCapitalize="none" value={password} onChangeText={setPassword} />
        <Field label="Confirm password" secureTextEntry autoCapitalize="none" value={confirm} onChangeText={setConfirm} />
        {error ? <Text style={ui.error}>{translate(error)}</Text> : null}
        <Button title={busy ? "Saving..." : "Create account"} onPress={onSubmit} disabled={busy} />
      </View>
      <View style={styles.legal}>
        <Text style={[ui.meta, styles.center]}>{translate("By creating an account you agree to the Privacy Policy and Terms of Use.")}</Text>
        <View style={styles.links}>
          <Pressable onPress={() => router.push("/privacy")} hitSlop={8}>
            <Text style={ui.link}>{translate("Privacy Policy")}</Text>
          </Pressable>
          <Pressable onPress={() => router.push("/terms")} hitSlop={8}>
            <Text style={ui.link}>{translate("Terms of Use")}</Text>
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  field: { flexGrow: 1, flexBasis: 120 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  legal: { gap: 10, alignItems: "center" },
  center: { textAlign: "center" },
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 20 },
});
