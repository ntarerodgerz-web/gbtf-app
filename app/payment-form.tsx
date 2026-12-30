import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import { Screen } from "../src/components/Screen";
import { ChoiceField, DateField, DropdownField, FormField, isBlank, NameFields } from "../src/components/FormField";
import { countries } from "../src/content/countries";
import { LastInputBanner } from "../src/components/LastInputBanner";
import { ThankYouScreen } from "../src/components/ThankYouScreen";
import { useLastFormInput } from "../src/hooks/useLastFormInput";
import { api } from "../src/lib/api";
import { useDetectedCountry } from "../src/lib/country";
import { clearFormDraft, loadFormDraft, saveFormDraft } from "../src/lib/drafts";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore } from "../src/store/locale";
import { colors } from "../src/theme";

const currencies = ["UGX", "USD", "KES", "TZS", "RWF", "BIF", "SSP", "ETB", "GHS", "LRD", "EUR", "Other"] as const;
const methods = ["Mobile Money", "Bank Transfer", "Cash", "Other"] as const;

export default function PaymentFormScreen() {
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const translate = useLocaleStore((state) => state.t);
  const [values, setValues] = useState({
    uniquePaymentReference: "",
    recipientFirstName: "",
    recipientLastName: "",
    recipientEmail: "",
    recipientCountry: "",
    paymentAmountUsd: "1",
    amountLocalCurrency: "",
    currencySent: "",
    otherCurrency: "",
    paymentDate: "",
    paymentMethod: "",
    otherPaymentMethod: "",
    transactionReference: "",
    managerFirstName: user?.profile?.firstName ?? "",
    managerLastName: user?.profile?.lastName ?? "",
    managerEmail: user?.email ?? "",
    initiatorVerified: "",
    notes: "",
    termsAccepted: false,
  });
  const lastInput = useLastFormInput<typeof values>(token, "payment-initiation");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [saved, setSaved] = useState<{ id: string; uniquePaymentReference: string } | null>(null);

  useDetectedCountry(values.recipientCountry, (country) => set("recipientCountry", country));

  useEffect(() => {
    loadFormDraft<typeof values>("payment-initiation").then((draft) => {
      if (draft) setValues((current) => ({ ...current, ...draft }));
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    saveFormDraft("payment-initiation", values).catch(() => undefined);
  }, [values]);

  function set<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function applyLast() {
    if (!lastInput.payload) return;
    setValues((current) => ({ ...current, ...lastInput.payload }));
    lastInput.dismiss();
  }

  const canInitiate = Boolean(user?.roles.includes("super_administrator") || user?.roles.includes("financial_manager") || user?.permissions.includes("payments.initiate"));

  async function onSubmit() {
    setShowErrors(true);
    if (!token) {
      setError("Sign in is required.");
      return;
    }
    if (!canInitiate) {
      setError("Only a financial manager can record a payment.");
      return;
    }
    const currency = values.currencySent === "Other" ? values.otherCurrency : values.currencySent;
    const method = values.paymentMethod === "Other" ? values.otherPaymentMethod : values.paymentMethod;
    if (
      isBlank(values.uniquePaymentReference) ||
      isBlank(values.recipientFirstName) ||
      isBlank(values.recipientLastName) ||
      isBlank(values.recipientEmail) ||
      isBlank(values.recipientCountry) ||
      isBlank(values.paymentAmountUsd) ||
      isBlank(currency) ||
      isBlank(values.paymentDate) ||
      isBlank(method) ||
      isBlank(values.managerFirstName) ||
      isBlank(values.managerLastName) ||
      isBlank(values.managerEmail) ||
      values.initiatorVerified !== "Verified before sending" ||
      !values.termsAccepted
    ) {
      setError("Please complete the required fields.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api.submitPayment(token, {
        uniquePaymentReference: values.uniquePaymentReference,
        recipientFirstName: values.recipientFirstName,
        recipientLastName: values.recipientLastName,
        recipientEmail: values.recipientEmail,
        recipientCountry: values.recipientCountry,
        paymentAmountUsd: Number(values.paymentAmountUsd),
        amountLocalCurrency: values.amountLocalCurrency ? Number(values.amountLocalCurrency) : undefined,
        currencySent: currency,
        paymentDate: values.paymentDate,
        paymentMethod: method,
        transactionReference: values.transactionReference || undefined,
        managerFirstName: values.managerFirstName,
        managerLastName: values.managerLastName,
        managerEmail: values.managerEmail,
        initiatorVerified: true,
        notes: values.notes || undefined,
        termsAccepted: true,
      });
      await api.saveLastFormInput(token, "payment-initiation", values).catch(() => undefined);
      await clearFormDraft("payment-initiation").catch(() => undefined);
      setSaved({ id: result.payment.id, uniquePaymentReference: result.payment.uniquePaymentReference });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The payment could not be recorded.");
    } finally {
      setBusy(false);
    }
  }

  if (saved) {
    return (
      <ThankYouScreen
        title="Thank you"
        subtitle="The payment is recorded. The funds receiver has been asked to review and sign the receipt."
        reference={saved.uniquePaymentReference}
        token={token}
        backTitle="Back to Home"
        onBack={() => router.replace("/(tabs)")}
      />
    );
  }

  return (
    <Screen title="GBTF Payment Initiation Form" subtitle="Enter the payment details, verify them, and submit to initiate sending funds.">
      <LastInputBanner visible={lastInput.offer} onUse={applyLast} onDismiss={lastInput.dismiss} />
      {!canInitiate ? <Text style={styles.error}>{translate("Only a financial manager can record a payment.")}</Text> : null}
      <FormField label="Unique Payment Reference" required invalid={showErrors && isBlank(values.uniquePaymentReference)} value={values.uniquePaymentReference} onChangeText={(value) => set("uniquePaymentReference", value)} />
      <NameFields
        label="Recipient Full Name"
        firstName={values.recipientFirstName}
        lastName={values.recipientLastName}
        onFirstName={(value) => set("recipientFirstName", value)}
        onLastName={(value) => set("recipientLastName", value)}
        required
        invalid={showErrors && (isBlank(values.recipientFirstName) || isBlank(values.recipientLastName))}
      />
      <FormField label="Recipient Email" required invalid={showErrors && isBlank(values.recipientEmail)} value={values.recipientEmail} onChangeText={(value) => set("recipientEmail", value)} keyboardType="email-address" />
      <DropdownField label="Recipient Country" required invalid={showErrors && isBlank(values.recipientCountry)} options={countries} value={values.recipientCountry} onChange={(value) => set("recipientCountry", value)} />
      <FormField label="Payment Amount" required invalid={showErrors && isBlank(values.paymentAmountUsd)} value={values.paymentAmountUsd} onChangeText={(value) => set("paymentAmountUsd", value)} keyboardType="number-pad" placeholder="1 USD" />
      <FormField label="Amount in Local Currency" value={values.amountLocalCurrency} onChangeText={(value) => set("amountLocalCurrency", value)} keyboardType="number-pad" placeholder="e.g., 23" />
      <DropdownField label="Currency Sent" required invalid={showErrors && isBlank(values.currencySent)} options={[...currencies]} value={values.currencySent} onChange={(value) => set("currencySent", value)} />
      {values.currencySent === "Other" ? (
        <FormField label="Currency Sent" required invalid={showErrors && isBlank(values.otherCurrency)} value={values.otherCurrency} onChangeText={(value) => set("otherCurrency", value)} />
      ) : null}
      <DateField label="Payment Date" required invalid={showErrors && isBlank(values.paymentDate)} value={values.paymentDate} onChange={(value) => set("paymentDate", value)} />
      <ChoiceField label="Payment Method" required invalid={showErrors && isBlank(values.paymentMethod)} options={[...methods]} value={values.paymentMethod} onChange={(value) => set("paymentMethod", value)} />
      {values.paymentMethod === "Other" ? (
        <FormField label="Payment Method" required invalid={showErrors && isBlank(values.otherPaymentMethod)} value={values.otherPaymentMethod} onChangeText={(value) => set("otherPaymentMethod", value)} />
      ) : null}
      <FormField label="Transaction Reference (if available)" value={values.transactionReference} onChangeText={(value) => set("transactionReference", value)} />
      <NameFields
        label="Financial Manager Full Name"
        firstName={values.managerFirstName}
        lastName={values.managerLastName}
        onFirstName={(value) => set("managerFirstName", value)}
        onLastName={(value) => set("managerLastName", value)}
        required
        invalid={showErrors && (isBlank(values.managerFirstName) || isBlank(values.managerLastName))}
      />
      <FormField label="Financial Manager Email" required invalid={showErrors && isBlank(values.managerEmail)} value={values.managerEmail} onChangeText={(value) => set("managerEmail", value)} keyboardType="email-address" />
      <ChoiceField
        label="Initiator Verification Status"
        required
        invalid={showErrors && values.initiatorVerified !== "Verified before sending"}
        options={["Verified before sending"]}
        value={values.initiatorVerified}
        onChange={(value) => set("initiatorVerified", value)}
      />
      <FormField label="Notes" value={values.notes} onChangeText={(value) => set("notes", value)} multiline />
      <Pressable onPress={() => set("termsAccepted", !values.termsAccepted)} style={styles.terms}>
        <Text style={styles.termsText}>
          {values.termsAccepted ? "☑ " : "☐ "}
          {translate("I confirm that I have verified the payment details before sending funds.")}
        </Text>
      </Pressable>
      {showErrors && !values.termsAccepted ? <Text style={styles.error}>{translate("Please complete the required fields.")}</Text> : null}
      {error ? <Text style={styles.error}>{translate(error)}</Text> : null}
      <Pressable onPress={onSubmit} disabled={busy || !canInitiate} style={styles.button}>
        <Text style={styles.buttonText}>{busy ? translate("Saving...") : translate("Record Payment")}</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  terms: { paddingVertical: 8 },
  termsText: { color: colors.text, lineHeight: 22 },
  error: { color: colors.danger },
  button: { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "600", fontSize: 16 },
});
