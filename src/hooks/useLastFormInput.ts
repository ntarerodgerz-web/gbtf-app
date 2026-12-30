import { useEffect, useState } from "react";
import { api } from "../lib/api";

export function useLastFormInput<T extends Record<string, unknown>>(token: string | null, formKey: string) {
  const [payload, setPayload] = useState<T | null>(null);
  const [offer, setOffer] = useState(false);

  useEffect(() => {
    if (!token) return;
    api
      .lastFormInput(token, formKey)
      .then((result) => {
        if (result.payload && typeof result.payload === "object") {
          setPayload(result.payload as T);
          setOffer(true);
        }
      })
      .catch(() => undefined);
  }, [token, formKey]);

  return {
    payload,
    offer,
    dismiss: () => setOffer(false),
    remember: async (next: T) => {
      if (!token) return;
      await api.saveLastFormInput(token, formKey, next).catch(() => undefined);
    },
  };
}
