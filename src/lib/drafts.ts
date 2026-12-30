import { useAuthStore } from "../store/auth";
import { deleteStoredValue, getStoredValue, setStoredValue } from "./storage";

const keyFor = (formKey: string) => `gbtf.draft.${useAuthStore.getState().user?.isDemo ? "demo." : ""}${formKey}`;

export async function saveFormDraft(formKey: string, payload: unknown) {
  await setStoredValue(keyFor(formKey), JSON.stringify(payload));
}

export async function loadFormDraft<T>(formKey: string): Promise<T | null> {
  const raw = await getStoredValue(keyFor(formKey));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function clearFormDraft(formKey: string) {
  await deleteStoredValue(keyFor(formKey));
}
