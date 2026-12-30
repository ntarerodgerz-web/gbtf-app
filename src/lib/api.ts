import { canQueuePath, enqueueRequest, listQueuedRequests, removeQueuedRequest } from "./offlineQueue";

function resolveApiUrl() {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  if (typeof window !== "undefined" && window.location?.hostname && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
    return window.location.origin;
  }
  return __DEV__ ? "http://localhost:4000" : "https://app.gbtfinafrica.com";
}

export const API_URL = resolveApiUrl();

type RefreshAccessToken = () => Promise<string | null>;
let refreshAccessToken: RefreshAccessToken | null = null;

export function setRefreshAccessToken(handler: RefreshAccessToken | null) {
  refreshAccessToken = handler;
}

export type SessionUser = {
  id: string;
  email: string;
  roles: string[];
  permissions: string[];
  profile: {
    firstName: string;
    lastName: string;
    phone?: string | null;
    countryName?: string | null;
    regionName?: string | null;
  } | null;
  adminAccess?: { allowed: boolean; modify: boolean; data: boolean };
};

export type AppConfig = {
  theme: {
    organizationName: string;
    appName: string;
    tagline: string;
    originalTagline?: string;
    logoFileId?: string | null;
    colors: Record<string, string>;
    fonts: { headingSize?: number; bodySize?: number };
    layout: { cardRadius?: number };
  };
  pages: { slug: string; title: string; originalTitle?: string; summary?: string | null; originalSummary?: string | null; kind: string; nativeRoute?: string | null; blocks: { type: string; text?: string; originalText?: string; url?: string }[] }[];
  menus: Record<string, { id: string; label: string; originalLabel?: string; icon?: string | null; href: string }[]>;
  announcements: { id: string; title: string; body: string; contentType: string }[];
  forms: { slug: string; title: string; description?: string | null; publicSubmit?: boolean; fields: { key: string; label: string; type: string; required?: boolean }[] }[];
};

async function request<T>(path: string, options: RequestInit = {}, token?: string, retried = false, timeoutMs = 12000, skipQueue = false): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers ?? {}),
      },
    });
  } catch (error) {
    const method = String(options.method ?? "GET").toUpperCase();
    if (!skipQueue && canQueuePath(path, method) && typeof options.body === "string") {
      await enqueueRequest({ path, method, body: options.body });
      throw new Error("Saved on this device. GBTF will send it when the server is reachable.");
    }
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("The GBTF server did not respond. Check that the API is running.");
    }
    throw new Error("Could not reach the GBTF server. Check that the API is running.");
  } finally {
    clearTimeout(timeout);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && token && !retried && refreshAccessToken && path !== "/auth/refresh") {
      const nextToken = await refreshAccessToken();
      if (nextToken) return request<T>(path, options, nextToken, true, timeoutMs);
    }
    throw new Error(data?.error?.message ?? "Request failed");
  }
  return data as T;
}

export async function flushQueuedRequests(token?: string) {
  const items = await listQueuedRequests();
  for (const item of items) {
    try {
      await request(item.path, { method: item.method, body: item.body ?? undefined }, token, false, 12000, true);
      await removeQueuedRequest(item.id);
    } catch {
      break;
    }
  }
}

