import { useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { CardButton, ListGroup } from "../../src/components/CardButton";
import { YoutubePlayer } from "../../src/components/YoutubePlayer";

export default function ResourcesScreen() {
  const router = useRouter();
  return (
    <Screen title="Resources" subtitle="Watch the video below to learn how to use the app efficiently">
      <YoutubePlayer videoId="7WKSlLbc28g" />
      <ListGroup>
        <CardButton icon="school-outline" title="Tutorials" onPress={() => router.push("/pages/faq")} />
        <CardButton icon="document-text-outline" title="Contracts" onPress={() => router.push("/pages/contracts")} />
        <CardButton icon="grid-outline" title="All GBTF pages" onPress={() => router.push("/pages/menu")} />
      </ListGroup>
    </Screen>
  );
}
