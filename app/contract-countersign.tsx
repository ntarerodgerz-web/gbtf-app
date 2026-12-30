import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Screen } from "../src/components/Screen";
import { DateField, isBlank, NameFields } from "../src/components/FormField";
import { SignaturePad, type SignaturePadHandle } from "../src/components/SignaturePad";
import { ThankYouScreen } from "../src/components/ThankYouScreen";
import { api } from "../src/lib/api";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore } from "../src/store/locale";
import { dashboardOnProfile } from "../src/components/Dashboard";
import { OfficialDocument } from "../src/components/OfficialDocument";
import { colors } from "../src/theme";

export default function ContractCountersignScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const translate = useLocaleStore((state) => state.t);
  const signatureRef = useRef<SignaturePadHandle>(null);
  const [contract, setContract] = useState<{
    id: string;
    title: string;
    body: string;
    signerFirstName: string;
    signerLastName: string;
    signedAt: string;
    status: string;
  } | null>(null);
  const [firstName, setFirstName] = useState(user?.profile?.firstName ?? "");
  const [lastName, setLastName] = useState(user?.profile?.lastName ?? "");
  const [signedAt, setSignedAt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; status: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [signed, setSigned] = useState(false);

  const refreshData = useCallback(() => {
    if (!token || !id) return;
    return api
      .signedContract(token, id)
      .then((result) => setContract(result.contract))
      .catch((err) => setError(err instanceof Error ? err.message : "This contract could not be opened."));
  }, [token, id]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  async function onSubmit() {
    setShowErrors(true);
    if (!token || !id) {
      setError("Sign in is required.");
      return;
    }
    if (isBlank(firstName) || isBlank(lastName) || isBlank(signedAt) || !signatureRef.current?.hasInk()) {
      setError("Please complete the required fields.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const signature = await api.uploadSignature(token, signatureRef.current.strokes());
      const result = await api.countersignContract(token, id, {
        representativeFirstName: firstName,
        representativeLastName: lastName,
        representativeSignedAt: signedAt,
        representativeSignatureFileId: signature.id,
      });
      setSaved(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The representative signature could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  if (saved) {
    return (
      <ThankYouScreen
        title="Thank you"
        subtitle="The authorized representative signature is saved. This Associate Agreement is now complete."
        status="Complete"
        reference={saved.id}
        token={token}
        pdfPath={`/pdfs/contracts/${saved.id}`}
        filename={`gbtf-contract-${saved.id}.pdf`}
        backTitle={dashboardOnProfile(user) ? "Back to Profile" : "Back to Home"}
        onBack={() => router.replace(dashboardOnProfile(user) ? "/(tabs)/profile" : "/(tabs)")}
      />
    );
  }

  return (
    <Screen onRefresh={refreshData} title="Authorized GBTF Representative" subtitle="Add your details, signature, and date to complete this agreement.">
      {contract ? (
        <>
          <Text style={styles.meta}>
            {contract.signerFirstName} {contract.signerLastName} · {translate("Signed on")} {String(contract.signedAt).slice(0, 10)}
          </Text>
          <OfficialDocument text={contract.body} documentId={`signed-contract:${contract.id}`} />
        </>
      ) : null}
      <NameFields
        label="Authorized GBTF Representative Name"
        firstName={firstName}
        lastName={lastName}
        onFirstName={setFirstName}
        onLastName={setLastName}
        required
        invalid={showErrors && (isBlank(firstName) || isBlank(lastName))}
      />
      <SignaturePad
        ref={signatureRef}
        label="Authorized GBTF Representative Signature"
        required
        invalid={showErrors && !signed}
        onInkChange={setSigned}
      />
      <DateField
        label="Authorized GBTF Representative Date"
        required
        invalid={showErrors && isBlank(signedAt)}
        value={signedAt}
        onChange={setSignedAt}
      />
      {error ? <Text style={styles.error}>{translate(error)}</Text> : null}
      <Pressable onPress={onSubmit} disabled={busy} style={styles.button}>
        <Text style={styles.buttonText}>{busy ? translate("Saving...") : translate("Submit")}</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  meta: { color: colors.text, fontWeight: "600" },
  body: { color: colors.text, lineHeight: 22 },
  error: { color: colors.danger },
  button: { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "600", fontSize: 16 },
});
