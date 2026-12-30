import { useCallback, useEffect, useState } from "react";
import { Linking, Text } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { CardButton, ListGroup } from "../../src/components/CardButton";
import { contractPages, nativeFormRoutes, preservedPages } from "../../src/content/catalog";
import { api } from "../../src/lib/api";
import { useAuthStore } from "../../src/store/auth";
import { useLocaleStore } from "../../src/store/locale";
import { ui } from "../../src/components/ReviewUi";

export default function PreservedPageScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const translate = useLocaleStore((state) => state.t);
  const page = preservedPages[slug ?? ""];
  const nativeHref = nativeFormRoutes[slug ?? ""];
  const [contracts, setContracts] = useState<{ title: string; kind: string }[]>(
    contractPages.map((item) => ({ title: item.title, kind: item.kind })),
  );

  const refreshData = useCallback(() => {
    if (slug !== "contracts" || !token) return;
    return api
      .contracts(token)
      .then((result) => {
        const yearly = result.templates.filter((item) => item.kind !== "ASSOCIATE_CONTRACT");
        const known = contractPages
          .map((item) => yearly.find((template) => template.kind === item.kind))
          .filter((item): item is (typeof yearly)[number] => Boolean(item));
        const extra = yearly.filter((item) => !contractPages.some((page) => page.kind === item.kind));
        const ordered = [...known, ...extra];
        if (ordered.length) setContracts(ordered.map((item) => ({ title: item.title, kind: item.kind })));
      })
      .catch(() => undefined);
  }, [slug, token]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  if (!page) {
    return (
      <Screen onRefresh={refreshData} title="Page not found">
        <Text>{translate("This GBTF page is not in the current catalogue.")}</Text>
      </Screen>
    );
  }

  return (
    <Screen onRefresh={refreshData} title={page.title} subtitle={page.summary}>
      {page.externalUrl ? (
        <CardButton
          icon="globe-outline"
          title="Open website"
          subtitle={page.externalUrl}
          onPress={() => Linking.openURL(page.externalUrl!)}
        />
      ) : null}
      {slug === "contracts" ? (
        <ListGroup>
          {contracts.map((contract) => (
            <CardButton
              key={contract.kind}
              icon="document-text-outline"
              title={contract.title}
              onPress={() => router.push({ pathname: "/contract-form", params: { kind: contract.kind } })}
            />
          ))}
        </ListGroup>
      ) : null}
      {nativeHref ? (
        <CardButton
          icon="create-outline"
          title="Open native form"
          subtitle="Saves this GBTF record in the platform database."
          onPress={() => router.push(nativeHref as never)}
        />
      ) : null}
      {slug === "associates-contract" ? (
        <CardButton
          icon="create-outline"
          title="Open native form"
          subtitle="Saves this signed Associate Contract in the platform database."
          onPress={() => router.push({ pathname: "/contract-form", params: { kind: "ASSOCIATE_CONTRACT" } })}
        />
      ) : null}
      {slug === "contracts" ? null : (
        <>
          <CardButton
            icon="open-outline"
            title="Open current form or page"
            subtitle="Uses the existing GBTF Jotform page until the native version is finished."
            onPress={() => router.push({ pathname: "/portal", params: { url: page.jotformUrl } })}
          />
          <Text style={ui.meta}>
            {translate("This keeps every current GBTF function available while the independent platform is built.")}
          </Text>
        </>
      )}
    </Screen>
  );
}
