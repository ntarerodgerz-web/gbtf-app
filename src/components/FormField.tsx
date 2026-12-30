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
        placeholderTextColor={colors.subtle}
        accessibilityLabel={translate(label)}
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
        <Ionicons name="calendar-outline" size={18} color={colors.muted} />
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
                <Ionicons name="chevron-back" size={20} color={colors.text} />
              </Pressable>
              <Text style={styles.monthTitle}>
                {translate(monthNames[visibleMonth.getMonth()])} {visibleMonth.getFullYear()}
              </Text>
              <Pressable
                onPress={() => setVisibleMonth(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1))}
                style={styles.monthButton}
              >
                <Ionicons name="chevron-forward" size={20} color={colors.text} />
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
        <Ionicons name="chevron-down" size={18} color={colors.muted} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{translate(label)}</Text>
            {searchable ? (
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={translate("Search")}
                placeholderTextColor={colors.subtle}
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
                  <Text style={[styles.optionText, value === option ? styles.choiceTextActive : null]}>{translate(option)}</Text>
                  {value === option ? <Ionicons name="checkmark" size={18} color={colors.primary} /> : null}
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
  label: { marginBottom: 6, color: colors.text, fontWeight: "500", fontSize: 14, lineHeight: 20 },
  star: { color: colors.danger, fontWeight: "600" },
  starInvalid: { color: colors.danger },
  invalid: { borderColor: colors.danger },
  input: { borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, backgroundColor: colors.white, color: colors.text, fontSize: 15 },
  multiline: { minHeight: 100, textAlignVertical: "top" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: colors.white },
  choiceActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  choiceText: { color: colors.text, fontWeight: "500", fontSize: 14 },
  choiceTextActive: { color: colors.primary, fontWeight: "600" },
  nameRow: { flexDirection: "row", gap: spacing.sm },
  nameCol: { flex: 1, minWidth: 0 },
  hint: { marginTop: 4, color: colors.muted, fontSize: 12 },
  dropdown: { borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, backgroundColor: colors.white, minHeight: 44, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  dropdownValue: { flex: 1, color: colors.text, fontSize: 15 },
  dropdownPlaceholder: { flex: 1, color: colors.subtle, fontSize: 15 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(17,19,26,0.45)", justifyContent: "center", alignItems: "center", padding: spacing.lg },
  modalCard: { width: "100%", maxWidth: 400, backgroundColor: colors.white, borderRadius: 12, padding: 12, maxHeight: "80%" },
  modalTitle: { color: colors.text, fontWeight: "600", fontSize: 16, paddingHorizontal: 8, paddingTop: 4, paddingBottom: 12 },
  optionList: { maxHeight: 360 },
  search: { borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, backgroundColor: colors.white, marginBottom: 8, color: colors.text, fontSize: 15 },
  modalOption: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 12, paddingHorizontal: 10, borderRadius: 8 },
  optionText: { flex: 1, color: colors.text, fontSize: 15 },
  calendarHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  monthButton: { padding: 8 },
  monthTitle: { color: colors.text, fontWeight: "600", fontSize: 16 },
  weekRow: { flexDirection: "row" },
  weekDay: { width: "14.28%", textAlign: "center", color: colors.muted, fontWeight: "500", fontSize: 12, marginBottom: 6 },
  dayGrid: { flexDirection: "row", flexWrap: "wrap" },
  dayCell: { width: "14.28%", aspectRatio: 1, alignItems: "center", justifyContent: "center", borderRadius: 8 },
  dayCellActive: { backgroundColor: colors.primary },
  dayText: { color: colors.text, fontSize: 14 },
  dayTextActive: { color: colors.white, fontWeight: "600" },
});
