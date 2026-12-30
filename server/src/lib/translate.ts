import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { prisma } from "./prisma.js";
import { enabledLanguages, normalizeLanguage } from "./languages.js";
import { glossaryEntries, glossaryTranslation, polishTranslation, providerLanguage } from "./glossary.js";

const skipPattern =
  /^(https?:\/\/\S+|www\.\S+|[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|org|net|app)(\/\S*)?|[^\s@]+@[^\s@]+\.[^\s@]+|\+?[\d\s().-]{7,}|\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?|[\d.,\s%$-]+|Q[1-4]|GBTF|[0-9a-f]{8}-[0-9a-f-]{27})$/i;

const TIMEOUT_MS = 8000;
const BATCH_CHARS = 3500;
const BATCH_ITEMS = 60;
const FAILURE_COOLDOWN_MS = 60_000;

type Settings = { autoTranslate: boolean; reviewBeforePublish: boolean; fallback: string };
type Cached = { sourceText: string; translatedText: string | null; status: string; reviewed: boolean; updatedAt: number };
export type FieldInput = { entityType: string; entityId: string; field: string; text: string; sourceLang: string; targetLang: string };
export type FieldResult = { text: string; status: string; original: string };

// ---------- settings ----------

let settingsCache: { at: number; value: Settings } | null = null;

export async function translationSettings(): Promise<Settings> {
  if (settingsCache && Date.now() - settingsCache.at < 15_000) return settingsCache.value;
  const saved = await prisma.systemSetting.findUnique({ where: { key: "app.translation" } });
  const raw = (saved?.value ?? {}) as Partial<Settings>;
  const value = {
    autoTranslate: raw.autoTranslate !== false,
    reviewBeforePublish: raw.reviewBeforePublish === true,
    fallback: normalizeLanguage(raw.fallback || "en"),
  };
  settingsCache = { at: Date.now(), value };
  return value;
}

export function forgetTranslationSettings() {
  settingsCache = null;
}

// ---------- providers ----------

function providerName() {
  return process.env.TRANSLATION_PROVIDER || (process.env.TRANSLATION_API_KEY ? "google" : "google-free");
}

function providerSource(source: string) {
  return source === "auto" ? "auto" : providerLanguage(source);
}

function looksBroken(text: string) {
  const value = text.trim();
  return !value || /MYMEMORY WARNING|QUERY LENGTH LIMIT|YOU USED ALL AVAILABLE FREE TRANSLATIONS|INVALID LANGUAGE PAIR/i.test(value);
}

let usage = { characters: 0, requests: 0, failures: 0 };
let usageTimer: NodeJS.Timeout | null = null;

function recordUsage(characters: number, failed = false) {
  usage.characters += characters;
  usage.requests += 1;
  if (failed) usage.failures += 1;
  usageTimer ??= setTimeout(() => {
    const batch = usage;
    usage = { characters: 0, requests: 0, failures: 0 };
    usageTimer = null;
    const paid = Boolean(process.env.TRANSLATION_API_KEY);
    prisma.translationUsage
      .create({ data: { provider: providerName(), ...batch, estimatedCost: paid ? Number(((batch.characters / 1_000_000) * 20).toFixed(4)) : 0 } })
      .catch(() => undefined);
  }, 10_000);
  usageTimer.unref?.();
}

function form(entries: [string, string][]) {
  return {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
    body: new URLSearchParams(entries).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  };
}

type Batch = { texts: string[]; detected?: string };

async function googleOfficial(texts: string[], source: string, target: string): Promise<Batch> {
  const response = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(process.env.TRANSLATION_API_KEY || "")}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ q: texts, ...(source === "auto" ? {} : { source: providerSource(source) }), target: providerLanguage(target), format: "text" }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const payload = (await response.json()) as { data?: { translations?: { translatedText?: string; detectedSourceLanguage?: string }[] }; error?: { message?: string } };
  const rows = payload.data?.translations ?? [];
  if (!response.ok || rows.length !== texts.length) throw new Error(payload.error?.message || "Google translation failed.");
  return { texts: rows.map((row, index) => row.translatedText || texts[index]), detected: rows[0]?.detectedSourceLanguage };
}

