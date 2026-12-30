import { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocaleStore } from "../store/locale";
import { colors, spacing } from "../theme";

export function FieldLabel({
  label,
  required,
  invalid,
}: {
  label: string;
  required?: boolean;
  invalid?: boolean;
}) {
  const translate = useLocaleStore((state) => state.t);
  return (
    <Text style={styles.label}>
      {translate(label)}
      {required ? <Text style={[styles.star, invalid ? styles.starInvalid : null]}> *</Text> : null}
    </Text>
  );
}

export function isBlank(value: unknown) {
  if (value == null) return true;
  if (typeof value === "boolean") return false;
  return String(value).trim() === "";
}

const weekDays = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;
const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function toIsoDate(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseIsoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return new Date();
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function formatDisplayDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return "";
  return `${match[2]}-${match[3]}-${match[1]}`;
}

export function FormField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  multiline,
  required,
  invalid,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "email-address" | "phone-pad" | "number-pad";
  multiline?: boolean;
  required?: boolean;
  invalid?: boolean;
}) {
  const translate = useLocaleStore((state) => state.t);
  return (
    <View>
      <FieldLabel label={label} required={required} invalid={invalid} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder ? translate(placeholder) : placeholder}
        keyboardType={keyboardType}
        multiline={multiline}
        autoCapitalize={keyboardType === "email-address" ? "none" : "sentences"}
        style={[styles.input, multiline ? styles.multiline : null, invalid ? styles.invalid : null]}
      />
    </View>
  );
}

export function YesNoField({
  label,
  value,
  onChange,
  noLabel = "No",
  required,
  invalid,
}: {
  label: string;
  value: boolean | null;
  onChange: (value: boolean) => void;
  noLabel?: string;
  required?: boolean;
  invalid?: boolean;
}) {
  return (
    <ChoiceField
      label={label}
      options={["Yes", noLabel]}
      value={value == null ? "" : value ? "Yes" : noLabel}
      onChange={(next) => onChange(next === "Yes")}
      required={required}
      invalid={invalid}
    />
  );
}

export function NameFields({
  firstName,
  lastName,
  onFirstName,
  onLastName,
  label = "Name",
  required,
  invalid,
}: {
  firstName: string;
  lastName: string;
  onFirstName: (value: string) => void;
  onLastName: (value: string) => void;
  label?: string;
  required?: boolean;
  invalid?: boolean;
}) {
  const translate = useLocaleStore((state) => state.t);
  return (
    <View>
      <FieldLabel label={label} required={required} invalid={invalid} />
      <View style={styles.nameRow}>
        <View style={styles.nameCol}>
          <TextInput value={firstName} onChangeText={onFirstName} style={[styles.input, invalid && isBlank(firstName) ? styles.invalid : null]} />
          <Text style={styles.hint}>{translate("First Name")}</Text>
        </View>
        <View style={styles.nameCol}>
          <TextInput value={lastName} onChangeText={onLastName} style={[styles.input, invalid && isBlank(lastName) ? styles.invalid : null]} />
          <Text style={styles.hint}>{translate("Last Name")}</Text>
        </View>
      </View>
    </View>
  );
}

