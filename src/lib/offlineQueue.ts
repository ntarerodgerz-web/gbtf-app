import { Platform } from "react-native";

export type QueuedRequest = {
  id: string;
  path: string;
  method: string;
  body: string | null;
  createdAt: string;
};

const WEB_KEY = "gbtf.offline.queue";

async function nativeDb() {
  const SQLite = await import("expo-sqlite");
  const db = await SQLite.openDatabaseAsync("gbtf-offline.db");
  await db.execAsync(
    "CREATE TABLE IF NOT EXISTS queued_requests (id TEXT PRIMARY KEY NOT NULL, path TEXT NOT NULL, method TEXT NOT NULL, body TEXT, createdAt TEXT NOT NULL);",
  );
  return db;
}

export async function enqueueRequest(input: { path: string; method: string; body?: string | null }) {
  const item: QueuedRequest = {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    path: input.path,
    method: input.method,
    body: input.body ?? null,
    createdAt: new Date().toISOString(),
  };
  if (Platform.OS === "web") {
    const current = await listQueuedRequests();
    globalThis.localStorage?.setItem(WEB_KEY, JSON.stringify([...current, item]));
    return item;
  }
  const db = await nativeDb();
  await db.runAsync("INSERT INTO queued_requests (id, path, method, body, createdAt) VALUES (?, ?, ?, ?, ?)", [
    item.id,
    item.path,
    item.method,
    item.body,
    item.createdAt,
  ]);
  return item;
}

export async function listQueuedRequests(): Promise<QueuedRequest[]> {
  if (Platform.OS === "web") {
    try {
      return JSON.parse(globalThis.localStorage?.getItem(WEB_KEY) || "[]") as QueuedRequest[];
    } catch {
      return [];
    }
  }
  const db = await nativeDb();
  return db.getAllAsync<QueuedRequest>("SELECT id, path, method, body, createdAt FROM queued_requests ORDER BY createdAt ASC");
}

export async function removeQueuedRequest(id: string) {
  if (Platform.OS === "web") {
    const next = (await listQueuedRequests()).filter((item) => item.id !== id);
    globalThis.localStorage?.setItem(WEB_KEY, JSON.stringify(next));
    return;
  }
  const db = await nativeDb();
  await db.runAsync("DELETE FROM queued_requests WHERE id = ?", [id]);
}

export function canQueuePath(path: string, method: string) {
  if (!["POST", "PUT", "PATCH"].includes(method.toUpperCase())) return false;
  if (path.startsWith("/auth/")) return false;
  if (path.startsWith("/files")) return false;
  if (path.startsWith("/me/device")) return false;
  return true;
}
