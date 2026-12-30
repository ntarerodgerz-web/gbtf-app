import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import { Screen } from "../src/components/Screen";
import { DropdownField, FormField, isBlank } from "../src/components/FormField";
import { countries } from "../src/content/countries";
import { CardButton } from "../src/components/CardButton";
import { LastInputBanner } from "../src/components/LastInputBanner";
import { ThankYouScreen } from "../src/components/ThankYouScreen";
import { useLastFormInput } from "../src/hooks/useLastFormInput";
import { api } from "../src/lib/api";
import { useDetectedCountry } from "../src/lib/country";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore } from "../src/store/locale";
import { colors } from "../src/theme";

export default function BeneficiaryFormScreen() {
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const translate = useLocaleStore((state) => state.t);
  const [values, setValues] = useState({
    firstName: "",
    lastName: "",
    email: "",
    ministryName: "",
    whatsapp: "",
    alternatePhone: "",
    city: "",
    countryName: "",
    coordinatorFirstName: user?.profile?.firstName ?? "",
    coordinatorLastName: user?.profile?.lastName ?? "",
    coordinatorWhatsapp: "",
    coordinatorAlternatePhone: "",
    coordinatorEmail: user?.email ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const lastInput = useLastFormInput<typeof values>(token, "beneficiary");
  const setCountry = useCallback((countryName: string) => {
    setValues((current) => (current.countryName ? current : { ...current, countryName }));
  }, []);
  useDetectedCountry(values.countryName, setCountry);
  const applyLast = useCallback(() => {
    if (!lastInput.payload) return;
    setValues((current) => ({ ...current, ...lastInput.payload }));
    lastInput.dismiss();
  }, [lastInput]);

  function set(key: keyof typeof values, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function onSubmit() {
    setShowErrors(true);
    if (!token) {
      setError("Sign in is required.");
      return;
    }
    if (
      isBlank(values.firstName) ||
      isBlank(values.lastName) ||
      isBlank(values.ministryName) ||
      isBlank(values.whatsapp) ||
      isBlank(values.alternatePhone) ||
      isBlank(values.city) ||
      isBlank(values.countryName) ||
      isBlank(values.coordinatorFirstName) ||
      isBlank(values.coordinatorLastName) ||
      isBlank(values.coordinatorWhatsapp) ||
      isBlank(values.coordinatorAlternatePhone) ||
      isBlank(values.coordinatorEmail)
    ) {
      setError("Please complete the required fields.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api.submitBeneficiary(token, values);
      await lastInput.remember(values);
      setSavedId(result.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The beneficiary log could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  if (savedId) {
    return (
      <ThankYouScreen
        title="Thank you"
        subtitle="This phone beneficiary is stored in the GBTF database."
        reference={savedId}
        token={token}
        backTitle="Back to Reports"
        onBack={() => router.replace("/reports")}
      />
    );
  }

  return (
    <Screen
      title="GBTF Phone Beneficiary Log Form"
      subtitle="Log each phone beneficiary for GBTF. This form should be filled by the National Coordinator."
    >
      <LastInputBanner visible={lastInput.offer} onUse={applyLast} onDismiss={lastInput.dismiss} />
      <Text style={styles.section}>{translate("Beneficiary Details")}</Text>
      <FormField label="First Name" required invalid={showErrors && isBlank(values.firstName)} value={values.firstName} onChangeText={(value) => set("firstName", value)} placeholder="e.g. Jone" />
      <FormField label="Last Name" required invalid={showErrors && isBlank(values.lastName)} value={values.lastName} onChangeText={(value) => set("lastName", value)} placeholder="e.g. Doe" />
      <FormField
        label="Beneficiary Email Address"
        value={values.email}
        onChangeText={(value) => set("email", value)}
        keyboardType="email-address"
        placeholder="e.g. jone.doe@example.com"
      />
      <FormField
        label="Ministry Name"
        required
        invalid={showErrors && isBlank(values.ministryName)}
        value={values.ministryName}
        onChangeText={(value) => set("ministryName", value)}
        placeholder="e.g. Hope Baptist Church"
      />
      <FormField label="WhatsApp Number" required invalid={showErrors && isBlank(values.whatsapp)} value={values.whatsapp} onChangeText={(value) => set("whatsapp", value)} keyboardType="phone-pad" />
      <FormField
        label="Alternate Phone Number"
        required
        invalid={showErrors && isBlank(values.alternatePhone)}
        value={values.alternatePhone}
        onChangeText={(value) => set("alternatePhone", value)}
        keyboardType="phone-pad"
      />
      <FormField label="City" required invalid={showErrors && isBlank(values.city)} value={values.city} onChangeText={(value) => set("city", value)} placeholder="e.g. Kampala" />
      <DropdownField
        label="Country"
        required
        invalid={showErrors && isBlank(values.countryName)}
        options={countries}
        value={values.countryName}
        onChange={(value) => set("countryName", value)}
      />
      <Text style={styles.section}>{translate("National Coordinator Details")}</Text>
      <FormField label="First Name" required invalid={showErrors && isBlank(values.coordinatorFirstName)} value={values.coordinatorFirstName} onChangeText={(value) => set("coordinatorFirstName", value)} />
      <FormField label="Last Name" required invalid={showErrors && isBlank(values.coordinatorLastName)} value={values.coordinatorLastName} onChangeText={(value) => set("coordinatorLastName", value)} />
      <FormField
        label="Coordinator WhatsApp Number"
        required
        invalid={showErrors && isBlank(values.coordinatorWhatsapp)}
        value={values.coordinatorWhatsapp}
        onChangeText={(value) => set("coordinatorWhatsapp", value)}
        keyboardType="phone-pad"
      />
      <FormField
        label="Coordinator Alternate Phone Number"
        required
        invalid={showErrors && isBlank(values.coordinatorAlternatePhone)}
        value={values.coordinatorAlternatePhone}
        onChangeText={(value) => set("coordinatorAlternatePhone", value)}
        keyboardType="phone-pad"
      />
      <FormField
        label="Coordinator Email Address"
        required
        invalid={showErrors && isBlank(values.coordinatorEmail)}
        value={values.coordinatorEmail}
        onChangeText={(value) => set("coordinatorEmail", value)}
        keyboardType="email-address"
      />
      {error ? <Text style={styles.error}>{translate(error)}</Text> : null}
      <Pressable onPress={onSubmit} disabled={busy} style={styles.button}>
        <Text style={styles.buttonText}>{busy ? translate("Saving...") : translate("Submit")}</Text>
      </Pressable>
      <CardButton
        title="Open current form or page"
        subtitle="The original Jotform beneficiary log remains available."
        onPress={() => router.push("/pages/phone-beneficiary")}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { fontSize: 18, fontWeight: "700", color: colors.text, marginTop: 8 },
  error: { color: colors.danger },
  saved: { color: colors.text, fontSize: 16 },
  button: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "700", fontSize: 16 },
});
