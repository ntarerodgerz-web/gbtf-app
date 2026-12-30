import { useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { CardButton } from "../../src/components/CardButton";
import { LanguageSelector } from "../../src/components/LanguageSelector";

export default function MoreScreen() {
  const router = useRouter();
  return (
    <Screen title="More" subtitle="Account, legal information, and language.">
      <LanguageSelector />
      <CardButton title="Create account" subtitle="Register for GBTF member services." onPress={() => router.push("/register")} />
      <CardButton title="Sign in" subtitle="Open an existing GBTF account." onPress={() => router.push("/login")} />
      <CardButton title="Privacy Policy" subtitle="How GBTF handles personal information." onPress={() => router.push("/privacy")} />
      <CardButton title="Terms of Use" subtitle="Rules for using the GBTF App." onPress={() => router.push("/terms")} />
    </Screen>
  );
}