export function DateField({
  label,
  value,
  onChange,
  required,
  invalid,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  invalid?: boolean;
}) {
  const translate = useLocaleStore((state) => state.t);
  const selected = value ? parseIsoDate(value) : new Date();
  const [open, setOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(new Date(selected.getFullYear(), selected.getMonth(), 1));

  const days = useMemo(() => {
    const year = visibleMonth.getFullYear();
    const month = visibleMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const count = new Date(year, month + 1, 0).getDate();
    return [
      ...Array.from({ length: firstWeekday }, () => null),
      ...Array.from({ length: count }, (_, index) => index + 1),
    ];
  }, [visibleMonth]);

  function openPicker() {
    const current = value ? parseIsoDate(value) : new Date();
    setVisibleMonth(new Date(current.getFullYear(), current.getMonth(), 1));
    setOpen(true);
  }

  function chooseDay(day: number) {
    onChange(toIsoDate(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day)));
    setOpen(false);
  }

  return (
    <View>
      <FieldLabel label={label} required={required} invalid={invalid} />
      <Pressable onPress={openPicker} style={[styles.dropdown, invalid ? styles.invalid : null]}>
        <Text style={value ? styles.dropdownValue : styles.dropdownPlaceholder}>
          {value ? formatDisplayDate(value) : translate("Choose date")}
        </Text>
        <Ionicons name="calendar-outline" size={18} color={colors.primary} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={styles.modalCard}>
            <View style={styles.calendarHeader}>
              <Pressable
                onPress={() => setVisibleMonth(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() - 1, 1))}
                style={styles.monthButton}
              >
                <Text style={styles.monthButtonText}>‹</Text>
              </Pressable>
              <Text style={styles.monthTitle}>
                {translate(monthNames[visibleMonth.getMonth()])} {visibleMonth.getFullYear()}
              </Text>
              <Pressable
                onPress={() => setVisibleMonth(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1))}
                style={styles.monthButton}
              >
                <Text style={styles.monthButtonText}>›</Text>
              </Pressable>
            </View>
            <View style={styles.weekRow}>
              {weekDays.map((day) => (
                <Text key={day} style={styles.weekDay}>
                  {translate(day)}
                </Text>
              ))}
            </View>
            <View style={styles.dayGrid}>
              {days.map((day, index) => {
                const iso =
                  day == null ? "" : toIsoDate(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day));
                const active = Boolean(day && value.slice(0, 10) === iso);
                return (
                  <Pressable
                    key={`${visibleMonth.getMonth()}-${index}`}
                    disabled={!day}
                    onPress={() => day && chooseDay(day)}
                    style={[styles.dayCell, active ? styles.dayCellActive : null]}
                  >
                    <Text style={[styles.dayText, active ? styles.dayTextActive : null]}>{day ?? ""}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export function DropdownField({
  label,
  placeholder = "Please Select",
  options,
  value,
  onChange,
  required,
  invalid,
}: {
  label: string;
  placeholder?: string;
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  invalid?: boolean;
}) {
  const translate = useLocaleStore((state) => state.t);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchable = options.length > 12;
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    return options.filter((option) => option.toLowerCase().includes(needle) || translate(option).toLowerCase().includes(needle));
  }, [options, query, translate]);

  function close() {
    setOpen(false);
    setQuery("");
  }

  return (
    <View>
      <FieldLabel label={label} required={required} invalid={invalid} />
      <Pressable
        onPress={() => {
          setQuery("");
          setOpen(true);
        }}
        style={[styles.dropdown, invalid ? styles.invalid : null]}
      >
        <Text style={value ? styles.dropdownValue : styles.dropdownPlaceholder}>{value ? translate(value) : translate(placeholder)}</Text>
        <Text style={styles.chevron}>▾</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} />
          <View style={styles.modalCard}>
            {searchable ? (
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={translate("Search")}
                autoCorrect={false}
                style={styles.search}
              />
            ) : null}
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.optionList}>
              {filtered.map((option) => (
                <Pressable
                  key={option}
                  onPress={() => {
                    onChange(option);
                    close();
                  }}
                  style={[styles.modalOption, value === option ? styles.choiceActive : null]}
                >
                  <Text style={[styles.choiceText, value === option ? styles.choiceTextActive : null]}>{translate(option)}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export function ChoiceField({
  label,
  options,
  value,
  onChange,
  required,
  invalid,
}: {
  label: string;
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  invalid?: boolean;
}) {
  const translate = useLocaleStore((state) => state.t);
  return (
    <View>
      <FieldLabel label={label} required={required} invalid={invalid} />
      <View style={styles.choices}>
        {options.map((option) => (
          <Pressable
            key={option}
            onPress={() => onChange(option)}
            style={[styles.choice, value === option ? styles.choiceActive : null]}
          >
            <Text style={[styles.choiceText, value === option ? styles.choiceTextActive : null]}>{translate(option)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { marginBottom: 6, color: colors.text, fontWeight: "600" },
  star: { color: colors.text, fontWeight: "700" },
  starInvalid: { color: colors.danger },
  invalid: { borderColor: colors.danger },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.white,
    color: colors.text,
  },
  multiline: { minHeight: 96, textAlignVertical: "top" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  choice: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.white,
  },
  choiceActive: { borderColor: colors.primary, backgroundColor: "#F3E8FF" },
  choiceText: { color: colors.text, fontWeight: "600" },
  choiceTextActive: { color: colors.primary },
  nameRow: { flexDirection: "row", gap: spacing.sm },
  nameCol: { flex: 1 },
  hint: { marginTop: 4, color: colors.muted, fontSize: 12 },
  dropdown: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.white,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  dropdownValue: { color: colors.text, fontSize: 16 },
  dropdownPlaceholder: { color: colors.muted, fontSize: 16 },
  chevron: { color: colors.primary, fontSize: 18 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(31,22,48,0.35)",
    justifyContent: "center",
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: spacing.sm,
    maxHeight: "80%",
  },
  optionList: { maxHeight: 360 },
  search: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 8,
    color: colors.text,
  },
  modalOption: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  calendarHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  monthButton: { paddingHorizontal: 12, paddingVertical: 6 },
  monthButtonText: { color: colors.primary, fontSize: 28, fontWeight: "700" },
  monthTitle: { color: colors.text, fontWeight: "700", fontSize: 16 },
  weekRow: { flexDirection: "row" },
  weekDay: { width: "14.28%", textAlign: "center", color: colors.muted, fontWeight: "700", marginBottom: 6 },
  dayGrid: { flexDirection: "row", flexWrap: "wrap" },
  dayCell: {
    width: "14.28%",
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },
  dayCellActive: { backgroundColor: colors.primary },
  dayText: { color: colors.text, fontWeight: "600" },
  dayTextActive: { color: colors.white },
});
