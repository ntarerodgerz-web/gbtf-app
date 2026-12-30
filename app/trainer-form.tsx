import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import { Screen } from "../src/components/Screen";
import { DropdownField, FormField, isBlank, NameFields } from "../src/components/FormField";
import { countries } from "../src/content/countries";
import { CardButton } from "../src/components/CardButton";
import { LastInputBanner } from "../src/components/LastInputBanner";
import { PhotoField, type PickedPhoto } from "../src/components/PhotoField";
import { ThankYouScreen } from "../src/components/ThankYouScreen";
import { useLastFormInput } from "../src/hooks/useLastFormInput";
import { api } from "../src/lib/api";
import { useDetectedCountry } from "../src/lib/country";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore } from "../src/store/locale";
import { colors } from "../src/theme";

const responsibilities = [
  "Trainer",
  "National Coordinator",
  "Regional Director",
  "Continental Director",
  "Other (mention in comment box)",
] as const;

export default function TrainerFormScreen() {
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const translate = useLocaleStore((state) => state.t);
  const [values, setValues] = useState({
    firstName: user?.profile?.firstName ?? "",
    lastName: user?.profile?.lastName ?? "",
    email: user?.email ?? "",
    phone: user?.profile?.phone ?? "",
    streetAddress: "",
    cellDivision: "",
    cityDistrict: "",
    regionName: "",
    postalCode: "",
    countryName: "",
    additionalResponsibility: "",
    areaOfOperation: "",
    notes: "",
  });
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [familyPhoto, setFamilyPhoto] = useState<PickedPhoto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const lastInput = useLastFormInput<typeof values>(token, "trainer");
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

  useEffect(() => {
    if (!token) return;
    api
      .myTrainer(token)
      .then((result) => {
        if (!result.trainer) return;
        setValues((current) => ({
          ...current,
          firstName: result.trainer?.firstName ?? current.firstName,
          lastName: result.trainer?.lastName ?? current.lastName,
          email: result.trainer?.email ?? current.email,
          phone: result.trainer?.phone ?? current.phone,
          streetAddress: result.trainer?.streetAddress ?? "",
          cellDivision: result.trainer?.cellDivision ?? "",
          cityDistrict: result.trainer?.cityDistrict ?? "",
          regionName: result.trainer?.regionName ?? "",
          postalCode: result.trainer?.postalCode ?? "",
          countryName: result.trainer?.countryName ?? "",
          additionalResponsibility: result.trainer?.additionalResponsibility ?? "",
          areaOfOperation: result.trainer?.areaOfOperation ?? "",
          notes: result.trainer?.notes ?? "",
        }));
      })
      .catch(() => undefined);
  }, [token]);

  async function onSubmit() {
    setShowErrors(true);
    if (!token) {
      setError("Sign in is required.");
      return;
    }
    if (
      isBlank(values.firstName) ||
      isBlank(values.lastName) ||
      isBlank(values.email) ||
      isBlank(values.phone) ||
      isBlank(values.streetAddress) ||
      isBlank(values.cellDivision) ||
      isBlank(values.cityDistrict) ||
      isBlank(values.regionName) ||
      isBlank(values.countryName) ||
      isBlank(values.additionalResponsibility) ||
      isBlank(values.areaOfOperation)
    ) {
      setError("Please complete the required fields.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const photoFileId = photo ? (await api.uploadFile(token, photo)).id : undefined;
      const familyPhotoFileId = familyPhoto ? (await api.uploadFile(token, familyPhoto)).id : undefined;
      await api.saveTrainer(token, { ...values, photoFileId, familyPhotoFileId });
      await lastInput.remember(values);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Trainer details could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  if (saved) {
    return (
      <ThankYouScreen
        title="Thank you"
        subtitle="These trainer details are stored in the GBTF database."
        token={token}
        backTitle="Back to Home"
        onBack={() => router.replace("/(tabs)")}
      />
    );
  }

  return (
    <Screen title="Trainers Info" subtitle="Trainer photo is required on the original form. You can upload it here.">
      <LastInputBanner visible={lastInput.offer} onUse={applyLast} onDismiss={lastInput.dismiss} />
      <NameFields
        firstName={values.firstName}
        lastName={values.lastName}
        onFirstName={(value) => set("firstName", value)}
        onLastName={(value) => set("lastName", value)}
        required
        invalid={showErrors && (isBlank(values.firstName) || isBlank(values.lastName))}
      />
      <FormField label="Trainer's Email" required invalid={showErrors && isBlank(values.email)} value={values.email} onChangeText={(value) => set("email", value)} keyboardType="email-address" />
      <FormField label="Trainer's Phone Number" required invalid={showErrors && isBlank(values.phone)} value={values.phone} onChangeText={(value) => set("phone", value)} keyboardType="phone-pad" />
      <PhotoField label="Trainer's photo" photo={photo} onChange={setPhoto} />
      <PhotoField label="Trainer's family photo" photo={familyPhoto} onChange={setFamilyPhoto} />
      <Text style={styles.section}>{translate("Trainer's Full Address")}</Text>
      <FormField label="Street Address" required invalid={showErrors && isBlank(values.streetAddress)} value={values.streetAddress} onChangeText={(value) => set("streetAddress", value)} />
      <FormField label="Cell / Division" required invalid={showErrors && isBlank(values.cellDivision)} value={values.cellDivision} onChangeText={(value) => set("cellDivision", value)} />
      <FormField label="City / District" required invalid={showErrors && isBlank(values.cityDistrict)} value={values.cityDistrict} onChangeText={(value) => set("cityDistrict", value)} />
      <FormField label="Region" required invalid={showErrors && isBlank(values.regionName)} value={values.regionName} onChangeText={(value) => set("regionName", value)} />
      <FormField label="Postal / Zip Code" value={values.postalCode} onChangeText={(value) => set("postalCode", value)} />
      <DropdownField
        label="Country"
        required
        invalid={showErrors && isBlank(values.countryName)}
        options={countries}
        value={values.countryName}
        onChange={(value) => set("countryName", value)}
      />
      <DropdownField
        label="Trainer's Additional Responsibility"
        required
        invalid={showErrors && isBlank(values.additionalResponsibility)}
        options={responsibilities}
        value={values.additionalResponsibility}
        onChange={(value) => set("additionalResponsibility", value)}
      />
      <FormField
        label="Trainer's Area of Operation"
        required
        invalid={showErrors && isBlank(values.areaOfOperation)}
        value={values.areaOfOperation}
        onChangeText={(value) => set("areaOfOperation", value)}
      />
      <FormField label="Comment / Special notes" value={values.notes} onChangeText={(value) => set("notes", value)} multiline />
      {error ? <Text style={styles.error}>{translate(error)}</Text> : null}
      <Pressable onPress={onSubmit} disabled={busy} style={styles.button}>
        <Text style={styles.buttonText}>{busy ? translate("Saving...") : translate("Submit")}</Text>
      </Pressable>
      <CardButton
        title="Open current form or page"
        subtitle="The original Jotform trainer form remains available."
        onPress={() => router.push("/pages/trainer-info")}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { fontSize: 18, fontWeight: "700", color: colors.text, marginTop: 8 },
  error: { color: colors.danger },
  button: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "700", fontSize: 16 },
});
