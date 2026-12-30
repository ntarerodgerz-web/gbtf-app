import { useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { CardButton } from "../../src/components/CardButton";
import { useAppConfig } from "../../src/store/appConfig";
import { useLocaleStore } from "../../src/store/locale";

const pages = [
  { title: "GBTF Trainer info", href: "/trainer-form" },
  { title: "Create a post", href: "/pages/create-post" },
  { title: "Trainers travel funds request form", href: "/travel-form" },
  { title: "GBTF Payment Initiation Form", href: "/payment-list" },
  { title: "GBTF Calendar", href: "/calendar-form" },
  { title: "GBTF Reports", href: "/reports" },
  { title: "GBTF Phone Beneficiary Log Form", href: "/beneficiary-form" },
  { title: "GBTF Statement of Faith", href: "/faith-form" },
  { title: "Africa Website", href: "/pages/africa-website" },
  { title: "Associates Contract", href: "/contract-form?kind=ASSOCIATE_CONTRACT" },
  { title: "FAQ", href: "/pages/faq" },
  { title: "Contracts", href: "/pages/contracts" },
] as const;

export default function MenuScreen() {
  const router = useRouter();
  const published = useAppConfig((state) => state.config.menus.pages);
  const translate = useLocaleStore((state) => state.t);
  const items = published?.length ? published.map((item) => ({ title: item.originalLabel || item.label, href: item.href })) : pages;
  return (
    <Screen title="GBTF App" subtitle="Home">
      {items.map((page) => (
        <CardButton key={page.title} title={translate(page.title)} onPress={() => router.push(page.href as never)} />
      ))}
    </Screen>
  );
}
