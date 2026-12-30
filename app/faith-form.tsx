import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Screen } from "../src/components/Screen";
import { DateField, FormField, isBlank, NameFields } from "../src/components/FormField";
import { CardButton } from "../src/components/CardButton";
import { LastInputBanner } from "../src/components/LastInputBanner";
import { SignaturePad, type SignaturePadHandle } from "../src/components/SignaturePad";
import { ThankYouScreen } from "../src/components/ThankYouScreen";
import { faithAgreementLabel } from "../src/content/contracts";
import { statementOfFaithText } from "../src/content/statementOfFaith";
import { useLastFormInput } from "../src/hooks/useLastFormInput";
import { api } from "../src/lib/api";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore } from "../src/store/locale";
import { OfficialDocument } from "../src/components/OfficialDocument";
import { colors } from "../src/theme";

export default function FaithFormScreen() {
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const translate = useLocaleStore((state) => state.t);
  const signatureRef = useRef<SignaturePadHandle>(null);
  const [firstName, setFirstName] = useState(user?.profile?.firstName ?? "");
  const [lastName, setLastName] = useState(user?.profile?.lastName ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [signedAt, setSignedAt] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [faithText, setFaithText] = useState(statementOfFaithText);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [signed, setSigned] = useState(false);
  const lastInput = useLastFormInput<{ firstName?: string; lastName?: string; email?: string }>(token, "faith");

  useEffect(() => {
    if (!token) return;
    api
      .faith(token)
      .then((result) => {
        if (result.body) setFaithText(result.body);
      })
      .catch(() => undefined);
  }, [token]);

  const applyLast = useCallback(() => {
    if (!lastInput.payload) return;
    setFirstName(lastInput.payload.firstName ?? firstName);
    setLastName(lastInput.payload.lastName ?? lastName);
    setEmail(lastInput.payload.email ?? email);
    lastInput.dismiss();
  }, [email, firstName, lastInput, lastName]);

  async function onSubmit() {
    setShowErrors(true);
    if (!token) {
      setError(translate("Sign in is required."));
      return;
    }
    if (isBlank(firstName) || isBlank(lastName) || isBlank(email) || isBlank(signedAt) || !agreed || !signatureRef.current?.hasInk()) {
      setError(translate("Please complete the required fields."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const signature = await api.uploadSignature(token, signatureRef.current.strokes());
      const result = await api.acceptFaith(token, {
        firstName,
        lastName,
        email,
        signedAt,
        agreed: true,
        signatureFileId: signature.id,
      });
      await lastInput.remember({ firstName, lastName, email });
      setSavedId(result.id);
    } catch (err) {
      setError(err instanceof Error ? translate(err.message) : translate("The Statement of Faith could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  if (savedId) {
    return (
      <ThankYouScreen
        title="Thank you"
        subtitle="This Statement of Faith acceptance is stored in the GBTF database."
        reference={savedId}
        token={token}
        pdfPath={`/pdfs/faith/${savedId}`}
        filename={`gbtf-statement-of-faith-${savedId}.pdf`}
        backTitle="Back to Resources"
        onBack={() => router.replace("/resources")}
      />
    );
  }

  return (
    <Screen title="GBTF Statement of Faith" subtitle="Official GBTF doctrinal stand">
      <LastInputBanner visible={lastInput.offer} onUse={applyLast} onDismiss={lastInput.dismiss} />
      <OfficialDocument text={faithText} documentId="statement-of-faith" />
      <Pressable onPress={() => setAgreed((current) => !current)} style={[styles.agree, agreed ? styles.agreeOn : null, showErrors && !agreed ? styles.invalid : null]}>
        <Text style={styles.agreeText}>
          {translate(faithAgreementLabel)}
          <Text style={[styles.star, showErrors && !agreed ? styles.starInvalid : null]}> *</Text>
        </Text>
      </Pressable>
      <NameFields
        firstName={firstName}
        lastName={lastName}
        onFirstName={setFirstName}
        onLastName={setLastName}
        required
        invalid={showErrors && (isBlank(firstName) || isBlank(lastName))}
      />
      <FormField
        label="Email"
        required
        invalid={showErrors && isBlank(email)}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
      />
      <SignaturePad
        ref={signatureRef}
        label="Signature"
        required
        invalid={showErrors && !signed}
        onInkChange={setSigned}
      />
      <DateField label="Date" required invalid={showErrors && isBlank(signedAt)} value={signedAt} onChange={setSignedAt} />
      {error ? <Text style={styles.error}>{translate(error)}</Text> : null}
      <Pressable onPress={onSubmit} disabled={busy} style={styles.button}>
        <Text style={styles.buttonText}>{busy ? translate("Saving...") : translate("Submit")}</Text>
      </Pressable>
      <View>
        <CardButton
          title="Open current form or page"
          subtitle="The original Jotform Statement of Faith remains available."
          onPress={() => router.push("/pages/statement-of-faith")}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { color: colors.text, lineHeight: 22 },
  agree: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 14,
    backgroundColor: colors.white,
  },
  agreeOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  agreeText: { color: colors.text, fontWeight: "600" },
  star: { color: colors.danger, fontWeight: "600" },
  starInvalid: { color: colors.danger },
  invalid: { borderColor: colors.danger },
  error: { color: colors.danger },
  button: { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "600", fontSize: 16 },
});
