import { ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { ReportAccess, ReportSummary, ReviewDecision } from "../lib/api";
import { useLocaleStore } from "../store/locale";
import { colors, spacing } from "../theme";

type Translate = (key: string) => string;

const amber = { color: "#8A5A00", backgroundColor: "#FDF3DC" };
const blue = { color: "#1D4FA8", backgroundColor: "#E8EFFB" };
const green = { color: colors.success, backgroundColor: "#E3F4EC" };
const tones: Record<string, { color: string; backgroundColor: string }> = {
  SUBMITTED: amber,
  PENDING: amber,
  PENDING_REVIEW: amber,
  PENDING_APPROVAL: amber,
  PENDING_RECEIPT: amber,
  UNDER_REVIEW: blue,
  IN_REVIEW: blue,
  SCHEDULED: blue,
  APPROVED: green,
  PUBLISHED: green,
  RECEIVED: green,
  COMPLETED: green,
  RETURNED: { color: "#A8430A", backgroundColor: "#FDEDE1" },
  REJECTED: { color: colors.danger, backgroundColor: "#FCE9E7" },
};

export function useDirection() {
  const rtl = useLocaleStore((state) => state.rtl);
  return rtl ? ui.rtl : null;
}

export function scopeText(access: ReportAccess, translate: Translate) {
  const places = access.places.map((place) => translate(place)).join(", ");
  if (access.level === "all") return translate("You can see reports from all countries.");
  if (access.level === "region") {
    return places
      ? `${translate("You can see planter, trainer, and national coordinator reports from")} ${places}.`
      : translate("Ask an administrator to assign your region so you can see its reports.");
  }
  if (access.level === "country") {
    return places
      ? `${translate("You can see planter and trainer reports from")} ${places}.`
      : translate("Ask an administrator to assign your country so you can see its reports.");
  }
  if (access.level === "own") return translate("You can see the reports you submitted.");
  return translate("Your role does not include reports.");
}

export function reportTitle(report: ReportSummary, translate: Translate) {
  return report.reportType === "OTHER" && report.otherRoleDescription ? report.otherRoleDescription : translate(report.reportType);
}

export function StatusBadge({ status }: { status: string }) {
  const translate = useLocaleStore((state) => state.t);
  const tone = tones[status] ?? { color: colors.muted, backgroundColor: "#EEF0F3" };
  return (
    <View style={[ui.badge, { backgroundColor: tone.backgroundColor }]}>
      <Text style={[ui.badgeText, { color: tone.color }]}>{translate(status)}</Text>
    </View>
  );
}

export function Button({
  title,
  suffix,
  onPress,
  tone = "primary",
  disabled,
  icon,
  grow,
}: {
  title: string;
  suffix?: string;
  onPress: () => void;
  tone?: "primary" | "secondary" | "success" | "danger";
  disabled?: boolean;
  icon?: string;
  grow?: boolean;
}) {
  const translate = useLocaleStore((state) => state.t);
  const look = {
    primary: { bg: colors.primary, border: colors.primary, text: colors.white },
    secondary: { bg: colors.white, border: colors.inputBorder, text: colors.text },
    success: { bg: colors.success, border: colors.success, text: colors.white },
    danger: { bg: colors.white, border: "#E8B9B4", text: colors.danger },
  }[tone];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [ui.button, { backgroundColor: look.bg, borderColor: look.border }, grow && ui.grow, pressed && ui.pressed, disabled && ui.disabled]}
    >
      {icon ? <Ionicons name={icon as never} size={18} color={look.text} /> : null}
      <Text style={[ui.buttonText, { color: look.text }]}>{translate(title) + (suffix ?? "")}</Text>
    </Pressable>
  );
}