async function libreTranslate(texts: string[], source: string, target: string): Promise<Batch> {
  const base = (process.env.TRANSLATION_API_URL || "https://libretranslate.com").replace(/\/$/, "");
  const response = await fetch(`${base}/translate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ q: texts, source, target, format: "text", api_key: process.env.TRANSLATION_API_KEY || undefined }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const payload = (await response.json()) as { translatedText?: string | string[]; error?: string };
  const rows = Array.isArray(payload.translatedText) ? payload.translatedText : [payload.translatedText ?? ""];
  if (!response.ok || rows.length !== texts.length) throw new Error(payload.error || "LibreTranslate failed.");
  return { texts: rows.map((row, index) => row || texts[index]) };
}

async function googleSingle(text: string, source: string, target: string) {
  const query = `client=gtx&sl=${encodeURIComponent(providerSource(source))}&tl=${encodeURIComponent(providerLanguage(target))}&dt=t`;
  const response = await fetch(`https://translate.googleapis.com/translate_a/single?${query}`, form([["q", text]]));
  if (!response.ok) throw new Error(`The translation service answered ${response.status}.`);
  const payload = (await response.json()) as unknown;
  const rows = Array.isArray(payload) && Array.isArray(payload[0]) ? payload[0] : [];
  const translated = rows.map((row) => (Array.isArray(row) && typeof row[0] === "string" ? row[0] : "")).join("");
  if (looksBroken(translated)) throw new Error("The translation service returned an empty result.");
  return { text: translated.trim(), detected: Array.isArray(payload) && typeof payload[2] === "string" ? payload[2] : undefined };
}

// Each item travels on its own line; if the line count changes, the items are translated one by one.
async function googleFree(texts: string[], source: string, target: string): Promise<Batch> {
  if (texts.length > 1 && texts.every((text) => !text.includes("\n"))) {
    const joined = await googleSingle(texts.join("\n"), source, target);
    const lines = joined.text.split("\n").map((line) => line.trim());
    if (lines.length === texts.length && lines.every(Boolean)) return { texts: lines, detected: joined.detected };
  }
  const results = await mapLimited(texts, 4, (text) => googleSingle(text, source, target));
  return { texts: results.map((item) => item.text), detected: results[0]?.detected };
}

async function googleClient(texts: string[], source: string, target: string): Promise<Batch> {
  const query = `client=dict-chrome-ex&sl=${encodeURIComponent(providerSource(source))}&tl=${encodeURIComponent(providerLanguage(target))}`;
  const response = await fetch(`https://clients5.google.com/translate_a/t?${query}`, form(texts.map((text) => ["q", text])));
  if (!response.ok) throw new Error(`The translation service answered ${response.status}.`);
  const payload = (await response.json()) as unknown;
  const rows = Array.isArray(payload) ? payload : [];
  const out = rows.map((row) => (typeof row === "string" ? row : Array.isArray(row) && typeof row[0] === "string" ? row[0] : ""));
  if (out.length !== texts.length || out.some(looksBroken)) throw new Error("The translation service returned an unexpected result.");
  const first = rows[0];
  return { texts: out.map((row) => row.trim()), detected: Array.isArray(first) && typeof first[1] === "string" ? first[1] : undefined };
}

async function myMemory(texts: string[], source: string, target: string): Promise<Batch> {
  const email = process.env.TRANSLATION_CONTACT_EMAIL ? `&de=${encodeURIComponent(process.env.TRANSLATION_CONTACT_EMAIL)}` : "";
  const pair = encodeURIComponent(`${source === "auto" ? "Autodetect" : providerSource(source)}|${providerLanguage(target)}`);
  const out = await mapLimited(texts, 3, async (text) => {
    const pieces = splitText(text, 450);
    let result = "";
    for (const piece of pieces) {
      const response = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(piece.text)}&langpair=${pair}${email}`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const payload = (await response.json()) as { responseData?: { translatedText?: string }; responseStatus?: number | string; responseDetails?: string };
      const translated = payload.responseData?.translatedText || "";
      if (!response.ok || Number(payload.responseStatus ?? 200) !== 200 || looksBroken(translated)) {
        throw new Error(payload.responseDetails || "The translation service could not translate this text.");
      }
      result += translated.trim() + piece.after;
    }
    return result.trim();
  });
  return { texts: out };
}

type Provider = { name: string; run: (texts: string[], source: string, target: string) => Promise<Batch> };
const resting = new Map<string, number>();

function providers(): Provider[] {
  const list: Provider[] = [];
  const name = providerName();
  if (name === "google" && process.env.TRANSLATION_API_KEY) list.push({ name: "google", run: googleOfficial });
  if (name === "libretranslate") list.push({ name: "libretranslate", run: libreTranslate });
  const memory = { name: "mymemory", run: myMemory };
  if (name === "mymemory") list.push(memory);
  list.push({ name: "google-client", run: googleClient }, { name: "google-free", run: googleFree });
  if (name !== "mymemory") list.push(memory);
  const now = Date.now();
  const awake = list.filter((item) => (resting.get(item.name) ?? 0) <= now);
  return awake.length ? [...awake, ...list.filter((item) => !awake.includes(item))] : list;
}

async function callProvider(texts: string[], source: string, target: string): Promise<Batch> {
  const characters = texts.reduce((sum, text) => sum + text.length, 0);
  let lastError = new Error("The translation service could not translate this text.");
  for (const provider of providers()) {
    try {
      const result = await provider.run(texts, source, target);
      resting.delete(provider.name);
      recordUsage(characters);
      return result;
    } catch (error) {
      lastError = error instanceof Error ? error : lastError;
      resting.set(provider.name, Date.now() + FAILURE_COOLDOWN_MS);
    }
  }
  recordUsage(characters, true);
  throw lastError;
}

async function mapLimited<T, R>(items: T[], limit: number, work: (item: T, index: number) => Promise<R>) {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await work(items[index], index);
      }
    }),
  );
  return results;
}

// ---------- text helpers ----------

export function shouldSkipTranslation(text: string) {
  const value = text.trim();
  return !value || !/\p{L}/u.test(value) || skipPattern.test(value) || (!/\s/.test(value) && /\.(jpg|jpeg|png|gif|webp|pdf|docx?)$/i.test(value));
}

// Splits on paragraph, sentence, or word boundaries and remembers the separator so layout survives.
export function splitText(text: string, max: number) {
  const pieces: { text: string; after: string }[] = [];
  let rest = text;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    let cut = -1;
    let width = 0;
    const find = (pattern: RegExp, floor: number) => {
      for (const match of window.matchAll(pattern)) {
        if (match.index! >= floor) {
          cut = match.index!;
          width = match[0].length;
        }
      }
    };
    find(/\n+/g, max * 0.4);
    if (cut < 0) find(/(?<=[.!?؟。])\s+/g, max * 0.4);
    if (cut < 0) find(/\s+/g, max * 0.3);
    if (cut < 0) {
      cut = max;
      width = 0;
    }
    pieces.push({ text: rest.slice(0, cut), after: rest.slice(cut, cut + width) || " " });
    rest = rest.slice(cut + width);
  }
  if (rest) pieces.push({ text: rest, after: "" });
  return pieces;
}

function sourceCode(code: string) {
  return code === "auto" ? "auto" : normalizeLanguage(code);
}

// ---------- batching ----------

type Pending = { text: string; resolve: (value: string) => void; reject: (error: unknown) => void };
const queues = new Map<string, Pending[]>();
let active = 0;
const waiting: (() => void)[] = [];

async function slot<T>(work: () => Promise<T>) {
  if (active >= 4) await new Promise<void>((resolve) => waiting.push(resolve));
  active += 1;
  try {
    return await work();
  } finally {
    active -= 1;
    waiting.shift()?.();
  }
}

async function flush(key: string) {
  const items = queues.get(key) ?? [];
  queues.delete(key);
  const [source, target] = key.split("|");
  const batches: Pending[][] = [];
  let current: Pending[] = [];
  let size = 0;
  for (const item of items) {
    if (current.length && (size + item.text.length > BATCH_CHARS || current.length >= BATCH_ITEMS)) {
      batches.push(current);
      current = [];
      size = 0;
    }
    current.push(item);
    size += item.text.length + 1;
  }
  if (current.length) batches.push(current);
  await Promise.all(
    batches.map((batch) =>
      slot(() => callProvider(batch.map((item) => item.text), source, target)).then(
        (result) => batch.forEach((item, index) => item.resolve(result.texts[index])),
        (error) => batch.forEach((item) => item.reject(error)),
      ),
    ),
  );
}

// Requests made in the same moment share one provider call.
function enqueue(text: string, source: string, target: string) {
  const key = `${source}|${target}`;
  return new Promise<string>((resolve, reject) => {
    let queue = queues.get(key);
    if (!queue) {
      queue = [];
      queues.set(key, queue);
      setTimeout(() => void flush(key), 15);
    }
    queue.push({ text, resolve, reject });
  });
}

export async function translateLongText(text: string, sourceLang: string, targetLang: string) {
  return translateText(text, sourceLang, targetLang);
}

export async function translateText(text: string, sourceLang: string, targetLang: string) {
  const source = sourceCode(sourceLang);
  const target = normalizeLanguage(targetLang);
  if (!text.trim() || source === target || shouldSkipTranslation(text)) return text;
  const glossary = glossaryTranslation(text, target);
  if (glossary) return glossary;
  const pieces = splitText(text.trim(), BATCH_CHARS).filter((piece) => piece.text.trim());
  const translated = await Promise.all(pieces.map((piece) => (shouldSkipTranslation(piece.text) ? piece.text : enqueue(piece.text.trim(), source, target))));
  return polishTranslation(translated.map((value, index) => value + pieces[index].after).join(""), target);
}

export async function detectLanguage(text: string, fallback: string) {
  const sample = text.trim().slice(0, 400);
  if (sample.length < 12 || shouldSkipTranslation(sample)) return fallback;
  try {
    const result = await slot(() => callProvider([sample], "auto", "en"));
    return result.detected ? normalizeLanguage(result.detected) : fallback;
  } catch {
    return fallback;
  }
}

export function detectLanguageSoon(text: string, fallback: string, ms = 2500) {
  return Promise.race([detectLanguage(text, fallback), new Promise<string>((resolve) => setTimeout(() => resolve(fallback), ms).unref())]);
}

// ---------- cache ----------

const caches = new Map<string, Map<string, Cached>>();
const loading = new Map<string, Promise<Map<string, Cached>>>();

const cacheKey = (entityType: string, entityId: string, field: string) => `${entityType}\u0000${entityId}\u0000${field}`;

function cacheFor(target: string) {
  const ready = caches.get(target);
  if (ready) return Promise.resolve(ready);
  let pending = loading.get(target);
  if (!pending) {
    pending = prisma.translationRecord
      .findMany({
        where: { targetLang: target },
        select: { entityType: true, entityId: true, field: true, sourceText: true, translatedText: true, status: true, reviewed: true, updatedAt: true },
      })
      .then((rows) => {
        const map = new Map<string, Cached>();
        for (const row of rows) map.set(cacheKey(row.entityType, row.entityId, row.field), { ...row, updatedAt: +row.updatedAt });
        caches.set(target, map);
        return map;
      })
      .finally(() => loading.delete(target));
    loading.set(target, pending);
  }
  return pending;
}

export function rememberTranslation(row: { entityType: string; entityId: string; field: string; targetLang: string; sourceText: string; translatedText: string | null; status: string; reviewed: boolean }) {
  caches.get(row.targetLang)?.set(cacheKey(row.entityType, row.entityId, row.field), {
    sourceText: row.sourceText,
    translatedText: row.translatedText,
    status: row.status,
    reviewed: row.reviewed,
    updatedAt: Date.now(),
  });
}

async function store(input: FieldInput, data: { translatedText: string | null; status: string; errorMessage: string | null }) {
  const key = { entityType: input.entityType, entityId: input.entityId, field: input.field, targetLang: input.targetLang };
  const values = { ...data, sourceText: input.text, sourceLang: input.sourceLang, reviewed: false };
  rememberTranslation({ ...key, ...values });
  await prisma.translationRecord.upsert({
    where: { entityType_entityId_field_targetLang: key },
    update: values,
    create: { ...key, ...values },
  });
}

const inFlight = new Map<string, Promise<FieldResult>>();

function produce(input: FieldInput): Promise<FieldResult> {
  const key = `${cacheKey(input.entityType, input.entityId, input.field)}\u0000${input.targetLang}\u0000${input.text}`;
  const running = inFlight.get(key);
  if (running) return running;
  const job = (async (): Promise<FieldResult> => {
    try {
      const translatedText = await translateText(input.text, input.sourceLang, input.targetLang);
      await store(input, { translatedText, status: "COMPLETE", errorMessage: null });
      return { text: translatedText, status: "COMPLETE", original: input.text };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Translation failed";
      await store(input, { translatedText: null, status: "FAILED", errorMessage }).catch(() => undefined);
      return { text: input.text, status: "FAILED", original: input.text };
    }
  })().finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}

// ---------- request budget ----------

type Budget = { deadline: number; pending: number };
const budgets = new AsyncLocalStorage<Budget>();

// Waits briefly for missing translations. Anything slower finishes in the background and is reported as pending.
export async function withTranslationBudget<T>(work: () => Promise<T>, ms = 2500) {
  const budget: Budget = { deadline: Date.now() + ms, pending: 0 };
  const value = await budgets.run(budget, work);
  return { value, pending: budget.pending };
}

// Published content follows the admin review setting. Interface text, private records, and notifications do not.
export const unreviewedTypes = new Set(["UiString", "Report", "Notification", "TravelFundRequest", "PaymentInitiation", "ConversationPost", "FreeText"]);

export async function translateField(raw: FieldInput, wait = true): Promise<FieldResult> {
  const input = { ...raw, sourceLang: sourceCode(raw.sourceLang), targetLang: normalizeLanguage(raw.targetLang) };
  const original = { text: input.text, status: "ORIGINAL", original: input.text };
  if (!input.text || input.sourceLang === input.targetLang || shouldSkipTranslation(input.text)) return original;

  const [settings, cache] = await Promise.all([translationSettings(), cacheFor(input.targetLang)]);
  const cached = cache.get(cacheKey(input.entityType, input.entityId, input.field));
  const fresh = cached && cached.sourceText === input.text ? cached : null;
  const needsReview = settings.reviewBeforePublish && !unreviewedTypes.has(input.entityType);
  const release = (result: FieldResult) => (needsReview && result.status === "COMPLETE" ? { ...original, status: "REVIEW" } : result);

  if (fresh?.status === "COMPLETE" && fresh.translatedText) {
    if (fresh.reviewed) return { text: fresh.translatedText, status: "COMPLETE", original: input.text };
    const text = glossaryTranslation(input.text, input.targetLang) ?? polishTranslation(fresh.translatedText, input.targetLang);
    return release({ text, status: "COMPLETE", original: input.text });
  }
  const glossary = glossaryTranslation(input.text, input.targetLang);
  if (glossary) return { text: glossary, status: "COMPLETE", original: input.text };
  if (!settings.autoTranslate) return { ...original, status: "OFF" };
  if (fresh?.status === "FAILED" && Date.now() - fresh.updatedAt < FAILURE_COOLDOWN_MS) return { ...original, status: "FAILED" };

  const job = produce(input);
  if (wait) return release(await job);
  const budget = budgets.getStore();
  const remaining = budget ? budget.deadline - Date.now() : 0;
  if (remaining > 0) {
    let timer: NodeJS.Timeout | undefined;
    const result = await Promise.race([job, new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), remaining)))]);
    clearTimeout(timer);
    if (result) return release(result);
  }
  if (budget && !needsReview) budget.pending += 1;
  return { ...original, status: "PENDING" };
}

export async function localize(entityType: string, entityId: string, field: string, text: string | null | undefined, sourceLang: string, targetLang: string) {
  if (!text) return { text: text ?? "", original: text ?? "", status: "ORIGINAL" };
  return translateField({ entityType, entityId, field, text, sourceLang, targetLang }, false);
}

export function textId(text: string) {
  return createHash("sha256").update(text).digest("hex").slice(0, 32);
}

// Shared cache for text that is identified by its content, such as interface labels.
export function translateShared(entityType: string, text: string, sourceLang: string, targetLang: string, wait = false) {
  return translateField({ entityType, entityId: textId(`${sourceCode(sourceLang)}|${text}`), field: "text", text, sourceLang, targetLang }, wait);
}

export async function cachedShared(entityType: string, targetLang: string, reviewedOnly = false) {
  const cache = await cacheFor(normalizeLanguage(targetLang));
  const strings: Record<string, string> = entityType === "UiString" && !reviewedOnly ? { ...glossaryEntries(normalizeLanguage(targetLang)) } : {};
  let count = 0;
  for (const [key, row] of cache) {
    if (!key.startsWith(entityType + "\u0000") || row.status !== "COMPLETE" || !row.translatedText) continue;
    if (reviewedOnly && !row.reviewed) continue;
    strings[row.sourceText] = row.reviewed
      ? row.translatedText
      : glossaryTranslation(row.sourceText, targetLang) ?? polishTranslation(row.translatedText, targetLang);
    if (++count >= 4000) break;
  }
  return strings;
}

export async function retryTranslation(id: string) {
  const record = await prisma.translationRecord.findUnique({ where: { id } });
  if (!record) return null;
  await cacheFor(record.targetLang);
  return produce({ ...record, text: record.sourceText });
}

const privateKeys = /email|phone|whatsapp|url|name|address|street|city|country|postal|zip|location|reference|signature|password|quarter|year|language|reportType|^kind$|status|^ids?$|_ids?$/i;

export async function translateObjectStrings(value: unknown, sourceLang: string, targetLang: string, path = "root"): Promise<unknown> {
  if (typeof value === "string") {
    if (shouldSkipTranslation(value)) return value;
    return translateText(value, sourceLang, targetLang);
  }
  if (Array.isArray(value)) {
    return Promise.all(value.map((item, index) => translateObjectStrings(item, sourceLang, targetLang, `${path}.${index}`)));
  }
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === "object") {
    const entries = await Promise.all(
      Object.entries(value as Record<string, unknown>).map(async ([key, item]) => {
        if (privateKeys.test(key) || /Ids?$/.test(key)) return [key, item] as const;
        return [key, await translateObjectStrings(item, sourceLang, targetLang, `${path}.${key}`)] as const;
      }),
    );
    return Object.fromEntries(entries);
  }
  return value;
}

export async function queueEntityTranslations(entityType: string, entityId: string, fields: Record<string, string>, sourceLang: string) {
  const languages = await enabledLanguages();
  await Promise.all(
    languages
      .filter((language) => language.code !== sourceLang)
      .flatMap((language) =>
        Object.entries(fields)
          .filter(([, text]) => text)
          .map(([field, text]) => translateField({ entityType, entityId, field, text, sourceLang, targetLang: language.code })),
      ),
  );
}

export async function translationStats() {
  const [records, totals, languages] = await Promise.all([
    prisma.translationRecord.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.translationUsage.aggregate({ _sum: { characters: true, requests: true, failures: true, estimatedCost: true } }),
    enabledLanguages(),
  ]);
  return {
    languages,
    records: Object.fromEntries(records.map((item) => [item.status, item._count._all])),
    usage: {
      characters: totals._sum.characters ?? 0,
      requests: totals._sum.requests ?? 0,
      failures: totals._sum.failures ?? 0,
      estimatedCost: totals._sum.estimatedCost ?? 0,
      provider: providerName(),
      keyConfigured: Boolean(process.env.TRANSLATION_API_KEY),
    },
  };
}
