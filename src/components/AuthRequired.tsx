import { useRouter } from "expo-router";
import { Screen } from "./Screen";
import { useLocaleStore } from "../store/locale";
import { Button } from "./ReviewUi";

export function AuthRequired({ title }: { title: string }) {
  const router = useRouter();
  const translate = useLocaleStore((state) => state.t);
  return (
    <Screen title={title} subtitle={translate("signInRequired")}>
      <Button title="signIn" onPress={() => router.push("/login")} />
    </Screen>
  );
}
