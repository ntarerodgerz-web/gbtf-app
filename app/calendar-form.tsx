import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Screen } from "../src/components/Screen";
import { DateField, DropdownField, FormField, isBlank } from "../src/components/FormField";
import { countries } from "../src/content/countries";
import { CardButton } from "../src/components/CardButton";
import { LastInputBanner } from "../src/components/LastInputBanner";
import { PhotoField, type PickedPhoto } from "../src/components/PhotoField";
import { ThankYouScreen } from "../src/components/ThankYouScreen";
import { useLastFormInput } from "../src/hooks/useLastFormInput";
import { api } from "../src/lib/api";
import { useDetectedCountry } from "../src/lib/country";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore, useTranslationsReady } from "../src/store/locale";
import { colors, spacing } from "../src/theme";

const eventTypes = ["Training", "Graduation function", "Church dedication function", "Evangelism event", "Other"] as const;

export default function CalendarFormScreen() {
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const translate = useLocaleStore((state) => state.t);
  const language = useLocaleStore((state) => state.language);
  const [events, setEvents] = useState<
    { id: string; title: string | null; eventType: string | null; startsAt: string | null; coordinatorName: string | null }[]
  >([]);
  const [values, setValues] = useState({
    coordinatorFirstName: user?.profile?.firstName ?? "",
    coordinatorLastName: user?.profile?.lastName ?? "",
    coordinatorEmail: user?.email ?? "",
    coordinatorPhone: user?.profile?.phone ?? "",
    title: "",
    eventType: "",
    otherEventType: "",
    startsAt: "",
    endsAt: "",
    location: "",
    city: "",
    country: "",
    note: "",
  });
  const [image, setImage] = useState<PickedPhoto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const lastInput = useLastFormInput<typeof values>(token, "calendar");
  const setCountry = useCallback((country: string) => {
    setValues((current) => (current.country ? current : { ...current, country }));
  }, []);
  useDetectedCountry(values.country, setCountry);
  const applyLast = useCallback(() => {
    if (!lastInput.payload) return;
    setValues((current) => ({ ...current, ...lastInput.payload }));
    lastInput.dismiss();
  }, [lastInput]);

  function set(key: keyof typeof values, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  const refreshData = useCallback(() => {
    if (!token) return;
    return api
      .events(token, language)
      .then((result) => setEvents(result.events))
      .catch(() => undefined);
  }, [token, savedId, language]);
  useTranslationsReady(refreshData);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  async function onSubmit() {
    setShowErrors(true);
    if (!token) {
      setError("Sign in is required.");
      return;
    }
    if (
      isBlank(values.coordinatorFirstName) ||
      isBlank(values.coordinatorLastName) ||
      isBlank(values.coordinatorEmail) ||
      isBlank(values.location)
    ) {
      setError("Please complete the required fields.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const imageFileId = image ? (await api.uploadFile(token, image)).id : undefined;
      const result = await api.submitEvent(token, {
        imageFileId,
        coordinatorFirstName: values.coordinatorFirstName,
        coordinatorLastName: values.coordinatorLastName,
        coordinatorEmail: values.coordinatorEmail,
        coordinatorPhone: values.coordinatorPhone || undefined,
        title: values.title || undefined,
        eventType: values.eventType === "Other" ? values.otherEventType || "Other" : values.eventType || undefined,
        startsAt: values.startsAt || undefined,
        endsAt: values.endsAt || undefined,
        location: values.location,
        city: values.city || undefined,
        country: values.country || undefined,
        note: values.note || undefined,
      });
      await lastInput.remember(values);
      setSavedId(result.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The event could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  if (savedId) {
    return (
      <ThankYouScreen
        title="Thank you"
        subtitle="This GBTF event is stored in the database."
        reference={savedId}
        token={token}
        backTitle="Back to Resources"
        onBack={() => router.replace("/resources")}
      />
    );
  }

  return (
    <Screen onRefresh={refreshData} title="GBTF Events" subtitle="Africa">
      {events.length ? (
        <View style={styles.list}>
          <Text style={styles.section}>{translate("Saved events")}</Text>
          {events.map((event) => (
            <View key={event.id} style={styles.event}>
              <Text style={styles.eventTitle}>{event.title || (event.eventType ? translate(event.eventType) : translate("GBTF event"))}</Text>
              <Text style={styles.eventMeta}>
                {[event.coordinatorName, event.startsAt ? event.startsAt.slice(0, 10) : null].filter(Boolean).join(" · ")}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <LastInputBanner visible={lastInput.offer} onUse={applyLast} onDismiss={lastInput.dismiss} />
      <Text style={styles.section}>{translate("Event Coordinator")}</Text>
      <FormField label="First Name" required invalid={showErrors && isBlank(values.coordinatorFirstName)} value={values.coordinatorFirstName} onChangeText={(value) => set("coordinatorFirstName", value)} />
      <FormField label="Last Name" required invalid={showErrors && isBlank(values.coordinatorLastName)} value={values.coordinatorLastName} onChangeText={(value) => set("coordinatorLastName", value)} />
      <FormField
        label="Email"
        required
        invalid={showErrors && isBlank(values.coordinatorEmail)}
        value={values.coordinatorEmail}
        onChangeText={(value) => set("coordinatorEmail", value)}
        keyboardType="email-address"
      />
      <FormField
        label="Phone Number"
        value={values.coordinatorPhone}
        onChangeText={(value) => set("coordinatorPhone", value)}
        keyboardType="phone-pad"
      />
      <Text style={styles.section}>{translate("Event Details")}</Text>
      <FormField label="Event Title" value={values.title} onChangeText={(value) => set("title", value)} />
      <DropdownField
        label="Event type"
        options={eventTypes}
        value={values.eventType}
        onChange={(value) => set("eventType", value)}
      />
      {values.eventType === "Other" ? (
        <FormField label="Other event type" value={values.otherEventType} onChangeText={(value) => set("otherEventType", value)} />
      ) : null}
      <DateField label="Start Date" value={values.startsAt} onChange={(value) => set("startsAt", value)} />
      <DateField label="Finish Date" value={values.endsAt} onChange={(value) => set("endsAt", value)} />
      <FormField label="Location" required invalid={showErrors && isBlank(values.location)} value={values.location} onChangeText={(value) => set("location", value)} />
      <FormField label="City" value={values.city} onChangeText={(value) => set("city", value)} />
      <DropdownField
        label="Country"
        options={countries}
        value={values.country}
        onChange={(value) => set("country", value)}
      />
      <FormField label="Note" value={values.note} onChangeText={(value) => set("note", value)} multiline />
      <PhotoField label="Event Image" photo={image} onChange={setImage} />
      {error ? <Text style={styles.error}>{translate(error)}</Text> : null}
      <Pressable onPress={onSubmit} disabled={busy} style={styles.button}>
        <Text style={styles.buttonText}>{busy ? translate("Saving...") : translate("Save")}</Text>
      </Pressable>
      <CardButton
        title="Open current form or page"
        subtitle="The original Jotform calendar remains available."
        onPress={() => router.push("/pages/calendar")}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { fontSize: 18, fontWeight: "600", color: colors.text, marginTop: 8 },
  error: { color: colors.danger },
  saved: { color: colors.text, fontSize: 16 },
  button: { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "600", fontSize: 16 },
  list: { gap: spacing.sm },
  event: {
    backgroundColor: colors.white,
    borderRadius: 10,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  eventTitle: { color: colors.text, fontWeight: "600" },
  eventMeta: { color: colors.muted, marginTop: 4 },
});
