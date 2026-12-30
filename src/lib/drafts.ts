import { deleteStoredValue, getStoredValue, setStoredValue } from "./storage";

export async function saveFormDraft(formKey: string, payload: unknown) {
  await setStoredValue(`gbtf.draft.${formKey}`, JSON.stringify(payload));
}

export async function loadFormDraft<T>(formKey: string): Promise<T | null> {
  const raw = await getStoredValue(`gbtf.draft.${formKey}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function clearFormDraft(formKey: string) {
  await deleteStoredValue(`gbtf.draft.${formKey}`);
}
