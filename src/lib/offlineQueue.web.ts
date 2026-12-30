export type QueuedRequest = {
  id: string;
  path: string;
  method: string;
  body: string | null;
  createdAt: string;
};

const WEB_KEY = "gbtf.offline.queue";

export async function enqueueRequest(input: { path: string; method: string; body?: string | null }) {
  const item: QueuedRequest = {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    path: input.path,
    method: input.method,
    body: input.body ?? null,
    createdAt: new Date().toISOString(),
  };
  const current = await listQueuedRequests();
  globalThis.localStorage?.setItem(WEB_KEY, JSON.stringify([...current, item]));
  return item;
}

export async function listQueuedRequests(): Promise<QueuedRequest[]> {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(WEB_KEY) || "[]") as QueuedRequest[];
  } catch {
    return [];
  }
}

export async function removeQueuedRequest(id: string) {
  const next = (await listQueuedRequests()).filter((item) => item.id !== id);
  globalThis.localStorage?.setItem(WEB_KEY, JSON.stringify(next));
}

export function canQueuePath(path: string, method: string) {
  if (!["POST", "PUT", "PATCH"].includes(method.toUpperCase())) return false;
  if (path.startsWith("/auth/")) return false;
  if (path.startsWith("/files")) return false;
  if (path.startsWith("/me/device")) return false;
  return true;
}
