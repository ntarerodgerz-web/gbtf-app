import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import { Screen } from "../src/components/Screen";
import { ChoiceField, DateField, DropdownField, FormField, isBlank, YesNoField } from "../src/components/FormField";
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

const travelMethods = ["Motorcycle", "Bus", "Other"] as const;
const sleepLocations = ["Host's residence", "Training site", "Hotel", "Other"] as const;

export default function TravelFormScreen() {
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const translate = useLocaleStore((state) => state.t);
  const [values, setValues] = useState({
    firstName: user?.profile?.firstName ?? "",
    lastName: user?.profile?.lastName ?? "",
    email: user?.email ?? "",
    phone: user?.profile?.phone ?? "",
    classHostName: "",
    milesFromHome: "",
    announced90Days: null as boolean | null,
    completedIn3Days: null as boolean | null,
    trainingStart: "",
    trainingFinish: "",
    hostCollectsFees: null as boolean | null,
    travelMethod: "",
    otherTravelMethod: "",
    motorcycleGasCost: "",
    busTicketCost: "",
    city: "",
    country: "",
    otherTravelCost: "",
    stayingAtHotel: null as boolean | null,
    hotelDays: "",
    sleepLocation: "",
    otherSleepLocation: "",
    hotelCostPerNight: "",
    additionalComments: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const lastInput = useLastFormInput<typeof values>(token, "travel");
  const setCountry = useCallback((country: string) => {
    setValues((current) => (current.country ? current : { ...current, country }));
  }, []);
  useDetectedCountry(values.country, setCountry);
  const applyLast = useCallback(() => {
    if (!lastInput.payload) return;
    setValues((current) => ({ ...current, ...lastInput.payload }));
    lastInput.dismiss();
  }, [lastInput]);

  function set<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  const totals = useMemo(() => {
    const hotelDays = values.stayingAtHotel ? Number(values.hotelDays || 0) : 0;
    let travel = Number(values.otherTravelCost || 0);
    if (values.travelMethod === "Motorcycle") travel = Number(values.motorcycleGasCost || 0);
    if (values.travelMethod === "Bus") travel = Number(values.busTicketCost || 0);
    const meal = values.stayingAtHotel ? 10 * hotelDays : 0;
    const lodging = values.sleepLocation === "Hotel" ? Number(values.hotelCostPerNight || 0) * hotelDays : 0;
    return { travel, meal, lodging, total: travel + meal + lodging };
  }, [values]);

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
      isBlank(values.classHostName) ||
      isBlank(values.milesFromHome) ||
      isBlank(values.trainingStart) ||
      isBlank(values.trainingFinish) ||
      isBlank(values.city) ||
      isBlank(values.country) ||
      isBlank(values.additionalComments) ||
      values.announced90Days == null ||
      values.completedIn3Days == null ||
      values.hostCollectsFees == null ||
      values.stayingAtHotel == null ||
      !values.travelMethod ||
      !values.sleepLocation
    ) {
      setError("Please complete the required fields.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api.submitTravel(token, {
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        phone: values.phone,
        classHostName: values.classHostName,
        milesFromHome: Number(values.milesFromHome),
        announced90Days: values.announced90Days,
        completedIn3Days: values.completedIn3Days,
        trainingStart: values.trainingStart,
        trainingFinish: values.trainingFinish,
        hostCollectsFees: values.hostCollectsFees,
        travelMethod: values.travelMethod,
        otherTravelMethod: values.otherTravelMethod || undefined,
        motorcycleGasCost: values.motorcycleGasCost ? Number(values.motorcycleGasCost) : undefined,
        busTicketCost: values.busTicketCost ? Number(values.busTicketCost) : undefined,
        location: { city: values.city, country: values.country },
        totalTravelCost: values.travelMethod === "Other" ? Number(values.otherTravelCost || 0) : totals.travel,
        stayingAtHotel: values.stayingAtHotel,
        hotelDays: values.hotelDays ? Number(values.hotelDays) : undefined,
        sleepLocation: values.sleepLocation,
        otherSleepLocation: values.otherSleepLocation || undefined,
        hotelCostPerNight: values.hotelCostPerNight ? Number(values.hotelCostPerNight) : undefined,
        additionalComments: values.additionalComments,
      });
      await lastInput.remember(values);
      setSaved({ id: result.id, total: result.totalFundsRequested });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The travel request could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  if (saved) {
    return (
      <ThankYouScreen
        title="Thank you"
        subtitle="This travel fund request is stored in the GBTF database."
        detail={`${translate("Total funds requested (USD)")}: ${saved.total}`}
        reference={saved.id}
        token={token}
        backTitle="Back to Home"
        onBack={() => router.replace("/(tabs)")}
      />
    );
  }

  return (
    <Screen
      title="Travel Fund Request Form for Trainers"
      subtitle="Please complete this form to request travel funds for your training session. Have details about your trip and accommodation ready."
    >
      <LastInputBanner visible={lastInput.offer} onUse={applyLast} onDismiss={lastInput.dismiss} />
      <FormField label="First Name" required invalid={showErrors && isBlank(values.firstName)} value={values.firstName} onChangeText={(value) => set("firstName", value)} />
      <FormField label="Last Name" required invalid={showErrors && isBlank(values.lastName)} value={values.lastName} onChangeText={(value) => set("lastName", value)} />
      <FormField label="Email Address" required invalid={showErrors && isBlank(values.email)} value={values.email} onChangeText={(value) => set("email", value)} keyboardType="email-address" />
      <FormField label="Phone Number" required invalid={showErrors && isBlank(values.phone)} value={values.phone} onChangeText={(value) => set("phone", value)} keyboardType="phone-pad" />
      <FormField label="Class host name" required invalid={showErrors && isBlank(values.classHostName)} value={values.classHostName} onChangeText={(value) => set("classHostName", value)} />
      <FormField
        label="How many miles from trainer's home"
        required
        invalid={showErrors && isBlank(values.milesFromHome)}
        value={values.milesFromHome}
        onChangeText={(value) => set("milesFromHome", value)}
        keyboardType="number-pad"
        placeholder="e.g., 23"
      />
      <YesNoField
        label="Has the class been announced at least 90 days in advance?"
        required
        invalid={showErrors && values.announced90Days == null}
        value={values.announced90Days}
        onChange={(value) => set("announced90Days", value)}
      />
      <YesNoField
        label="Will the class be completed in 3 days (Mon-Wed)?"
        required
        invalid={showErrors && values.completedIn3Days == null}
        value={values.completedIn3Days}
        onChange={(value) => set("completedIn3Days", value)}
        noLabel="No, I need an extra day"
      />
      <DateField
        label="Training Start Date"
        required
        invalid={showErrors && isBlank(values.trainingStart)}
        value={values.trainingStart}
        onChange={(value) => set("trainingStart", value)}
      />
      <DateField
        label="Training Finish Date"
        required
        invalid={showErrors && isBlank(values.trainingFinish)}
        value={values.trainingFinish}
        onChange={(value) => set("trainingFinish", value)}
      />
      <YesNoField
        label="Do you have a host at the training site who is taking full responsibility for collecting fees for food and syllabus costs?"
        required
        invalid={showErrors && values.hostCollectsFees == null}
        value={values.hostCollectsFees}
        onChange={(value) => set("hostCollectsFees", value)}
      />
      <ChoiceField
        label="How are you traveling to the training site?"
        required
        invalid={showErrors && isBlank(values.travelMethod)}
        options={travelMethods}
        value={values.travelMethod}
        onChange={(value) => set("travelMethod", value)}
      />
      {values.travelMethod === "Motorcycle" ? (
        <FormField
          label="Estimated gas costs (USD)"
          value={values.motorcycleGasCost}
          onChangeText={(value) => set("motorcycleGasCost", value)}
          keyboardType="number-pad"
        />
      ) : null}
      {values.travelMethod === "Bus" ? (
        <FormField
          label="Round-trip ticket costs (USD)"
          value={values.busTicketCost}
          onChangeText={(value) => set("busTicketCost", value)}
          keyboardType="number-pad"
        />
      ) : null}
      {values.travelMethod === "Other" ? (
        <>
          <FormField label="Other travel method" value={values.otherTravelMethod} onChangeText={(value) => set("otherTravelMethod", value)} />
          <FormField
            label="Total travel cost (USD)"
            value={values.otherTravelCost}
            onChangeText={(value) => set("otherTravelCost", value)}
            keyboardType="number-pad"
          />
        </>
      ) : null}
      <FormField label="City" required invalid={showErrors && isBlank(values.city)} value={values.city} onChangeText={(value) => set("city", value)} />
      <DropdownField
        label="Country"
        required
        invalid={showErrors && isBlank(values.country)}
        options={countries}
        value={values.country}
        onChange={(value) => set("country", value)}
      />
      <Text style={styles.total}>{translate("Total travel cost (USD)")}: {totals.travel.toFixed(2)}</Text>
      <YesNoField
        label="Are you staying at a hotel?"
        required
        invalid={showErrors && values.stayingAtHotel == null}
        value={values.stayingAtHotel}
        onChange={(value) => set("stayingAtHotel", value)}
      />
      {values.stayingAtHotel ? (
        <>
          <FormField label="Number of days" value={values.hotelDays} onChangeText={(value) => set("hotelDays", value)} keyboardType="number-pad" />
          <Text style={styles.total}>{translate("Meal allowance (USD)")}: {totals.meal.toFixed(2)}</Text>
        </>
      ) : null}
      <ChoiceField
        label="Where will you sleep at night?"
        required
        invalid={showErrors && isBlank(values.sleepLocation)}
        options={sleepLocations}
        value={values.sleepLocation}
        onChange={(value) => set("sleepLocation", value)}
      />
      {values.sleepLocation === "Other" ? (
        <FormField label="Other sleep location" value={values.otherSleepLocation} onChangeText={(value) => set("otherSleepLocation", value)} />
      ) : null}
      {values.sleepLocation === "Hotel" ? (
        <>
          <FormField
            label="Hotel cost per night (USD)"
            value={values.hotelCostPerNight}
            onChangeText={(value) => set("hotelCostPerNight", value)}
            keyboardType="number-pad"
          />
          <Text style={styles.total}>{translate("Total lodging (USD)")}: {totals.lodging.toFixed(2)}</Text>
        </>
      ) : null}
      <Text style={styles.total}>{translate("Total funds requested (USD)")}: {totals.total.toFixed(2)}</Text>
      <FormField
        label="Additional Comments"
        required
        invalid={showErrors && isBlank(values.additionalComments)}
        value={values.additionalComments}
        onChangeText={(value) => set("additionalComments", value)}
        multiline
      />
      {error ? <Text style={styles.error}>{translate(error)}</Text> : null}
      <Pressable onPress={onSubmit} disabled={busy} style={styles.button}>
        <Text style={styles.buttonText}>{busy ? translate("Saving...") : translate("Submit Request")}</Text>
      </Pressable>
      <CardButton
        title="Open current form or page"
        subtitle="The original Jotform travel request remains available."
        onPress={() => router.push("/pages/travel-funds")}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  total: { color: colors.text, fontWeight: "600" },
  error: { color: colors.danger },
  saved: { color: colors.text, fontSize: 16 },
  button: { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "600", fontSize: 16 },
});
