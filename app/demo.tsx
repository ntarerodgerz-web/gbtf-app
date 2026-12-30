import { Text } from "react-native";
import { useRouter } from "expo-router";
import { Screen } from "../src/components/Screen";
import { dashboardOnProfile } from "../src/components/Dashboard";
import { DemoAccounts, useDemoAccounts } from "../src/components/DemoAccounts";
import { ui } from "../src/components/ReviewUi";
import { useAuthStore } from "../src/store/auth";
import { useLocaleStore } from "../src/store/locale";

export default function DemoScreen() {
  const router = useRouter();
  const accounts = useDemoAccounts();
  const user = useAuthStore((state) => state.user);
  const translate = useLocaleStore((state) => state.t);
  return (
    <Screen title="Demo accounts">
      {user && !user.isDemo ? (
        <Text style={ui.meta}>{translate("Log out of your account before trying a demo account.")}</Text>
      ) : !accounts ? (
        <Text style={ui.meta}>{translate("Loading...")}</Text>
      ) : accounts.length ? (
        <DemoAccounts
          accounts={accounts}
          onDone={() => {
            if (router.canDismiss()) router.dismissAll();
            // Demo visitors come to see what a role can do, so they land wherever its dashboard is.
            router.replace(dashboardOnProfile(useAuthStore.getState().user) ? "/(tabs)/profile" : "/(tabs)");
          }}
        />
      ) : (
        <Text style={ui.meta}>{translate("Demo accounts are not available right now.")}</Text>
      )}
    </Screen>
  );
}
