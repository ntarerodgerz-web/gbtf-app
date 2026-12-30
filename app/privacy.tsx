import { Screen } from "../src/components/Screen";
import { privacyPolicy } from "../src/content/legal";
import { OfficialDocument } from "../src/components/OfficialDocument";

export default function PrivacyScreen() {
  return (
    <Screen title="Privacy Policy">
      <OfficialDocument text={privacyPolicy} documentId="privacy" official={false} />
    </Screen>
  );
}
