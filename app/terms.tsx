import { Screen } from "../src/components/Screen";
import { termsOfUse } from "../src/content/legal";
import { OfficialDocument } from "../src/components/OfficialDocument";

export default function TermsScreen() {
  return (
    <Screen title="Terms of Use">
      <OfficialDocument text={termsOfUse} documentId="terms" official={false} />
    </Screen>
  );
}
