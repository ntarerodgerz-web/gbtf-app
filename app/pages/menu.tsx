import { useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { CardButton, ListGroup } from "../../src/components/CardButton";
import { useAuthStore } from "../../src/store/auth";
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

const icons: [RegExp, string][] = [
  [/trainer/, "people-outline"],
  [/create/, "create-outline"],
  [/travel/, "airplane-outline"],
  [/payment/, "cash-outline"],
  [/calendar|event/, "calendar-outline"],
  [/report/, "bar-chart-outline"],
  [/beneficiar/, "phone-portrait-outline"],
  [/faith/, "book-outline"],
  [/website/, "globe-outline"],
  [/faq/, "help-circle-outline"],
  [/contract/, "document-text-outline"],
];
const iconFor = (href: string) => icons.find(([pattern]) => pattern.test(href))?.[1] ?? "folder-open-outline";

export default function MenuScreen() {
  const router = useRouter();
  const published = useAppConfig((state) => state.config.menus.pages);
  const label = useLocaleStore((state) => state.label);
  const user = useAuthStore((state) => state.user);
  const can = (code: string) => !user || user.roles.includes("super_administrator") || user.permissions.includes(code);
  const allowed = (href: string) => {
    if (href.startsWith("/beneficiary-form")) return can("beneficiaries.submit");
    if (href.startsWith("/travel-form")) return can("travel.submit") || can("travel.review");
    return true;
  };
  const target = (href: string) => (href.startsWith("/travel-form") && user && can("travel.review") ? "/travel-requests" : href);
  const items = published?.length
    ? published.map((item) => ({ title: item.originalLabel || item.label, shown: label(item.originalLabel, item.label), href: item.href }))
    : pages.map((item) => ({ title: item.title as string, shown: label(item.title, item.title), href: item.href as string }));
  return (
    <Screen title="All GBTF pages">
      <ListGroup>
      {items.filter((page) => allowed(page.href)).map((page) => (
        <CardButton key={page.title} verbatim icon={iconFor(page.href)} title={page.shown} onPress={() => router.push(target(page.href) as never)} />
      ))}
      </ListGroup>
    </Screen>
  );
}
