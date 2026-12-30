import { useCallback, useEffect, useRef, useState } from "react";
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Screen } from "../src/components/Screen";
import { DateField, DropdownField, FieldLabel, FormField } from "../src/components/FormField";
import { Button, Chips, Empty, Panel, ui, useDirection } from "../src/components/ReviewUi";
import { api, compileParams, type CompiledReport, type CompileFilters, type CompilePeriod } from "../src/lib/api";
import { downloadExport, shareExport, type ExportFormat } from "../src/lib/pdfShare";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore } from "../src/store/locale";
import { colors, radius } from "../src/theme";

const fallbackPeriods: { value: CompilePeriod; label: string }[] = [
  { value: "month", label: "Monthly" },
  { value: "quarter", label: "Quarterly" },
  { value: "year", label: "Yearly" },
  { value: "custom", label: "Custom" },
];
const fallbackLayout: NonNullable<CompiledReport["layout"]> = {
  organization: "Global Baptist Training Foundation",
  tagline: "Taking Biblical Education to Nationals",
  showLogo: true,
  footer: "GBTF Reporting System",
  showFooterDate: true,
  note: "",
  total: "Total",
  unspecified: "Not specified",
  dateFormat: "medium",
  yearStart: 1,
  tint: "",
};
const recipientHints = {
  leaders: "Send to GBTF leaders and administrators. Separate up to 5 addresses with commas.",
  members: "Send to people with a GBTF account. Separate up to 5 addresses with commas.",
  anyone: "Separate up to 5 addresses with commas.",
};
const months: Record<string, number> = { month: 1, quarter: 3, half: 6, year: 12 };
const ALL_AREAS = "Whole area";

const iso = (date: Date) => date.toISOString().slice(0, 10);
const parse = (value: string) => new Date(`${value}T00:00:00Z`);

function range(period: CompilePeriod, anchor: string, yearStart: number, step = 0) {
  const date = parse(anchor);
  const size = months[period] ?? 3;
  const offset = (date.getUTCMonth() - (yearStart - 1) + 12) % 12;
  const first = date.getUTCMonth() - (offset % size) + step * size;
  return { from: iso(new Date(Date.UTC(date.getUTCFullYear(), first, 1))), to: iso(new Date(Date.UTC(date.getUTCFullYear(), first + size, 0))) };
}

function formatDate(value: string, language: string, options: Intl.DateTimeFormatOptions = { year: "numeric", month: "short", day: "numeric" }) {
  try {
    return new Intl.DateTimeFormat(language, { ...options, timeZone: "UTC" }).format(parse(value));
  } catch {
    return value;
  }
}

function reportDate(value: string, language: string, style: string) {
  const [year, month, day] = value.split("-");
  if (style === "iso") return value;
  if (style === "dmy") return `${day}/${month}/${year}`;
  if (style === "mdy") return `${month}/${day}/${year}`;
  return formatDate(value, language, { year: "numeric", month: style === "long" ? "long" : "short", day: "numeric" });
}

const quarterLabel = (value: string) => `Q${Math.floor((Number(value.slice(5, 7)) - 1) / 3) + 1} ${value.slice(0, 4)}`;
const monthLabel = (value: string, language: string) => formatDate(`${value.slice(0, 7)}-01`, language, { year: "numeric", month: "long" });

function periodLabel(period: CompilePeriod, from: string, yearStart: number, language: string) {
  if (period === "month") return monthLabel(from, language);
  const shifted = Number(from.slice(5, 7)) - yearStart;
  const start = Number(from.slice(0, 4)) - (shifted < 0 ? 1 : 0);
  const year = yearStart === 1 ? String(start) : `${start}-${start + 1}`;
  const index = (shifted + 12) % 12;
  if (period === "quarter") return `Q${Math.floor(index / 3) + 1} ${year}`;
  if (period === "half") return `H${Math.floor(index / 6) + 1} ${year}`;
  return year;
}

const outcomes: Record<string, string> = { saved: "The file was saved.", copied: "The report totals were copied. Paste them where you want to share." };