export const api = {
  login(email: string, password: string) {
    return request<{ accessToken: string; refreshToken: string; user: SessionUser }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },
  register(body: { email: string; password: string; firstName: string; lastName: string; phone?: string }) {
    return request<{ accessToken: string; refreshToken: string; user: SessionUser }>("/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  publicEvents(language: string) {
    return request<{
      events: {
        id: string;
        title: string;
        originalTitle?: string | null;
        eventType?: string | null;
        startsAt?: string | null;
        endsAt?: string | null;
        location?: string;
        note?: string | null;
        originalNote?: string | null;
        imageFileId?: string | null;
      }[];
    }>(`/public/events?lang=${encodeURIComponent(language)}`);
  },
  me(token: string) {
    return request<SessionUser>("/me", {}, token);
  },
  appConfig(token?: string, language = "en") {
    return request<AppConfig>(`/catalog/app?lang=${encodeURIComponent(language)}`, {}, token, false, 30000);
  },
  languages() {
    return request<{ languages: { code: string; name: string; nativeName: string; rtl: boolean; enabled: boolean }[] }>("/public/languages");
  },
  publicHome(language: string, token?: string) {
    return request<{
      theme: AppConfig["theme"];
      sections: { code: string; title: string; originalTitle?: string; visible: boolean; sortOrder: number }[];
      website: string;
      social: { title: string; url: string }[];
      posts: {
        id: string;
        title: string;
        body: string;
        originalTitle: string;
        originalBody: string;
        originalLanguage: string;
        contentType: string;
        homeSection?: string | null;
        featuredImageId?: string | null;
        featuredImages?: string[];
        mediaJson?: unknown;
        publishedAt?: string | null;
        category?: string | null;
        originalCategory?: string | null;
        authorName?: string | null;
        priority?: string | null;
        translationStatus: string;
      }[];
      media: { id: string; title: string; originalTitle?: string; caption?: string | null; originalCaption?: string | null; mimeType: string; category?: string | null; publishedAt?: string | null; isDemo?: boolean }[];
      conversations: { id: string; title: string; originalTitle: string; body: string }[];
      links: { id: string; title: string; originalTitle?: string; url?: string | null; description?: string | null; originalDescription?: string | null; category: string; isDemo?: boolean }[];
    }>(`/public/home?lang=${encodeURIComponent(language)}`, {}, token, false, 30000);
  },
  publicPost(id: string, language: string) {
    return request<{
      post: {
        id: string;
        title: string;
        body: string;
        originalTitle: string;
        originalBody: string;
        category?: string | null;
        authorName?: string | null;
        publishedAt?: string | null;
        featuredImages?: string[];
        mediaJson?: unknown;
        contentType?: string;
      };
    }>(`/public/posts/${id}?lang=${encodeURIComponent(language)}`);
  },
  myPosts(token: string) {
    return request<{ posts: { id: string; title: string; body: string; contentType: string; status: string; reviewNote?: string | null }[] }>(
      "/public/posts/mine",
      {},
      token,
    );
  },
  createPost(token: string, body: { title: string; body: string; contentType: string; category?: string; imageIds: string[] }) {
    return request<{ post: { id: string; status: string } }>("/public/posts", { method: "POST", body: JSON.stringify(body) }, token);
  },
  conversation(id: string, language: string, token?: string) {
    return request<{ conversation: { id: string; title: string; originalTitle: string; posts: { id: string; authorName: string; body: string; originalBody: string; originalLanguage: string }[] } }>(
      `/public/conversations/${id}?lang=${encodeURIComponent(language)}`,
      {},
      token,
    );
  },
  postConversation(id: string, body: { body: string; language: string; authorName?: string }, token?: string) {
    return request<{ post: { id: string } }>(`/public/conversations/${id}/posts`, { method: "POST", body: JSON.stringify(body) }, token);
  },
  form(slug: string, language: string, token?: string) {
    return request<{
      form: {
        slug: string;
        title: string;
        originalTitle?: string;
        description?: string | null;
        originalDescription?: string | null;
        publicSubmit?: boolean;
        fields: { key: string; label: string; originalLabel?: string; type: string; required?: boolean }[];
      };
    }>(`/catalog/forms/${encodeURIComponent(slug)}?lang=${encodeURIComponent(language)}`, {}, token);
  },
  submitGenericForm(token: string | undefined, slug: string, payload: Record<string, unknown>, language = "en") {
    return request<{ id: string }>(`/catalog/forms/${encodeURIComponent(slug)}`, { method: "POST", body: JSON.stringify({ payload, language }) }, token);
  },
  refresh(refreshToken: string) {
    return request<{ accessToken: string; user: SessionUser }>("/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    });
  },
  logout(refreshToken: string) {
    return request<{ ok: boolean }>("/auth/logout", {
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    });
  },
  submitReport(token: string, body: Record<string, unknown>) {
    return request<{ id: string; reportType: string; status: string }>(
      "/reports",
      { method: "POST", body: JSON.stringify(body) },
      token,
    );
  },
  myReports(token: string) {
    return request<{
      reports: { id: string; reportType: string; status: string; submittedAt: string; otherRoleDescription: string | null }[];
    }>("/reports/mine", {}, token);
  },
  submitTravel(token: string, body: Record<string, unknown>) {
    return request<{ id: string; status: string; totalFundsRequested: number }>(
      "/travel-requests",
      { method: "POST", body: JSON.stringify(body) },
      token,
    );
  },
  myTrainer(token: string) {
    return request<{ trainer: Record<string, string | null> | null }>("/trainers/me", {}, token);
  },
  saveTrainer(token: string, body: Record<string, unknown>) {
    return request<{ trainer: { id: string } }>("/trainers/me", { method: "PUT", body: JSON.stringify(body) }, token);
  },
  submitBeneficiary(token: string, body: Record<string, unknown>) {
    return request<{ id: string }>("/phone-beneficiaries", { method: "POST", body: JSON.stringify(body) }, token);
  },
  submitEvent(token: string, body: Record<string, unknown>) {
    return request<{ id: string; notificationText: string }>(
      "/events",
      { method: "POST", body: JSON.stringify(body) },
      token,
    );
  },
  events(token: string) {
    return request<{
      events: { id: string; title: string | null; eventType: string | null; startsAt: string | null; coordinatorName: string | null }[];
    }>("/events", {}, token);
  },
  faith(token: string) {
    return request<{ version: string; body: string }>("/faith", {}, token);
  },
  acceptFaith(token: string, body: Record<string, unknown>) {
    return request<{ id: string }>("/faith/accept", { method: "POST", body: JSON.stringify(body) }, token);
  },
  contracts(token: string) {
    return request<{
      templates: {
        kind: string;
        title: string;
        body: string;
        jotformFormId: string | null;
        commitment: string | null;
        needsYear: boolean;
        needsPosition: boolean;
        needsRepresentative: boolean;
        needsAcknowledgment: boolean;
      }[];
    }>("/contracts", {}, token);
  },
  signContract(token: string, body: Record<string, unknown>) {
    return request<{ id: string; status: string }>("/contracts/sign", { method: "POST", body: JSON.stringify(body) }, token);
  },
  signedContract(token: string, id: string) {
    return request<{
      contract: {
        id: string;
        title: string;
        body: string;
        commitment: string | null;
        needsRepresentative: boolean;
        signerFirstName: string;
        signerLastName: string;
        signedAt: string;
        calendarYear: string | null;
        position: string | null;
        status: string;
      };
    }>(`/contracts/signed/${id}`, {}, token);
  },
  pendingContracts(token: string) {
    return request<{
      contracts: { id: string; title: string; signerFirstName: string; signerLastName: string; signedAt: string; status: string }[];
    }>("/contracts/pending", {}, token);
  },
  countersignContract(token: string, id: string, body: Record<string, unknown>) {
    return request<{ id: string; status: string }>(`/contracts/signed/${id}/countersign`, {
      method: "POST",
      body: JSON.stringify(body),
    }, token);
  },
  lastFormInput(token: string, formKey: string) {
    return request<{ payload: Record<string, unknown> | null; updatedAt: string | null }>(
      `/me/last-inputs/${encodeURIComponent(formKey)}`,
      {},
      token,
    );
  },
  saveLastFormInput(token: string, formKey: string, payload: Record<string, unknown>) {
    return request<{ payload: Record<string, unknown> }>("/me/last-inputs", {
      method: "PUT",
      body: JSON.stringify({ formKey, payload }),
    }, token);
  },
  notifications(token: string, language = "en") {
    return request<{
      notifications: {
        id: string;
        title: string;
        body: string;
        readAt: string | null;
        createdAt: string;
        entityType?: string | null;
        entityId?: string | null;
      }[];
    }>(`/notifications?lang=${encodeURIComponent(language)}`, {}, token);
  },
  submitPayment(token: string, body: Record<string, unknown>) {
    return request<{ payment: { id: string; uniquePaymentReference: string; status: string } }>(
      "/payments",
      { method: "POST", body: JSON.stringify(body) },
      token,
    );
  },
  myPayments(token: string) {
    return request<{
      payments: {
        id: string;
        uniquePaymentReference: string;
        recipientFirstName: string;
        recipientLastName: string;
        status: string;
        paymentAmountUsd: number;
      }[];
    }>("/payments/mine", {}, token);
  },
  payment(token: string, id: string) {
    return request<{
      payment: {
        id: string;
        status: string;
        uniquePaymentReference: string;
        recipientFirstName: string;
        recipientLastName: string;
        recipientEmail: string;
        recipientCountry: string;
        paymentAmountUsd: number;
        amountLocalCurrency: number | null;
        currencySent: string;
        paymentDate: string;
        paymentMethod: string;
        transactionReference: string | null;
        managerFirstName: string;
        managerLastName: string;
        managerEmail: string;
        notes: string | null;
      };
    }>(`/payments/${id}`, {}, token);
  },
  signPayment(token: string, id: string, body: Record<string, unknown>) {
    return request<{ payment: { id: string; uniquePaymentReference: string; status: string } }>(
      `/payments/${id}/sign`,
      { method: "POST", body: JSON.stringify(body) },
      token,
    );
  },
  notificationPreferences(token: string) {
    return request<{
      email: boolean;
      push: boolean;
      emailConfigured: boolean;
      pushRegistered: boolean;
    }>("/notifications/preferences", {}, token);
  },
  saveNotificationPreferences(token: string, body: { email: boolean; push: boolean }) {
    return request<{ ok: boolean }>("/notifications/preferences", { method: "PUT", body: JSON.stringify(body) }, token);
  },
  saveLanguage(token: string, language: string) {
    return request<{ language: string }>("/me/language", { method: "PUT", body: JSON.stringify({ language }) }, token);
  },
  registerDevice(token: string, body: { platform: string; pushToken?: string | null }) {
    return request<{ device: { id: string; pushRegistered: boolean } }>("/me/device", { method: "POST", body: JSON.stringify(body) }, token);
  },
  translateDocument(text: string, sourceLang: string, targetLang: string, documentId?: string) {
    return request<{ text: string; original: string; status: string }>(
      "/public/translate",
      {
        method: "POST",
        body: JSON.stringify({ text, sourceLang, targetLang, documentId }),
      },
      undefined,
      false,
      90000,
    );
  },
  readNotification(token: string, id: string) {
    return request<{ notification: { id: string } }>(`/notifications/${id}/read`, { method: "POST" }, token);
  },
  async downloadPdf(token: string, path: string, retried = false): Promise<ArrayBuffer> {
    const response = await fetch(`${API_URL}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      if (response.status === 401 && !retried && refreshAccessToken) {
        const nextToken = await refreshAccessToken();
        if (nextToken) return api.downloadPdf(nextToken, path, true);
      }
      const data = await response.json().catch(() => ({}));
      throw new Error(data?.error?.message ?? "The PDF could not be created.");
    }
    return response.arrayBuffer();
  },
  uploadSignature(token: string, strokes: { x: number; y: number }[][]) {
    return request<{ id: string }>("/files/signature", { method: "POST", body: JSON.stringify({ strokes }) }, token);
  },
  async uploadFile(
    token: string,
    file: { uri: string; name: string; type: string; visibility?: string; category?: string },
    retried = false,
  ): Promise<{ id: string }> {
    const data = new FormData();
    data.append("file", { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);
    if (file.visibility) data.append("visibility", file.visibility);
    if (file.category) data.append("category", file.category);
    const response = await fetch(`${API_URL}/files`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: data,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 && !retried && refreshAccessToken) {
        const nextToken = await refreshAccessToken();
        if (nextToken) return api.uploadFile(nextToken, file, true);
      }
      throw new Error(payload?.error?.message ?? "The file could not be uploaded.");
    }
    return payload as { id: string };
  },
};
