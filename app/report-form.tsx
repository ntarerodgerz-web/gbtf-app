import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Screen } from "../src/components/Screen";
import { DateField, DropdownField, FormField, isBlank, NameFields } from "../src/components/FormField";
import { CardButton } from "../src/components/CardButton";
import { LastInputBanner } from "../src/components/LastInputBanner";
import { PhotoField, type PickedPhoto } from "../src/components/PhotoField";
import { ThankYouScreen } from "../src/components/ThankYouScreen";
import { useLastFormInput } from "../src/hooks/useLastFormInput";
import { api } from "../src/lib/api";
import { useDetectedCountry } from "../src/lib/country";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore } from "../src/store/locale";
import {
  continentalAreas,
  continentalDivisions,
  regionalAreas,
  reportQuarters,
  reportRoles,
} from "../src/content/catalog";
import { reportingYears } from "../src/content/contracts";
import { countries } from "../src/content/countries";
import { colors } from "../src/theme";

const reportTypes = {
  "Church Planter": "CHURCH_PLANTER_MONTHLY",
  Trainer: "TRAINER_QUARTERLY",
  "National Coordinator": "NATIONAL_COORDINATOR",
  "Regional Director": "REGIONAL_DIRECTOR",
  "Continent Director": "CONTINENTAL_DIRECTOR",
  Other: "OTHER",
} as const;

type Role = keyof typeof reportTypes;

