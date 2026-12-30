import { useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { CardButton, ListGroup } from "../../src/components/CardButton";
import { useDemoAccounts } from "../../src/components/DemoAccounts";
import { InstallAppButton } from "../../src/components/InstallPrompt";
import { LanguageSelector } from "../../src/components/LanguageSelector";

export default function MoreScreen() {
  const router = useRouter();
  const demoAccounts = useDemoAccounts();
  return (
    <Screen title="More" subtitle="Account, legal information, and language.">
      <ListGroup>
        <CardButton icon="log-in-outline" title="Sign in" subtitle="Open an existing GBTF account." onPress={() => router.push("/login")} />
        <CardButton icon="person-add-outline" title="Create account" subtitle="Register for GBTF member services." onPress={() => router.push("/register")} />
        {demoAccounts?.length ? (
          <CardButton icon="flask-outline" title="Try a demo account" subtitle="Explore the app as each GBTF role." onPress={() => router.push("/demo" as never)} />
        ) : null}
      </ListGroup>
      <ListGroup>
        <CardButton icon="language-outline" title="language" right={<LanguageSelector />} />
        <InstallAppButton />
        <CardButton icon="shield-checkmark-outline" title="Privacy Policy" subtitle="How GBTF handles personal information." onPress={() => router.push("/privacy")} />
        <CardButton icon="reader-outline" title="Terms of Use" subtitle="Rules for using the GBTF App." onPress={() => router.push("/terms")} />
      </ListGroup>
    </Screen>
  );
}