export function Chips<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <View style={ui.chips}>
      {options.map((option) => (
        <Pressable
          key={option.value}
          onPress={() => onChange(option.value)}
          accessibilityRole="button"
          accessibilityState={{ selected: option.value === value }}
          style={[ui.chip, option.value === value && ui.chipOn]}
        >
          <Text style={[ui.chipText, option.value === value && ui.chipTextOn]}>{option.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Panel({ title, children }: { title?: string; children: ReactNode }) {
  const translate = useLocaleStore((state) => state.t);
  const direction = useDirection();
  return (
    <View style={ui.panel}>
      {title ? <Text style={[ui.heading, direction]}>{translate(title)}</Text> : null}
      {children}
    </View>
  );
}

export function Detail({ label, value }: { label: string; value: string | number | null | undefined }) {
  const translate = useLocaleStore((state) => state.t);
  const direction = useDirection();
  if (value === null || value === undefined || value === "") return null;
  return (
    <View style={ui.detail}>
      <Text style={[ui.detailLabel, direction]}>{translate(label)}</Text>
      <Text style={[ui.detailValue, direction]} selectable>
        {value}
      </Text>
    </View>
  );
}

export function Empty({ icon = "file-tray-outline", text }: { icon?: string; text: string }) {
  const translate = useLocaleStore((state) => state.t);
  return (
    <View style={ui.empty}>
      <Ionicons name={icon as never} size={26} color={colors.subtle} />
      <Text style={ui.emptyText}>{translate(text)}</Text>
    </View>
  );
}

export function SearchBox({ value, onChangeText, placeholder }: { value: string; onChangeText: (value: string) => void; placeholder: string }) {
  const translate = useLocaleStore((state) => state.t);
  const direction = useDirection();
  return (
    <View style={ui.search}>
      <Ionicons name="search-outline" size={18} color={colors.subtle} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={translate(placeholder)}
        placeholderTextColor={colors.subtle}
        returnKeyType="search"
        style={[ui.searchInput, direction]}
      />
      {value ? (
        <Pressable onPress={() => onChangeText("")} hitSlop={10} accessibilityRole="button" accessibilityLabel={translate("Clear")}>
          <Ionicons name="close-circle" size={18} color={colors.subtle} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
  return (
    <View style={[ui.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[ui.avatarText, { fontSize: size * 0.36 }]}>{initials}</Text>
    </View>
  );
}

export function ReportRow({ report, flat }: { report: ReportSummary; flat?: boolean }) {
  const router = useRouter();
  const translate = useLocaleStore((state) => state.t);
  const direction = useDirection();
  const place = report.country || report.region;
  return (
    <Pressable
      onPress={() => router.push(`/report/${report.id}` as never)}
      style={({ pressed }) => [flat ? ui.flatRow : ui.row, pressed && ui.rowPressed]}
      accessibilityRole="button"
    >
      <View style={ui.rowHead}>
        <Text style={[ui.rowTitle, direction]}>{report.mine ? reportTitle(report, translate) : report.submittedBy || reportTitle(report, translate)}</Text>
        <StatusBadge status={report.status} />
      </View>
      {!report.mine && report.submittedBy ? <Text style={[ui.rowText, direction]}>{reportTitle(report, translate)}</Text> : null}
      <Text style={[ui.meta, direction]}>
        {[...new Set([report.period, place ? translate(place) : "", report.submittedAt.slice(0, 10)])].filter(Boolean).join(" · ")}
      </Text>
    </Pressable>
  );
}

const actionLabels: Record<ReviewDecision, string> = {
  APPROVED: "Approve",
  RETURNED: "Return for changes",
  REJECTED: "Reject",
  UNDER_REVIEW: "Mark as under review",
};
const actionTones = { APPROVED: "success", RETURNED: "secondary", REJECTED: "danger", UNDER_REVIEW: "secondary" } as const;

export function ReviewActions({
  status,
  decisions,
  onDecide,
}: {
  status: string;
  decisions: ReviewDecision[];
  onDecide: (decision: ReviewDecision, notes: string) => Promise<unknown>;
}) {
  const translate = useLocaleStore((state) => state.t);
  const direction = useDirection();
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const decided = !["SUBMITTED", "UNDER_REVIEW"].includes(status);
  const available = decisions.filter((decision) => decision !== status);

  async function decide(decision: ReviewDecision) {
    if ((decision === "RETURNED" || decision === "REJECTED") && !notes.trim()) {
      setError("Add a note so the author knows why.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onDecide(decision, notes.trim());
      setNotes("");
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The review could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  if (decided && !open) return <Button title="Change decision" tone="secondary" onPress={() => setOpen(true)} />;

  return (
    <View style={ui.actions}>
      <Text style={[ui.detailLabel, direction]}>{translate("Review notes")}</Text>
      <TextInput
        value={notes}
        onChangeText={setNotes}
        multiline
        maxLength={2000}
        accessibilityLabel={translate("Review notes")}
        placeholder={translate("Optional when approving. Required when returning or rejecting.")}
        placeholderTextColor={colors.subtle}
        style={[ui.input, ui.notes, direction]}
      />
      {error ? <Text style={[ui.error, direction]}>{translate(error)}</Text> : null}
      {available.includes("APPROVED") ? (
        <Button title={actionLabels.APPROVED} icon="checkmark" tone="success" disabled={busy} onPress={() => decide("APPROVED")} />
      ) : null}
      <View style={ui.actionRow}>
        {available
          .filter((decision) => decision !== "APPROVED")
          .map((decision) => (
            <View key={decision} style={ui.actionCell}>
              <Button grow title={actionLabels[decision]} tone={actionTones[decision]} disabled={busy} onPress={() => decide(decision)} />
            </View>
          ))}
      </View>
    </View>
  );
}

export const ui = StyleSheet.create({
  rtl: { writingDirection: "rtl", textAlign: "right" },
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, alignSelf: "flex-start" },
  badgeText: { fontSize: 12, fontWeight: "600" },
  button: {
    flexDirection: "row",
    gap: 8,
    minHeight: 46,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: { color: colors.white, fontWeight: "600", fontSize: 15, textAlign: "center", flexShrink: 1 },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.5 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  chipOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.muted, fontWeight: "500", fontSize: 13 },
  chipTextOn: { color: colors.primary, fontWeight: "600" },
  panel: { backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: 14 },
  heading: { color: colors.text, fontWeight: "600", fontSize: 16 },
  detail: { gap: 3 },
  detailLabel: { color: colors.muted, fontSize: 13 },
  detailValue: { color: colors.text, fontSize: 15, lineHeight: 22 },
  row: { backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 4 },
  flatRow: { padding: 14, gap: 4, borderTopWidth: 1, borderTopColor: colors.border },
  rowPressed: { backgroundColor: "#F0F1F4" },
  rowHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  rowTitle: { color: colors.text, fontWeight: "600", fontSize: 15, lineHeight: 21, flex: 1 },
  rowText: { color: colors.text, fontSize: 14 },
  meta: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  body: { color: colors.text, fontSize: 15, lineHeight: 22 },
  link: { color: colors.primary, fontWeight: "600", fontSize: 14 },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
  success: { color: colors.success, fontWeight: "600", fontSize: 14, backgroundColor: "#E3F4EC", padding: 12, borderRadius: 10, overflow: "hidden" },
  input: {
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: colors.white,
    color: colors.text,
    fontSize: 15,
  },
  notes: { minHeight: 84, textAlignVertical: "top" },
  actions: { gap: spacing.sm },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  actionCell: { flexGrow: 1, flexBasis: 130 },
  grow: { flexGrow: 1 },
  empty: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 28,
    paddingHorizontal: 16,
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyText: { color: colors.muted, fontSize: 14, textAlign: "center", lineHeight: 20 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: colors.white,
  },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 11, color: colors.text, fontSize: 15 },
  avatar: { backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  avatarText: { color: colors.primary, fontWeight: "600" },
});
