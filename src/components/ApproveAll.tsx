import { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { api } from "../lib/api";
import { useAuthStore } from "../store/auth";
import { useLocaleStore } from "../store/locale";
import { colors } from "../theme";
import { Button, ui, useDirection } from "./ReviewUi";

// Approves every waiting report in the current list after the reviewer confirms.
export function ApproveAll({ count, search = "", onDone }: { count: number; search?: string; onDone: () => unknown }) {
  const token = useAuthStore((state) => state.accessToken);
  const translate = useLocaleStore((state) => state.t);
  const direction = useDirection();
  const [asking, setAsking] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [approved, setApproved] = useState<number | null>(null);

  useEffect(() => {
    setAsking(null);
    setError(null);
    setApproved(null);
  }, [search]);

  async function confirm() {
    if (!token || !asking) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.approveAllReports(token, asking, search, notes.trim());
      setApproved(result.approved);
      setNotes("");
      setAsking(null);
      await onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The review could not be saved.");
      setAsking(null);
      await onDone();
    } finally {
      setBusy(false);
    }
  }

  if (!count && approved === null && !error) return null;
  return (
    <View style={styles.wrap}>
      {approved !== null ? <Text style={[ui.success, direction]}>{`${translate("Reports approved")}: ${approved}`}</Text> : null}
      {error ? <Text style={[ui.error, direction]}>{translate(error)}</Text> : null}
      {asking !== null ? (
        <View style={ui.panel}>
          <Text style={[ui.heading, direction]}>{`${translate("Approve all waiting reports?")} (${asking.toLocaleString()})`}</Text>
          <Text style={[ui.meta, direction]}>
            {translate(search ? "Only waiting reports that match your search will be approved." : "Every report waiting for your review will be approved. Returned and rejected reports stay as they are.")}
          </Text>
          <Text style={[ui.detailLabel, direction]}>{translate("Review notes")}</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            multiline
            maxLength={2000}
            accessibilityLabel={translate("Review notes")}
            placeholder={translate("Optional")}
            placeholderTextColor={colors.subtle}
            style={[ui.input, styles.notes, direction]}
          />
          <View style={ui.actionRow}>
            <View style={ui.actionCell}>
              <Button grow title="Cancel" tone="secondary" disabled={busy} onPress={() => setAsking(null)} />
            </View>
            <View style={ui.actionCell}>
              <Button grow title={busy ? "Saving..." : "Confirm approval"} tone="success" disabled={busy} onPress={confirm} />
            </View>
          </View>
        </View>
      ) : count ? (
        <Button
          title="Approve all"
          suffix={` (${count.toLocaleString()})`}
          icon="checkmark-done"
          tone="success"
          onPress={() => {
            setApproved(null);
            setError(null);
            setAsking(count);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: 10 }, notes: { minHeight: 64, textAlignVertical: "top" } });
