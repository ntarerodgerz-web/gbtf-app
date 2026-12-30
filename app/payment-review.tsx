import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Screen } from "../src/components/Screen";
import { isBlank, NameFields } from "../src/components/FormField";
import { SignaturePad, type SignaturePadHandle } from "../src/components/SignaturePad";
import { ThankYouScreen } from "../src/components/ThankYouScreen";
import { api } from "../src/lib/api";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore, useTranslationsReady } from "../src/store/locale";
import { colors } from "../src/theme";

type Payment = {
  id: string;
  status: string;
  uniquePaymentReference: string;
  recipientFirstName: string;
  recipientLastName: string;
  recipientEmail: string;
  recipientCountry: string;
  paymentAmountUsd: number;
  amountLocalCurrency: number | null;
  currencySent: string;
  paymentDate: string;
  paymentMethod: string;
  transactionReference: string | null;
  managerFirstName: string;
  managerLastName: string;
  managerEmail: string;
  notes: string | null;
};

export default function PaymentReviewScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const translate = useLocaleStore((state) => state.t);
  const language = useLocaleStore((state) => state.language);
  const signatureRef = useRef<SignaturePadHandle>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [firstName, setFirstName] = useState(user?.profile?.firstName ?? "");
  const [lastName, setLastName] = useState(user?.profile?.lastName ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [signed, setSigned] = useState(false);
  const [saved, setSaved] = useState<{ id: string; uniquePaymentReference: string } | null>(null);

  const refreshData = useCallback(() => {
    if (!token || !id) return;
    return api
      .payment(token, id, language)
      .then((result) => setPayment(result.payment))
      .catch((err) => setError(err instanceof Error ? err.message : "This payment could not be opened."));
  }, [token, id, language]);
  useTranslationsReady(refreshData);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  async function onSubmit() {
    setShowErrors(true);
    if (!token || !id) {
      setError("Sign in is required.");
      return;
    }
    if (isBlank(firstName) || isBlank(lastName) || !signatureRef.current?.hasInk()) {
      setError("Please complete the required fields.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const signature = await api.uploadSignature(token, signatureRef.current.strokes());
      const result = await api.signPayment(token, id, {
        receiverFirstName: firstName,
        receiverLastName: lastName,
        receiverSignatureFileId: signature.id,
      });
      setSaved({ id: result.payment.id, uniquePaymentReference: result.payment.uniquePaymentReference });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The receipt could not be signed.");
    } finally {
      setBusy(false);
    }
  }

  if (saved) {
    return (
      <ThankYouScreen
        title="Thank you"
        subtitle="Your signature is saved. The PDF receipt is stored for you, the sender, and the Super Admin dashboard."
        status="Received"
        reference={saved.uniquePaymentReference}
        token={token}
        pdfPath={`/pdfs/payments/${saved.id}`}
        filename={`gbtf-payment-receipt-${saved.uniquePaymentReference}.pdf`}
        backTitle="Back to Home"
        onBack={() => router.replace("/(tabs)")}
      />
    );
  }

  return (
    <Screen onRefresh={refreshData} title="Review" subtitle="Review the payment details, then sign the receipt.">
      {payment ? (
        <>
          <Text style={styles.meta}>{translate("Unique Payment Reference")}: {payment.uniquePaymentReference}</Text>
          <Text style={styles.meta}>{translate("Recipient Full Name")}: {payment.recipientFirstName} {payment.recipientLastName}</Text>
          <Text style={styles.meta}>{translate("Recipient Email")}: {payment.recipientEmail}</Text>
          <Text style={styles.meta}>{translate("Recipient Country")}: {translate(payment.recipientCountry ?? "")}</Text>
          <Text style={styles.meta}>{translate("Payment Amount")}: {payment.paymentAmountUsd} USD</Text>
          <Text style={styles.meta}>{translate("Amount in Local Currency")}: {payment.amountLocalCurrency ?? ""}</Text>
          <Text style={styles.meta}>{translate("Currency Sent")}: {payment.currencySent}</Text>
          <Text style={styles.meta}>{translate("Payment Date")}: {String(payment.paymentDate).slice(0, 10)}</Text>
          <Text style={styles.meta}>{translate("Payment Method")}: {translate(payment.paymentMethod ?? "")}</Text>
          <Text style={styles.meta}>{translate("Transaction Reference (if available)")}: {payment.transactionReference ?? ""}</Text>
          <Text style={styles.meta}>{translate("Financial Manager Full Name")}: {payment.managerFirstName} {payment.managerLastName}</Text>
          <Text style={styles.meta}>{translate("Financial Manager Email")}: {payment.managerEmail}</Text>
          {payment.notes ? <Text style={styles.meta}>{translate("Notes")}: {payment.notes}</Text> : null}
        </>
      ) : null}
      {payment?.status === "RECEIVED" ? (
        <Pressable
          onPress={() =>
            setSaved({ id: payment.id, uniquePaymentReference: payment.uniquePaymentReference })
          }
          style={styles.button}
        >
          <Text style={styles.buttonText}>{translate("Open receipt PDF")}</Text>
        </Pressable>
      ) : (
        <>
          <NameFields
            label="Recipient Full Name"
            firstName={firstName}
            lastName={lastName}
            onFirstName={setFirstName}
            onLastName={setLastName}
            required
            invalid={showErrors && (isBlank(firstName) || isBlank(lastName))}
          />
          <SignaturePad ref={signatureRef} label="Funds receiver signature" required invalid={showErrors && !signed} onInkChange={setSigned} />
          {error ? <Text style={styles.error}>{translate(error)}</Text> : null}
          <Pressable onPress={onSubmit} disabled={busy} style={styles.button}>
            <Text style={styles.buttonText}>{busy ? translate("Saving...") : translate("Sign receipt")}</Text>
          </Pressable>
        </>
      )}
      {error && payment?.status === "RECEIVED" ? <Text style={styles.error}>{translate(error)}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  meta: { color: colors.text, lineHeight: 22 },
  error: { color: colors.danger },
  button: { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "600", fontSize: 16 },
});