export default function ReportFormScreen() {
  const params = useLocalSearchParams<{ role?: string; otherRole?: string }>();
  const role = (params.role ?? "Church Planter") as Role;
  const router = useRouter();
  const [otherRole, setOtherRole] = useState(params.otherRole ?? "");
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const language = useLocaleStore((state) => state.language);
  const translate = useLocaleStore((state) => state.t);
  const [values, setValues] = useState({
    firstName: user?.profile?.firstName ?? "",
    lastName: user?.profile?.lastName ?? "",
    email: user?.email ?? "",
    phone: user?.profile?.phone ?? "",
    churchName: "",
    street: "",
    line2: "",
    cell: "",
    subcounty: "",
    city: "",
    state: "",
    postal: "",
    country: "",
    continentalDivision: "",
    reportedOn: "",
    peopleSaved: "",
    peopleBaptized: "",
    activities: "",
    testimony: "",
    prayerRequest: "",
    quarter: "",
    year: "",
    trainingDate: "",
    coursesCovered: "",
    courseCount: "",
    studentCount: "",
    salvations: "",
    baptisms: "",
    newTrainers: "",
    totalTrainers: "",
    newChurchesPlanters: "",
    totalChurchesPlanters: "",
    churchPlanterCount: "",
    nationalCoordinatorCount: "",
    areaOfOperation: "",
  });
  const [images, setImages] = useState<(PickedPhoto | null)[]>([null, null, null]);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const lastInput = useLastFormInput<typeof values>(token, `report:${role}`);
  const setCountry = useCallback((country: string) => {
    setValues((current) => (current.country ? current : { ...current, country }));
  }, []);
  useDetectedCountry(values.country, setCountry);

  useEffect(() => {
    setOtherRole(params.otherRole ?? "");
    setValues({
      firstName: user?.profile?.firstName ?? "",
      lastName: user?.profile?.lastName ?? "",
      email: user?.email ?? "",
      phone: user?.profile?.phone ?? "",
      churchName: "",
      street: "",
      line2: "",
      cell: "",
      subcounty: "",
      city: "",
      state: "",
      postal: "",
      country: user?.profile?.countryName && (countries as readonly string[]).includes(user.profile.countryName) ? user.profile.countryName : "",
      continentalDivision: "",
      reportedOn: "",
      peopleSaved: "",
      peopleBaptized: "",
      activities: "",
      testimony: "",
      prayerRequest: "",
      quarter: "",
      year: "",
      trainingDate: "",
      coursesCovered: "",
      courseCount: "",
      studentCount: "",
      salvations: "",
      baptisms: "",
      newTrainers: "",
      totalTrainers: "",
      newChurchesPlanters: "",
      totalChurchesPlanters: "",
      churchPlanterCount: "",
      nationalCoordinatorCount: "",
      areaOfOperation: "",
    });
    setImages([null, null, null]);
    setError(null);
    setSavedId(null);
    setShowErrors(false);
  }, [role, params.otherRole]);

  function set(key: keyof typeof values, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function numberOrUndefined(value: string) {
    if (!value.trim()) return undefined;
    return Number(value);
  }

  function locationOrUndefined() {
    if (!values.street && !values.city && !values.country) return undefined;
    return {
      street: values.street,
      line2: values.line2,
      cell: values.cell,
      subcounty: values.subcounty,
      city: values.city,
      state: values.state,
      postal: values.postal,
      country: values.country,
    };
  }

  function missingRequired() {
    if (role === "Other") return isBlank(otherRole);
    if (isBlank(values.firstName) || isBlank(values.lastName)) return true;
    if (role === "Church Planter") {
      return (
        isBlank(values.phone) ||
        isBlank(values.churchName) ||
        isBlank(values.street) ||
        isBlank(values.city) ||
        isBlank(values.country) ||
        isBlank(values.continentalDivision) ||
        isBlank(values.reportedOn) ||
        isBlank(values.peopleSaved) ||
        isBlank(values.peopleBaptized) ||
        isBlank(values.activities)
      );
    }
    return false;
  }

  const applyLast = useCallback(() => {
    if (!lastInput.payload) return;
    setValues((current) => ({ ...current, ...lastInput.payload }));
    lastInput.dismiss();
  }, [lastInput]);

  async function onSubmit() {
    setShowErrors(true);
    if (!token) {
      setError("Sign in is required.");
      return;
    }
    if (missingRequired()) {
      setError("Please complete the required fields.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const reportType = reportTypes[role] ?? "OTHER";
      let body: Record<string, unknown> = { reportType };
      if (reportType === "CHURCH_PLANTER_MONTHLY") {
        body = {
          reportType,
          churchPlanter: {
            firstName: values.firstName,
            lastName: values.lastName,
            email: values.email,
            phone: values.phone,
            churchName: values.churchName,
            location: {
              street: values.street,
              cell: values.cell,
              subcounty: values.subcounty,
              city: values.city,
              state: values.state,
              country: values.country,
            },
            continentalDivision: values.continentalDivision,
            reportedOn: values.reportedOn,
            peopleSaved: Number(values.peopleSaved || 0),
            peopleBaptized: Number(values.peopleBaptized || 0),
            activities: values.activities,
            testimony: values.testimony,
            prayerRequest: values.prayerRequest,
          },
        };
      } else if (reportType === "TRAINER_QUARTERLY") {
        body = {
          reportType,
          trainer: {
            firstName: values.firstName,
            lastName: values.lastName,
            email: values.email,
            phone: values.phone,
            quarter: values.quarter || undefined,
            year: values.year,
            location: locationOrUndefined(),
            trainingDate: values.trainingDate || undefined,
            coursesCovered: values.coursesCovered,
            courseCount: numberOrUndefined(values.courseCount),
            studentCount: numberOrUndefined(values.studentCount),
          },
        };
      } else if (reportType === "NATIONAL_COORDINATOR") {
        body = { reportType, national: ministryBody(true) };
      } else if (reportType === "REGIONAL_DIRECTOR") {
        body = { reportType, regional: directorBody() };
      } else if (reportType === "CONTINENTAL_DIRECTOR") {
        body = { reportType, continental: directorBody() };
      } else {
        body = { reportType: "OTHER", otherRoleDescription: otherRole.trim() };
      }
      const attachmentFileIds = [];
      for (const image of images) {
        if (image) attachmentFileIds.push((await api.uploadFile(token, image)).id);
      }
      const result = await api.submitReport(token, { ...body, attachmentFileIds, language });
      await lastInput.remember(values);
      setSyncing(result.syncStatus === "PENDING");
      setSavedId(result.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The report could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  function ministryBody(includeTotalPlanters: boolean) {
    return {
      firstName: values.firstName,
      lastName: values.lastName,
      email: values.email,
      phone: values.phone,
      quarter: values.quarter || undefined,
      year: values.year,
      location: locationOrUndefined(),
      salvations: numberOrUndefined(values.salvations),
      baptisms: numberOrUndefined(values.baptisms),
      newTrainers: numberOrUndefined(values.newTrainers),
      totalTrainers: numberOrUndefined(values.totalTrainers),
      newChurchesPlanters: numberOrUndefined(values.newChurchesPlanters),
      totalChurchesPlanters: includeTotalPlanters ? numberOrUndefined(values.totalChurchesPlanters) : undefined,
      coursesCovered: values.coursesCovered,
      courseCount: numberOrUndefined(values.courseCount),
      studentCount: numberOrUndefined(values.studentCount),
    };
  }

  function directorBody() {
    return {
      ...ministryBody(false),
      areaOfOperation: values.areaOfOperation,
      churchPlanterCount: numberOrUndefined(values.churchPlanterCount),
      nationalCoordinatorCount: numberOrUndefined(values.nationalCoordinatorCount),
    };
  }

  if (savedId) {
    return (
      <ThankYouScreen
        title="Thank you"
        subtitle={user?.isDemo ? "This sample report is stored in the demo area." : "This report is stored in the GBTF database."}
        detail={syncing ? translate("A copy is being sent to Jotform.") : undefined}
        reference={savedId}
        token={token}
        pdfPath={`/pdfs/reports/${savedId}`}
        filename={`gbtf-report-${savedId}.pdf`}
        backTitle="Back to Reports"
        onBack={() => router.replace("/reports?view=mine")}
      />
    );
  }

  return (
    <Screen title="GBTF Reports" subtitle="Select your GBTF Role first">
      <LastInputBanner visible={lastInput.offer} onUse={applyLast} onDismiss={lastInput.dismiss} />
      <DropdownField
        label="Select your GBTF Role first"
        required
        invalid={showErrors && isBlank(role)}
        options={reportRoles}
        value={role}
        onChange={(next) => router.replace({ pathname: "/report-form", params: { role: next, otherRole } })}
      />
      {role === "Other" ? (
        <FormField
          label="Describe your GBTF role"
          required
          invalid={showErrors && isBlank(otherRole)}
          value={otherRole}
          onChangeText={setOtherRole}
        />
      ) : (
        <>
          <NameFields
            label={role === "Church Planter" ? "Church planter name" : "Name"}
            firstName={values.firstName}
            lastName={values.lastName}
            onFirstName={(value) => set("firstName", value)}
            onLastName={(value) => set("lastName", value)}
            required
            invalid={showErrors && (isBlank(values.firstName) || isBlank(values.lastName))}
          />
          <FormField
            label={role === "Church Planter" ? "Church planter email" : "Email"}
            value={values.email}
            onChangeText={(value) => set("email", value)}
            keyboardType="email-address"
          />
          <FormField
            label={role === "Church Planter" ? "Church planter telephone" : "Phone"}
            required={role === "Church Planter"}
            invalid={showErrors && role === "Church Planter" && isBlank(values.phone)}
            value={values.phone}
            onChangeText={(value) => set("phone", value)}
            keyboardType="phone-pad"
          />
        </>
      )}

      {role === "Church Planter" ? (
        <>
          <Text style={styles.section}>{translate("Details of the church plant")}</Text>
          <FormField
            label="Name of the church"
            required
            invalid={showErrors && isBlank(values.churchName)}
            value={values.churchName}
            onChangeText={(value) => set("churchName", value)}
          />
          <FormField
            label="Street Address / Plot / Village"
            required
            invalid={showErrors && isBlank(values.street)}
            value={values.street}
            onChangeText={(value) => set("street", value)}
          />
          <FormField label="Cell / Zone / Parish" value={values.cell} onChangeText={(value) => set("cell", value)} />
          <FormField
            label="Subcounty / Div / Sector"
            value={values.subcounty}
            onChangeText={(value) => set("subcounty", value)}
          />
          <FormField
            label="City / District"
            required
            invalid={showErrors && isBlank(values.city)}
            value={values.city}
            onChangeText={(value) => set("city", value)}
          />
          <FormField label="State / Province" value={values.state} onChangeText={(value) => set("state", value)} />
          <DropdownField
            label="Country"
            required
            invalid={showErrors && isBlank(values.country)}
            options={countries}
            value={values.country}
            onChange={(value) => set("country", value)}
          />
          <DropdownField
            label="Continental division"
            required
            invalid={showErrors && isBlank(values.continentalDivision)}
            options={continentalDivisions}
            value={values.continentalDivision}
            onChange={(value) => set("continentalDivision", value)}
          />
          <Text style={styles.section}>{translate("Report details")}</Text>
          <DateField
            label="Time of reporting"
            required
            invalid={showErrors && isBlank(values.reportedOn)}
            value={values.reportedOn}
            onChange={(value) => set("reportedOn", value)}
          />
          <FormField
            label="Number of people saved"
            required
            invalid={showErrors && isBlank(values.peopleSaved)}
            value={values.peopleSaved}
            onChangeText={(value) => set("peopleSaved", value)}
            keyboardType="number-pad"
          />
          <FormField
            label="Number of people baptized"
            required
            invalid={showErrors && isBlank(values.peopleBaptized)}
            value={values.peopleBaptized}
            onChangeText={(value) => set("peopleBaptized", value)}
            keyboardType="number-pad"
          />
          <FormField
            label="Activities"
            required
            invalid={showErrors && isBlank(values.activities)}
            value={values.activities}
            onChangeText={(value) => set("activities", value)}
            multiline
          />
          <FormField label="Testimony" value={values.testimony} onChangeText={(value) => set("testimony", value)} multiline />
          <FormField
            label="Prayer request"
            value={values.prayerRequest}
            onChangeText={(value) => set("prayerRequest", value)}
            multiline
          />
        </>
      ) : null}

      {role !== "Church Planter" && role !== "Other" ? (
        <>
          <DropdownField
            label="Reporting Quarter"
            options={reportQuarters}
            value={values.quarter}
            onChange={(value) => set("quarter", value)}
          />
          <DropdownField
            label="Reporting year"
            options={reportingYears}
            value={values.year}
            onChange={(value) => set("year", value)}
          />
          {role === "Trainer" ? (
            <DateField label="Date" value={values.trainingDate} onChange={(value) => set("trainingDate", value)} />
          ) : null}
          <Text style={styles.section}>
            {translate(role === "Trainer" ? "Training Location" : role === "National Coordinator" ? "Location" : "Address")}
          </Text>
          <FormField label="Street Address" value={values.street} onChangeText={(value) => set("street", value)} />
          <FormField
            label="Street Address Line 2"
            value={values.line2}
            onChangeText={(value) => set("line2", value)}
          />
          <FormField label="City/District" value={values.city} onChangeText={(value) => set("city", value)} />
          <FormField label="Region / Province" value={values.state} onChangeText={(value) => set("state", value)} />
          <FormField
            label="Postal / Zip Code"
            value={values.postal}
            onChangeText={(value) => set("postal", value)}
          />
          <DropdownField
            label="Country"
            options={countries}
            value={values.country}
            onChange={(value) => set("country", value)}
          />
          {role === "Regional Director" || role === "Continent Director" ? (
            <>
              <DropdownField
                label={role === "Regional Director" ? "Area of Operation/Region" : "Area of Operation"}
                options={role === "Regional Director" ? regionalAreas : continentalAreas}
                value={
                  (role === "Regional Director" ? regionalAreas : continentalAreas).some(
                    (option) => option === values.areaOfOperation,
                  )
                    ? values.areaOfOperation
                    : values.areaOfOperation
                      ? "Other"
                      : ""
                }
                onChange={(value) => set("areaOfOperation", value)}
              />
              {values.areaOfOperation === "Other" ||
              (Boolean(values.areaOfOperation) &&
                !(role === "Regional Director" ? regionalAreas : continentalAreas).some(
                  (option) => option === values.areaOfOperation,
                )) ? (
                <FormField
                  label="Describe the area of operation"
                  value={values.areaOfOperation === "Other" ? "" : values.areaOfOperation}
                  onChangeText={(value) => set("areaOfOperation", value || "Other")}
                />
              ) : null}
            </>
          ) : null}
          {role !== "Trainer" ? (
            <>
              <FormField label="Salvations" value={values.salvations} onChangeText={(value) => set("salvations", value)} keyboardType="number-pad" />
              <FormField label="Baptisms" value={values.baptisms} onChangeText={(value) => set("baptisms", value)} keyboardType="number-pad" />
              <FormField label="New Trainers" value={values.newTrainers} onChangeText={(value) => set("newTrainers", value)} keyboardType="number-pad" />
              <FormField label="Total Trainers" value={values.totalTrainers} onChangeText={(value) => set("totalTrainers", value)} keyboardType="number-pad" />
              <FormField
                label="New Churches/Planters"
                value={values.newChurchesPlanters}
                onChangeText={(value) => set("newChurchesPlanters", value)}
                keyboardType="number-pad"
              />
              {role === "National Coordinator" ? (
                <FormField
                  label="Total Churches/Planters"
                  value={values.totalChurchesPlanters}
                  onChangeText={(value) => set("totalChurchesPlanters", value)}
                  keyboardType="number-pad"
                />
              ) : (
                <>
                  <FormField
                    label="Number of Churches/Planters"
                    value={values.churchPlanterCount}
                    onChangeText={(value) => set("churchPlanterCount", value)}
                    keyboardType="number-pad"
                  />
                  <FormField
                    label="Number of National Coordnators"
                    value={values.nationalCoordinatorCount}
                    onChangeText={(value) => set("nationalCoordinatorCount", value)}
                    keyboardType="number-pad"
                  />
                </>
              )}
            </>
          ) : null}
          <FormField label="Course(s) covered" value={values.coursesCovered} onChangeText={(value) => set("coursesCovered", value)} multiline />
          <FormField label="Number of courses" value={values.courseCount} onChangeText={(value) => set("courseCount", value)} keyboardType="number-pad" />
          <FormField label="Number of students" value={values.studentCount} onChangeText={(value) => set("studentCount", value)} keyboardType="number-pad" />
        </>
      ) : null}

      {role === "Church Planter" || role === "Trainer" ? (
        <>
          <Text style={styles.section}>{translate(role === "Church Planter" ? "Images" : "Class photos")}</Text>
          {images.map((image, index) => (
            <PhotoField
              key={index}
              label={role === "Church Planter" ? `Image ${index + 1}` : `Class photo ${index + 1}`}
              photo={image}
              onChange={(photo) =>
                setImages((current) => current.map((item, itemIndex) => (itemIndex === index ? photo : item)))
              }
            />
          ))}
        </>
      ) : null}
      {error ? <Text style={styles.error}>{translate(error)}</Text> : null}
      <Pressable onPress={onSubmit} disabled={busy} style={styles.button}>
        <Text style={styles.buttonText}>{busy ? translate("Saving...") : translate("Submit")}</Text>
      </Pressable>
      <View>
        <CardButton
          title="Open current form or page"
          subtitle="Images and the original Jotform report remain available."
          onPress={() => router.push("/pages/reports")}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { fontSize: 18, fontWeight: "600", color: colors.text, marginTop: 8 },
  error: { color: colors.danger },
  saved: { color: colors.text, fontSize: 16 },
  button: { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "600", fontSize: 16 },
});
