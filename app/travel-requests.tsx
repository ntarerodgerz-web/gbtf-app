import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Screen } from "../src/components/Screen";
import { Empty, Button, Chips, Detail, Panel, ReviewActions, StatusBadge, ui, useDirection } from "../src/components/ReviewUi";
import { api, type TravelRequest } from "../src/lib/api";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore, useTranslationsReady } from "../src/store/locale";

const usd = (value: number) => `${Number(value || 0).toFixed(2)} USD`;
const day = (value?: string | null) => (value ? value.slice(0, 10) : "");
const isWaiting = (item: TravelRequest) => item.status === "SUBMITTED" || item.status === "UNDER_REVIEW";

export default function TravelRequestsScreen() {
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const language = useLocaleStore((state) => state.language);
  const translate = useLocaleStore((state) => state.t);
  const direction = useDirection();
  const [data, setData] = useState<{ canReview: boolean; requests: TravelRequest[] } | null>(null);
  const [filter, setFilter] = useState<"waiting" | "all">("waiting");
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canSubmit = Boolean(user?.permissions.includes("travel.submit") || user?.roles.includes("super_administrator"));

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setData(await api.travelRequests(token, language));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Travel requests could not be loaded.");
    }
  }, [token, language]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  useTranslationsReady(load);

  const requests = data?.requests ?? [];
  const waiting = requests.filter(isWaiting);
  const shown = data?.canReview && filter === "waiting" ? requests.filter((item) => isWaiting(item) || item.id === open) : requests;

  return (
    <Screen title="Travel funds" subtitle={data?.canReview ? "Review travel fund requests from trainers." : "Follow the status of your requests."} onRefresh={load}>
      {canSubmit ? <Button title="New travel request" tone={data?.canReview ? "secondary" : "primary"} onPress={() => router.push("/travel-form")} /> : null}
      {data?.canReview ? (
        <Chips
          value={filter}
          onChange={setFilter}
          options={[
            { value: "waiting", label: `${translate("Waiting for review")} (${waiting.length})` },
            { value: "all", label: translate("All") },
          ]}
        />
      ) : null}
      {error ? <Text style={[ui.error, direction]}>{translate(error)}</Text> : null}
      {!data && !error ? <Text style={ui.meta}>{translate("Loading...")}</Text> : null}
      {data && !shown.length ? <Empty icon="airplane-outline" text="No travel requests to show." /> : null}
      {shown.map((item) => (
        <Panel key={item.id}>
          <Pressable onPress={() => setOpen(open === item.id ? null : item.id)} style={styles.head} accessibilityRole="button" accessibilityState={{ expanded: open === item.id }}>
            <View style={ui.rowHead}>
              <Text style={[ui.rowTitle, direction]}>{data?.canReview ? item.name : item.location || item.classHostName}</Text>
              <StatusBadge status={item.status} />
            </View>
            <Text style={[ui.rowText, direction]}>{usd(item.totalFundsRequested)}</Text>
            <Text style={[ui.meta, direction]}>{[data?.canReview ? item.location : "", day(item.trainingStart)].filter(Boolean).join(" · ")}</Text>
            {item.reviewNotes ? <Text style={[ui.body, direction]}>{`${translate("Review notes")}: ${item.reviewNotes}`}</Text> : null}
            <Text style={[ui.link, direction]}>{translate(open === item.id ? "Hide details" : "Show details")}</Text>
          </Pressable>
          {open === item.id ? (
            <View style={styles.details}>
              <Detail label="Class host name" value={item.classHostName} />
              <Detail label="Location" value={item.location} />
              <Detail label="How many miles from trainer's home" value={item.milesFromHome} />
              <Detail label="Training Start Date" value={day(item.trainingStart)} />
              <Detail label="Training Finish Date" value={day(item.trainingFinish)} />
              <Detail label="How are you traveling to the training site?" value={translate(item.travelMethod)} />
              <Detail label="Where will you sleep at night?" value={translate(item.sleepLocation)} />
              <Detail label="Total travel cost (USD)" value={usd(item.totalTravelCost)} />
              <Detail label="Meal allowance (USD)" value={usd(item.mealAllowance)} />
              <Detail label="Total lodging (USD)" value={usd(item.totalLodgingCost)} />
              <Detail label="Total funds requested (USD)" value={usd(item.totalFundsRequested)} />
              <Detail label="Additional Comments" value={item.comments} />
              {data?.canReview ? (
                <ReviewActions
                  status={item.status}
                  decisions={["APPROVED", "REJECTED", "UNDER_REVIEW"]}
                  onDecide={async (decision, notes) => {
                    if (!token) return;
                    await api.reviewTravel(token, item.id, decision, notes);
                    await load();
                  }}
                />
              ) : null}
            </View>
          ) : null}
        </Panel>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: 4 },
  details: { gap: 10 },
});
