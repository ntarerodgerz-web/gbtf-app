import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { useAuthStore } from "../../src/store/auth";
import { useLocaleStore, useTranslationsReady } from "../../src/store/locale";
import { api } from "../../src/lib/api";
import { colors } from "../../src/theme";

export default function GenericFormScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);
  const language = useLocaleStore((state) => state.language);
  const translate = useLocaleStore((state) => state.t);
  const [form, setForm] = useState<{
    slug: string;
    title: string;
    originalTitle?: string;
    description?: string | null;
    originalDescription?: string | null;
    publicSubmit?: boolean;
    fields: { key: string; label: string; originalLabel?: string; type: string; required?: boolean }[];
  } | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [original, setOriginal] = useState(false);
  const fields = useMemo(() => form?.fields ?? [], [form]);

  const refreshData = useCallback(() => {
    if (!slug) return;
    return api
      .form(slug, language, token ?? undefined)
      .then((result) => setForm(result.form))
      .catch((err) => setError(err instanceof Error ? err.message : "This published form is not available."));
  }, [slug, language, token]);

  useTranslationsReady(refreshData);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  if (!form) {
    return (
      <Screen onRefresh={refreshData} title="Form">
        <Text>{error ? translate(error) : translate("Loading form...")}</Text>
        {error?.includes("Sign in") ? (
          <Pressable onPress={() => router.push("/login")} style={styles.button}>
            <Text style={styles.buttonText}>{translate("signIn")}</Text>
          </Pressable>
        ) : null}
      </Screen>
    );
  }

  return (
    <Screen verbatim onRefresh={refreshData} title={original ? form.originalTitle || form.title : form.title} subtitle={(original ? form.originalDescription : form.description) ?? undefined}>
      <Pressable onPress={() => setOriginal((value) => !value)}>
        <Text style={styles.link}>{original ? translate("translateMine") : translate("viewOriginal")}</Text>
      </Pressable>
      {fields.map((field) => (
        <TextInput
          key={field.key}
          placeholder={original ? field.originalLabel || field.label : field.label}
          value={values[field.key] ?? ""}
          onChangeText={(text) => setValues((current) => ({ ...current, [field.key]: text }))}
          style={styles.input}
        />
      ))}
      {error ? <Text style={styles.error}>{translate(error)}</Text> : null}
      <Pressable
        style={styles.button}
        onPress={async () => {
          try {
            if (!token && !form.publicSubmit) throw new Error("Sign in is required.");
            await api.submitGenericForm(token ?? undefined, form.slug, values, language);
            router.back();
          } catch (err) {
            setError(err instanceof Error ? err.message : "The form could not be submitted.");
          }
        }}
      >
        <Text style={styles.buttonText}>{translate("Submit")}</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.white,
    color: colors.text,
  },
  button: { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "600" },
  error: { color: colors.danger },
  link: { color: colors.primary, fontWeight: "600" },
});