export default function CompileReportsScreen() {
  const token = useAuthStore((state) => state.accessToken);
  const translate = useLocaleStore((state) => state.t);
  const language = useLocaleStore((state) => state.language);
  const rtl = useLocaleStore((state) => state.rtl);
  const direction = useDirection();
  const flip = rtl ? styles.reverse : null;

  // Null until the server answers with the defaults chosen by the Super Admin.
  const [filters, setFilters] = useState<CompileFilters | null>(null);
  const [data, setData] = useState<CompiledReport | null>(null);
  const [shown, setShown] = useState<CompileFilters | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [mailing, setMailing] = useState(false);
  const [recipients, setRecipients] = useState("");
  const [sender, setSender] = useState("");
  const [mailFormat, setMailFormat] = useState<ExportFormat>("pdf");
  const turn = useRef(0);

  const layout = data?.layout ?? fallbackLayout;
  const view: CompileFilters | null = filters ?? shown;
  const custom = view?.period === "custom";
  const backwards = Boolean(custom && view && (!view.to || view.to < view.from));
  const limit = data?.options.maxCustomDays ?? 0;
  const tooLong = Boolean(custom && view?.to && limit && (+parse(view.to) - +parse(view.from)) / 86_400_000 + 1 > limit);
  const invalid = backwards || tooLong;

  const load = useCallback(async () => {
    if (!token || invalid) return;
    const mine = ++turn.current;
    setLoading(true);
    setNotice(null);
    setExportError(null);
    try {
      const result = await api.compiledReport(token, filters);
      if (mine !== turn.current) return;
      setData(result);
      setShown({ period: result.period, named: result.named, from: result.from, to: result.to, source: result.source, group: result.group, status: result.status, area: result.options.area });
      setError(null);
    } catch (err) {
      if (mine === turn.current) setError(err instanceof Error ? err.message : "Reports could not be loaded.");
    } finally {
      if (mine === turn.current) setLoading(false);
    }
  }, [token, filters, invalid]);

  useEffect(() => {
    load();
  }, [load]);

  const change = (next: Partial<CompileFilters>) => setFilters((current) => {
    const base = current ?? (shown && { ...shown, group: undefined });
    return base ? { ...base, ...next } : current;
  });

  const periods = data?.options.periods ?? fallbackPeriods;
  const namedPeriods = data?.options.namedPeriods ?? [];
  const choices: { value: CompilePeriod; label: string }[] = [
    ...periods.map((item) => ({ value: item.value, label: translate(item.label) })),
    ...(namedPeriods.length ? [{ value: "named" as const, label: translate("Saved periods") }] : []),
  ];

  function chooseNamed(name: string) {
    const item = namedPeriods.find((entry) => entry.name === name);
    if (item) change({ period: "named", named: item.name, from: item.from, to: item.to });
  }

  function choosePeriod(period: CompilePeriod) {
    if (!view || period === view.period) return;
    if (period === "named") return chooseNamed(namedPeriods[0]?.name ?? "");
    if (period === "custom") return change({ period, named: undefined });
    const today = iso(new Date());
    const inside = view.from <= today && today <= (view.to ?? view.from);
    change({ period, named: undefined, ...range(period, inside ? today : view.from, layout.yearStart) });
  }

  const step = (by: number) => view && change(range(view.period, view.from, layout.yearStart, by));

  const name = (label: string) => {
    if (!label) return translate(layout.unspecified);
    if (data?.group === "month") return data.quarterly ? quarterLabel(label) : monthLabel(label, language);
    return data?.group === "country" || data?.group === "region" ? translate(label) : label;
  };
  const day = (value: string) => reportDate(value, language, layout.dateFormat);

  const facts: [string, string][] = [];
  if (data) {
    const span = `${day(data.from)} - ${day(data.to)}`;
    const area = data.area.map((place) => translate(place)).join(", ");
    const top = data.top ? `${name(data.top.label)} (${data.top.value})` : "";
    if (data.facts) {
      for (const fact of data.facts) {
        const value = fact.kind === "period" ? (fact.value ? `${fact.value} (${span})` : span) : fact.kind === "area" ? area : fact.kind === "text" ? translate(fact.value) : fact.kind === "top" ? top : fact.value;
        facts.push([fact.label, value]);
      }
    } else {
      facts.push(["Period", span]);
      if (data.area.length) facts.push(["Area", area]);
      if (data.source !== "CHURCH_PLANTER_MONTHLY") facts.push(["Reports from", translate(data.sourceLabel)]);
      if (data.status === "approved") facts.push(["Status", translate("Approved reports only")]);
      facts.push([data.counted.label, String(data.counted.value)]);
      if (data.top) facts.push([data.top.title, top]);
    }
  }
  const footer = data ? [layout.footer ? translate(layout.footer) : "", layout.showFooterDate ? day(data.generatedAt) : ""].filter(Boolean).join(" | ") : "";
  const formats: ExportFormat[] = data?.options.formats ?? ["pdf", "csv"];
  const mainFormat = formats[0] ?? "pdf";
  const senders = data?.email?.senders ?? [];
  const chosenSender = senders.find((item) => item.id === sender) ?? senders[0];
  const addresses = recipients.split(/[,;\s]+/).filter(Boolean);
  const header = data ? [translate(data.groupLabel), ...data.columns.map((column) => translate(column.label))] : [];
  const body = data ? data.rows.map((row) => [name(row.label), ...row.values.map(String)]) : [];
  const total = data ? [translate(layout.total).toUpperCase(), ...data.total.map(String)] : [];

  async function sendEmail() {
    if (!token || !shown || !addresses.length) return;
    if (addresses.length > 5) return setExportError("Enter up to 5 email addresses.");
    setBusy("email");
    setNotice(null);
    setExportError(null);
    try {
      const result = await api.emailCompiledReport(token, { ...shown, lang: language }, { to: addresses, sender: chosenSender?.id, format: formats.includes(mailFormat) ? mailFormat : mainFormat });
      if (result.failed.length) {
        setRecipients(result.failed.join(", "));
        setExportError("Some emails could not be sent. Try the remaining addresses again.");
        return;
      }
      setNotice(result.demo ? "Demo accounts do not send real email." : "The report was emailed.");
      setRecipients("");
      setMailing(false);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "The email could not be sent. Try again later.");
    } finally {
      setBusy(null);
    }
  }

  async function run(action: "pdf" | "csv" | "share") {
    if (!token || !data || !shown) return;
    const format: ExportFormat = action === "share" ? mainFormat : action;
    const path = `/reports/compiled/export/${format}?${compileParams({ ...shown, lang: language })}`;
    const filename = `${data.filename}.${format}`;
    setBusy(action);
    setNotice(null);
    setExportError(null);
    try {
      const summary = [translate(data.title), ...facts.map(([label, value]) => `${translate(label)}: ${value}`), "", ...[header, ...body, total].map((row) => row.join(" | "))].join("\n");
      const outcome = action === "share" ? await shareExport(token, path, filename, format, summary) : await downloadExport(token, path, filename, format);
      setNotice(outcome === "saved" && Platform.OS === "android" ? "The file was saved in the folder you chose." : (outcomes[outcome] ?? null));
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "The file could not be created.");
    } finally {
      setBusy(null);
    }
  }

  const current = view ? periodLabel(view.period, view.from, layout.yearStart, language) : "";
  const stale = loading || invalid || Boolean(error);
  const wide = header.length > 3;

  const tableRow = (cells: string[], kind: "head" | "body" | "total", key: string | number) => (
    <View key={key} style={[styles.tr, kind === "head" && (layout.tint ? { backgroundColor: layout.tint } : styles.head), kind === "total" && styles.total, flip]}>
      {cells.map((cell, index) => (
        <View key={index} style={[index ? (wide ? styles.fixed : styles.num) : wide ? styles.fixedFirst : styles.first, index > 0 && (rtl ? styles.edgeRight : styles.edgeLeft)]}>
          <Text style={[styles.cell, kind !== "body" && styles.strong, index ? (rtl ? styles.alignLeft : styles.alignRight) : direction]}>{cell}</Text>
        </View>
      ))}
    </View>
  );
  const table = (
    <View style={[styles.table, wide && styles.wideTable]}>
      {tableRow(header, "head", "head")}
      {body.map((row, index) => tableRow(row, "body", index))}
      {tableRow(total, "total", "total")}
    </View>
  );

  const subtitle = !data
    ? ""
    : data.level === "all"
      ? translate("Totals from reports across all countries you oversee.")
      : data.level === "region"
        ? translate("Totals from reports in your region.")
        : translate("Totals from reports in your country.");

  return (
    <Screen verbatim title={translate("Compile reports")} subtitle={subtitle} onRefresh={load}>
      <View style={styles.block}>
        {view && choices.length > 1 ? <Chips value={view.period} onChange={choosePeriod} options={choices} /> : null}
        {!view ? null : view.period === "named" ? (
          <DropdownField label="Period" options={namedPeriods.map((item) => item.name)} value={view.named ?? ""} onChange={chooseNamed} />
        ) : custom ? (
          <View style={styles.block}>
            <View style={[styles.pair, flip]}>
              <View style={styles.half}>
                <DateField label="Start date" value={view.from} onChange={(from) => change({ from })} />
              </View>
              <View style={styles.half}>
                <DateField label="End date" value={view.to ?? ""} invalid={invalid} onChange={(to) => change({ to })} />
              </View>
            </View>
            {backwards ? <Text style={[ui.error, direction]}>{translate("The end date must be after the start date.")}</Text> : null}
            {tooLong ? (
              <Text style={[ui.error, direction]}>
                {translate("This date range is too long. Choose a shorter period.")} {translate("Maximum days")}: {limit}
              </Text>
            ) : null}
          </View>
        ) : (
          <View style={[styles.stepper, flip]}>
            <Pressable style={styles.step} onPress={() => step(-1)} accessibilityRole="button" accessibilityLabel={translate("Previous period")}>
              <Ionicons name={rtl ? "chevron-forward" : "chevron-back"} size={20} color={colors.text} />
            </Pressable>
            <Text style={styles.current}>{current}</Text>
            <Pressable style={styles.step} onPress={() => step(1)} accessibilityRole="button" accessibilityLabel={translate("Next period")}>
              <Ionicons name={rtl ? "chevron-back" : "chevron-forward"} size={20} color={colors.text} />
            </Pressable>
          </View>
        )}

        {data ? (
          <Pressable style={[styles.toggle, flip]} onPress={() => setOpen((value) => !value)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
            <Ionicons name="options-outline" size={18} color={colors.muted} />
            <Text style={[styles.toggleText, direction]} numberOfLines={1}>
              {[data.sourceLabel, data.groupLabel, data.status === "approved" ? "Approved only" : "All submitted", data.options.area]
                .filter(Boolean)
                .map((text) => translate(text))
                .join(" · ")}
            </Text>
            <Text style={ui.link}>{translate(open ? "Done" : "Filters")}</Text>
          </Pressable>
        ) : null}
      </View>

      {data && open ? (
        <Panel>
          <View>
            <FieldLabel label="Reports from" />
            <Chips value={view?.source ?? data.source} onChange={(source) => change({ source, group: undefined, area: undefined })} options={data.options.sources.map((item) => ({ value: item.value, label: translate(item.label) }))} />
          </View>
          {data.options.areas.length ? (
            <DropdownField
              label="Area"
              options={[ALL_AREAS, ...data.options.areas]}
              value={data.options.area || ALL_AREAS}
              onChange={(area) => change({ area: area === ALL_AREAS ? undefined : area, group: undefined })}
            />
          ) : null}
          <View>
            <FieldLabel label="Group by" />
            <Chips value={data.group} onChange={(group) => change({ group })} options={data.options.groups.map((item) => ({ value: item.value, label: translate(item.label) }))} />
          </View>
          <View>
            <FieldLabel label="Status" />
            {data.options.statusLocked ? (
              <Text style={[styles.fact, direction]}>{translate(data.status === "approved" ? "Approved only" : "All submitted")}</Text>
            ) : (
              <Chips
                value={view?.status ?? data.status}
                onChange={(status) => change({ status })}
                options={[
                  { value: "all", label: translate("All submitted") },
                  { value: "approved", label: translate("Approved only") },
                ]}
              />
            )}
            <Text style={[ui.meta, styles.hint, direction]}>
              {translate("Returned and rejected reports are never counted.")} {translate("Waiting for review")}: {data.waiting}
            </Text>
          </View>
        </Panel>
      ) : null}

      {error ? <Text style={[ui.error, direction]}>{translate(error)}</Text> : null}
      {!data && !error ? <Text style={ui.meta}>{translate("Loading...")}</Text> : null}

      {data && !error && !invalid ? (
        <View style={[styles.result, loading && ui.disabled]}>
          {data.rows.length ? (
            <>
              <View style={styles.sheet}>
                <View style={styles.brand}>
                  {layout.showLogo ? <Image source={require("../assets/gbtf-wordmark.jpg")} style={styles.logo} resizeMode="contain" accessibilityLabel={layout.organization} /> : null}
                  <Text style={styles.org}>{layout.organization}</Text>
                  {layout.tagline ? <Text style={styles.tagline}>{translate(layout.tagline)}</Text> : null}
                </View>
                <View style={styles.facts}>
                  <Text style={[styles.title, direction]} accessibilityRole="header">
                    {translate(data.title)}
                  </Text>
                  {data.demo ? <Text style={[styles.demo, direction]}>{translate("Demo account with sample data")}</Text> : null}
                  {facts.map(([label, value], index) => (
                    <Text key={index} style={[styles.fact, direction]}>
                      <Text style={styles.strong}>{translate(label)}: </Text>
                      {value}
                    </Text>
                  ))}
                </View>
                {wide ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator>
                    {table}
                  </ScrollView>
                ) : (
                  table
                )}
                {layout.note ? <Text style={[ui.meta, direction]}>{translate(layout.note)}</Text> : null}
                {footer ? <Text style={styles.footer}>{footer}</Text> : null}
              </View>
              <View style={styles.block}>
                {notice ? <Text style={[ui.success, direction]}>{translate(notice)}</Text> : null}
                {exportError && !(data.email && mailing) ? <Text style={[ui.error, direction]}>{translate(exportError)}</Text> : null}
                {mainFormat === "pdf" ? (
                  <Button title={busy === "pdf" ? "Preparing PDF..." : "Download PDF"} icon="download-outline" disabled={stale || Boolean(busy)} onPress={() => run("pdf")} />
                ) : (
                  <Button title={busy === "csv" ? "Preparing file..." : "Export CSV"} icon="grid-outline" disabled={stale || Boolean(busy)} onPress={() => run("csv")} />
                )}
                <View style={[ui.actionRow, flip]}>
                  <View style={ui.actionCell}>
                    <Button grow title={busy === "share" ? (mainFormat === "pdf" ? "Preparing PDF..." : "Preparing file...") : "Share"} icon="share-social-outline" tone="secondary" disabled={stale || Boolean(busy)} onPress={() => run("share")} />
                  </View>
                  {formats.length > 1 ? (
                    <View style={ui.actionCell}>
                      <Button grow title={busy === "csv" ? "Preparing file..." : "Export CSV"} icon="grid-outline" tone="secondary" disabled={stale || Boolean(busy)} onPress={() => run("csv")} />
                    </View>
                  ) : null}
                  {data.email ? (
                    <View style={ui.actionCell}>
                      <Button grow title="Email" icon="mail-outline" tone="secondary" disabled={stale || Boolean(busy)} onPress={() => setMailing((value) => !value)} />
                    </View>
                  ) : null}
                </View>
                {data.email && mailing ? (
                  <Panel title="Email this report">
                    <View>
                      <FormField label="Recipient email" value={recipients} onChangeText={setRecipients} keyboardType="email-address" />
                      <Text style={[ui.meta, styles.hint, direction]}>{translate(recipientHints[data.email.recipients])}</Text>
                    </View>
                    {senders.length > 1 ? (
                      <View>
                        <FieldLabel label="Send from" />
                        <Chips value={chosenSender?.id ?? ""} onChange={setSender} options={senders.map((item) => ({ value: item.id, label: item.name }))} />
                      </View>
                    ) : null}
                    {formats.length > 1 ? (
                      <View>
                        <FieldLabel label="File format" />
                        <Chips value={mailFormat} onChange={setMailFormat} options={formats.map((value) => ({ value, label: value.toUpperCase() }))} />
                      </View>
                    ) : null}
                    {exportError ? <Text style={[ui.error, direction]}>{translate(exportError)}</Text> : null}
                    <Button title={busy === "email" ? "Sending..." : "Send email"} icon="send-outline" disabled={stale || Boolean(busy) || !addresses.length} onPress={sendEmail} />
                  </Panel>
                ) : null}
                <Text style={[ui.meta, styles.filename]} selectable>
                  {data.filename}
                </Text>
              </View>
            </>
          ) : (
            <Empty
              icon="stats-chart-outline"
              text={
                data.status === "approved" && data.waiting && !data.options.statusLocked
                  ? "No approved reports for this period yet. Choose All submitted to include reports waiting for review."
                  : data.quarterly && data.period === "month"
                    ? "These reports cover a full quarter. Choose Quarterly or Yearly to see them."
                    : "No reports found for this period."
              }
            />
          )}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  reverse: { flexDirection: "row-reverse" },
  block: { gap: 10 },
  result: { gap: 16 },
  filename: { fontSize: 12, textAlign: "center" },
  pair: { flexDirection: "row", gap: 10 },
  half: { flex: 1, minWidth: 0 },
  stepper: { flexDirection: "row", alignItems: "center", backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md },
  step: { width: 48, height: 46, alignItems: "center", justifyContent: "center" },
  current: { flex: 1, textAlign: "center", color: colors.text, fontWeight: "600", fontSize: 16 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 46, paddingHorizontal: 12, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md },
  toggleText: { flex: 1, color: colors.muted, fontSize: 13 },
  hint: { marginTop: 8 },
  sheet: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 16, gap: 18 },
  brand: { alignItems: "center", gap: 4 },
  logo: { width: 160, height: 53, marginBottom: 8 },
  org: { color: colors.text, fontWeight: "700", fontSize: 16, textAlign: "center" },
  tagline: { color: colors.muted, fontSize: 12, textAlign: "center" },
  facts: { gap: 6 },
  title: { color: colors.text, fontWeight: "700", fontSize: 19, marginBottom: 4 },
  demo: { color: "#8A5A00", fontSize: 12 },
  fact: { color: colors.text, fontSize: 14, lineHeight: 20 },
  strong: { fontWeight: "700" },
  table: { borderWidth: 1, borderBottomWidth: 0, borderColor: colors.inputBorder },
  wideTable: { marginBottom: 8 },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderColor: colors.inputBorder },
  head: { backgroundColor: colors.primarySoft },
  total: { backgroundColor: "#F0F1F4" },
  first: { flex: 2, padding: 8, justifyContent: "center" },
  num: { flex: 1, padding: 8, justifyContent: "center" },
  fixedFirst: { width: 120, padding: 8, justifyContent: "center" },
  fixed: { width: 84, padding: 8, justifyContent: "center" },
  edgeLeft: { borderLeftWidth: 1, borderColor: colors.inputBorder },
  edgeRight: { borderRightWidth: 1, borderColor: colors.inputBorder },
  cell: { color: colors.text, fontSize: 13, lineHeight: 18 },
  alignRight: { textAlign: "right" },
  alignLeft: { textAlign: "left" },
  footer: { color: colors.muted, fontSize: 11, textAlign: "center", borderTopWidth: 1, borderColor: colors.border, paddingTop: 10 },
});
