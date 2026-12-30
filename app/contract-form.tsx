import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Screen } from "../src/components/Screen";
import { DateField, DropdownField, isBlank, NameFields } from "../src/components/FormField";
import { CardButton } from "../src/components/CardButton";
import { LastInputBanner } from "../src/components/LastInputBanner";
import { SignaturePad, type SignaturePadHandle } from "../src/components/SignaturePad";
import { ThankYouScreen } from "../src/components/ThankYouScreen";
import {
  associateContractAcknowledgment,
  contractByKind,
  contractPositions,
  contractYears,
  type ContractTemplateContent,
} from "../src/content/contracts";
import { useLastFormInput } from "../src/hooks/useLastFormInput";
import { api } from "../src/lib/api";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore } from "../src/store/locale";
import { OfficialDocument } from "../src/components/OfficialDocument";
import { colors } from "../src/theme";

export default function ContractFormScreen() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const translate = useLocaleStore((state) => state.t);
  const signatureRef = useRef<SignaturePadHandle>(null);
  const [template, setTemplate] = useState<ContractTemplateContent | null>(contractByKind(kind ?? "") ?? null);
  const [firstName, setFirstName] = useState(user?.profile?.firstName ?? "");
  const [lastName, setLastName] = useState(user?.profile?.lastName ?? "");
  const [signedAt, setSignedAt] = useState("");
  const [calendarYear, setCalendarYear] = useState("");
  const [position, setPosition] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; status: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [signed, setSigned] = useState(false);
  const lastInput = useLastFormInput<{
    firstName?: string;
    lastName?: string;
    calendarYear?: string;
    position?: string;
  }>(token, `contract:${kind ?? ""}`);

  useEffect(() => {
    setSignedAt("");
    setCalendarYear("");
    setPosition("");
    setAcknowledged(false);
    setError(null);
    setSaved(null);
    setShowErrors(false);
    setSigned(false);
    signatureRef.current?.clear();
    setTemplate(contractByKind(kind ?? "") ?? null);
    if (!token || !kind) return;
    api
      .contracts(token)
      .then((result) => {
        const match = result.templates.find((item) => item.kind === kind);
        if (!match) return;
        setTemplate({
          kind: match.kind as ContractTemplateContent["kind"],
          title: match.title,
          jotformFormId: match.jotformFormId ?? "",
          body: match.body,
          commitment: match.commitment ?? undefined,
          needsYear: match.needsYear,
          needsPosition: match.needsPosition,
          needsRepresentative: match.needsRepresentative,
          needsAcknowledgment: match.needsAcknowledgment,
        });
      })
      .catch(() => undefined);
  }, [token, kind]);

  const commitment = useMemo(() => {
    if (!template?.commitment) return null;
    return template.commitment.replace("{firstName}", firstName).replace("{lastName}", lastName);
  }, [template, firstName, lastName]);

  const applyLast = useCallback(() => {
    if (!lastInput.payload) return;
    setFirstName(lastInput.payload.firstName ?? firstName);
    setLastName(lastInput.payload.lastName ?? lastName);
    setCalendarYear(lastInput.payload.calendarYear ?? "");
    setPosition(lastInput.payload.position ?? "");
    lastInput.dismiss();
  }, [firstName, lastInput, lastName]);

  async function onSubmit() {
    setShowErrors(true);
    if (!token || !template) {
      setError(translate("Sign in is required."));
      return;
    }
    if (
      isBlank(firstName) ||
      isBlank(lastName) ||
      isBlank(signedAt) ||
      (template.needsYear && isBlank(calendarYear)) ||
      (template.needsPosition && isBlank(position)) ||
      (template.needsAcknowledgment && !acknowledged) ||
      !signatureRef.current?.hasInk()
    ) {
      setError(translate("Please complete the required fields."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const signature = await api.uploadSignature(token, signatureRef.current.strokes());
      const result = await api.signContract(token, {
        kind: template.kind,
        signerFirstName: firstName,
        signerLastName: lastName,
        signedAt,
        signatureFileId: signature.id,
        calendarYear: calendarYear || undefined,
        position: position || undefined,
        acknowledged,
      });
      await lastInput.remember({ firstName, lastName, calendarYear, position });
      setSaved(result);
    } catch (err) {
      setError(err instanceof Error ? translate(err.message) : translate("The contract could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  if (!template) {
    return (
      <Screen title="Contract not found">
        <Text>{translate("This GBTF contract is not in the current catalogue.")}</Text>
      </Screen>
    );
  }

  if (saved) {
    const pending = saved.status === "PENDING";
    return (
      <ThankYouScreen
        title="Thank you"
        subtitle={
          pending
            ? "Your signature is saved. The authorized GBTF representative has been notified and must sign before this agreement is complete."
            : "This signed contract is stored in the GBTF database."
        }
        status={pending ? "Pending representative signature" : "Complete"}
        reference={saved.id}
        token={token}
        pdfPath={`/pdfs/contracts/${saved.id}`}
        filename={`gbtf-contract-${saved.id}.pdf`}
        backTitle="Back to Contracts"
        onBack={() => router.replace("/pages/contracts")}
      />
    );
  }

  return (
    <Screen title={template.title} subtitle="Official GBTF contract wording is shown below.">
      <LastInputBanner visible={lastInput.offer} onUse={applyLast} onDismiss={lastInput.dismiss} />
      <OfficialDocument text={template.body} documentId={`contract:${template.kind}`} />
      {commitment ? <OfficialDocument text={commitment} documentId={`contract-commitment:${template.kind}`} /> : null}
      {template.needsYear ? (
        <DropdownField
          label={template.kind === "AFRICA_CHARITABLE_FUNDS_ADMINISTRATOR" ? "Yearly Contract for year" : "For the calendar year"}
          required
          invalid={showErrors && isBlank(calendarYear)}
          options={contractYears}
          value={calendarYear}
          onChange={setCalendarYear}
        />
      ) : null}
      <NameFields
        firstName={firstName}
        lastName={lastName}
        onFirstName={setFirstName}
        onLastName={setLastName}
        required
        invalid={showErrors && (isBlank(firstName) || isBlank(lastName))}
      />
      {template.needsPosition ? (
        <DropdownField
          label="Position"
          required
          invalid={showErrors && isBlank(position)}
          options={contractPositions}
          value={position}
          onChange={setPosition}
        />
      ) : null}
      <SignaturePad
        ref={signatureRef}
        label="Signature"
        required
        invalid={showErrors && !signed}
        onInkChange={setSigned}
      />
      <DateField
        label={template.kind === "REGIONAL_COORDINATOR_YEARLY" ? "Signing Date" : "Date"}
        required
        invalid={showErrors && isBlank(signedAt)}
        value={signedAt}
        onChange={setSignedAt}
      />
      {template.needsRepresentative ? (
        <Text style={styles.pendingNote}>
          {translate("After you submit, the authorized GBTF representative will be notified to add their name, signature, and date.")}
        </Text>
      ) : null}
      {template.needsAcknowledgment ? (
        <Pressable
          onPress={() => setAcknowledged((current) => !current)}
          style={[styles.agree, acknowledged ? styles.agreeOn : null, showErrors && !acknowledged ? styles.invalid : null]}
        >
          <Text style={styles.agreeText}>
            {translate(associateContractAcknowledgment)}
            <Text style={[styles.star, showErrors && !acknowledged ? styles.starInvalid : null]}> *</Text>
          </Text>
        </Pressable>
      ) : null}
      {error ? <Text style={styles.error}>{translate(error)}</Text> : null}
      <Pressable onPress={onSubmit} disabled={busy} style={styles.button}>
        <Text style={styles.buttonText}>{busy ? translate("Saving...") : translate("Submit")}</Text>
      </Pressable>
      {template.jotformFormId ? (
        <View>
          <CardButton
            title="Open current form or page"
            subtitle="The original Jotform signing form remains available."
            onPress={() =>
              router.push({ pathname: "/portal", params: { url: `https://form.jotform.com/${template.jotformFormId}` } })
            }
          />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { color: colors.text, lineHeight: 22 },
  commitment: { color: colors.text, fontWeight: "600", lineHeight: 22 },
  pendingNote: { color: colors.muted, lineHeight: 20 },
  agree: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 14,
    backgroundColor: colors.white,
  },
  agreeOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  agreeText: { color: colors.text, lineHeight: 20 },
  star: { color: colors.danger, fontWeight: "600" },
  starInvalid: { color: colors.danger },
  invalid: { borderColor: colors.danger },
  error: { color: colors.danger },
  button: { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "600", fontSize: 16 },
});
