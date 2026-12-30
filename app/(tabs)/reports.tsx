import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { ApproveAll } from "../../src/components/ApproveAll";
import { CardButton } from "../../src/components/CardButton";
import { DropdownField, FieldLabel } from "../../src/components/FormField";
import { Button, Chips, Empty, Panel, ReportRow, SearchBox, scopeText, ui, useDirection } from "../../src/components/ReviewUi";
import { reportRoles } from "../../src/content/catalog";
import { api, type ReportList, type ReportView } from "../../src/lib/api";
import { useAuthStore } from "../../src/store/auth";
import { AuthRequired } from "../../src/components/AuthRequired";
import { useLocaleStore } from "../../src/store/locale";

const statuses = ["", "APPROVED", "RETURNED", "REJECTED"];

export default function ReportsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ view?: ReportView; status?: string }>();
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const translate = useLocaleStore((state) => state.t);
  const direction = useDirection();
  const [role, setRole] = useState("");
  const [otherRole, setOtherRole] = useState("");
  const [view, setView] = useState<ReportView | undefined>(params.view);
  const [status, setStatus] = useState(params.status ?? "");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [shownSearch, setShownSearch] = useState("");
  const [list, setList] = useState<ReportList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const turn = useRef(0);

  useEffect(() => {
    setView(params.view);
    setStatus(params.status ?? "");
    setSearch("");
    setQuery("");
    setList(null);
  }, [userId]);

  useEffect(() => {
    if (!params.view) return;
    setView(params.view);
    setStatus(params.status ?? "");
    router.setParams({ view: undefined, status: undefined });
  }, [params.view, params.status, router]);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 400);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    if (!token) return;
    const mine = ++turn.current;
    try {
      const result = await api.reports(token, { view, status: view === "waiting" ? "" : status, search: query });
      if (mine !== turn.current) return;
      setList(result);
      setShownSearch(query);
      setError(null);
    } catch (err) {
      if (mine === turn.current) setError(err instanceof Error ? err.message : "Reports could not be loaded.");
    }
  }, [token, view, status, query]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function more() {
    if (!token || !list) return;
    const mine = turn.current;
    setLoadingMore(true);
    try {
      const next = await api.reports(token, { view: list.view, status: list.view === "waiting" ? "" : status, search: query, page: list.page + 1 });
      if (mine === turn.current) setList({ ...next, reports: [...list.reports, ...next.reports] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reports could not be loaded.");
    } finally {
      setLoadingMore(false);
    }
  }

  useFocusEffect(
    useCallback(() => {
      setRole("");
      setOtherRole("");
    }, []),
  );

  useEffect(() => {
    if (!role || role === "Other") return;
    router.push({ pathname: "/report-form", params: { role } });
  }, [role, router]);

  if (!token) return <AuthRequired title="GBTF Reports" />;

  const access = list?.access;
  const team = Boolean(access?.canViewOthers);

  const submit = (
    <Panel title="Submit Report">
      <DropdownField label="Select your GBTF Role first" required options={reportRoles} value={role} onChange={setRole} />
      {role === "Other" ? (
        <View>
          <FieldLabel label="Describe your GBTF role" required />
          <TextInput value={otherRole} onChangeText={setOtherRole} placeholder={translate("Type your role")} style={[ui.input, direction]} />
        </View>
      ) : null}
      {role === "Other" && otherRole.trim() ? (
        <CardButton
          verbatim
          title={translate("Continue")}
          subtitle={`${translate("Role entered")}: ${otherRole.trim()}`}
          onPress={() => router.push({ pathname: "/report-form", params: { role, otherRole: otherRole.trim() } })}
        />
      ) : null}
    </Panel>
  );

  return (
    <Screen verbatim title={translate("GBTF Reports")} subtitle={access ? scopeText(access, translate) : translate("Reporting digitally")} onRefresh={load}>
      {access?.canReview ? (
        <CardButton icon="stats-chart-outline" title="Compile reports" subtitle="View, download, or share totals" onPress={() => router.push("/compile-reports" as never)} />
      ) : null}
      {access && team ? (
        <Chips<ReportView>
          value={view ?? list!.view}
          onChange={(next) => {
            setView(next);
            setStatus("");
          }}
          options={[
            { value: "waiting", label: `${translate("Waiting for review")} (${list!.waiting})` },
            { value: "team", label: translate("All reports") },
            ...(access.canSubmit ? [{ value: "mine" as const, label: translate("My reports") }] : []),
          ]}
        />
      ) : null}
      {access?.canSubmit && (!team || (view ?? list!.view) === "mine") ? submit : null}
      {!access && error ? submit : null}
      {error ? <Text style={[ui.error, direction]}>{translate(error)}</Text> : null}
      {!list && !error ? <Text style={ui.meta}>{translate("Loading...")}</Text> : null}
      {list && access && access.level !== "none" ? (
        <View style={styles.block}>
          {!team ? <Text style={[ui.heading, direction]}>{translate("My reports")}</Text> : null}
          {team && list.view !== "mine" ? (
            <SearchBox value={search} onChangeText={setSearch} placeholder="Search by name, church, or country" />
          ) : null}
          {(view ?? list.view) !== "waiting" && (list.total > 0 || status) ? (
            <Chips
              value={status}
              onChange={setStatus}
              options={statuses.map((value) => ({ value, label: translate(value || "All") }))}
            />
          ) : null}
          {access.canReview && list.view !== "mine" ? <ApproveAll key={`${list.view}:${list.view === "waiting" ? "" : status}`} count={list.approvable ?? 0} search={shownSearch} onDone={load} /> : null}
          {list.reports.map((report) => (
            <ReportRow key={report.id} report={report} />
          ))}
          {!list.reports.length ? (
            <Empty text={list.view === "waiting" && !query ? "No reports are waiting for review." : "No reports found."} />
          ) : null}
          {list.hasMore ? <Button title={loadingMore ? "Loading..." : "Show more"} tone="secondary" disabled={loadingMore} onPress={more} /> : null}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { gap: 10 },
});
