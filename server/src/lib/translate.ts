import { prisma } from "./prisma.js";
import { enabledLanguages, normalizeLanguage } from "./languages.js";
import { glossaryTranslation, polishTranslation, providerLanguage } from "./glossary.js";

const skipPattern =
  /^(https?:\/\/\S+|[^\s@]+@[^\s@]+\.[^\s@]+|\+?[\d\s().-]{7,}|\d{4}-\d{2}-\d{2}|[\d.,]+)$/i;

let rateWindowStart = Date.now();
let rateWindowCount = 0;

function allowTranslationRequest() {
  if (Date.now() - rateWindowStart > 60_000) {
    rateWindowStart = Date.now();
    rateWindowCount = 0;
  }
  rateWindowCount += 1;
  return rateWindowCount <= 240;
}

function providerName() {
  return process.env.TRANSLATION_PROVIDER || (process.env.TRANSLATION_API_KEY ? "google" : "mymemory");
}

function looksUntranslated(text: string, original: string) {
  const value = text.trim();
  return (
    !value ||
    /MYMEMORY WARNING/i.test(value) ||
    /QUERY LENGTH LIMIT/i.test(value) ||
    /YOU USED ALL AVAILABLE FREE TRANSLATIONS/i.test(value) ||
    value === original
  );
}

async function recordUsage(characters: number, failed = false) {
  await prisma.translationUsage.create({
    data: {
      provider: providerName(),
      characters,
      requests: 1,
      failures: failed ? 1 : 0,
      estimatedCost: Number(((characters / 1_000_000) * 20).toFixed(4)),
    },
  });
}

async function callGoogleOfficial(text: string, source: string, target: string) {
  const response = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(process.env.TRANSLATION_API_KEY || "")}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ q: text, source: providerLanguage(source), target: providerLanguage(target), format: "text" }),
  });
  const payload = (await response.json()) as { data?: { translations?: { translatedText?: string }[] }; error?: { message?: string } };
  if (!response.ok) throw new Error(payload.error?.message || "Google translation failed.");
  const translated = payload.data?.translations?.[0]?.translatedText || "";
  if (looksUntranslated(translated, text) && translated !== text) throw new Error("Google translation returned an empty result.");
  return translated || text;
}

async function callLibreTranslate(text: string, source: string, target: string) {
  const base = process.env.TRANSLATION_API_URL || "https://libretranslate.com";
  const response = await fetch(`${base.replace(/\/$/, "")}/translate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ q: text, source: providerLanguage(source), target: providerLanguage(target), format: "text", api_key: process.env.TRANSLATION_API_KEY || undefined }),
  });
  const payload = (await response.json()) as { translatedText?: string; error?: string };
  if (!response.ok) throw new Error(payload.error || "LibreTranslate failed.");
  return payload.translatedText || text;
}

async function callMyMemory(text: string, source: string, target: string) {
  const email = process.env.TRANSLATION_CONTACT_EMAIL ? `&de=${encodeURIComponent(process.env.TRANSLATION_CONTACT_EMAIL)}` : "";
  const response = await fetch(
    `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(`${providerLanguage(source)}|${providerLanguage(target)}`)}${email}`,
  );
  const payload = (await response.json()) as { responseData?: { translatedText?: string }; responseStatus?: number; responseDetails?: string };
  const translated = payload.responseData?.translatedText || "";
  if (!response.ok || (payload.responseStatus && payload.responseStatus !== 200) || looksUntranslated(translated, text)) {
    throw new Error(payload.responseDetails || "The translation service could not translate this text.");
  }
  return translated;
}

async function callGoogleFallback(text: string, source: string, target: string) {
  const response = await fetch(
    `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(providerLanguage(source))}&tl=${encodeURIComponent(providerLanguage(target))}&dt=t&q=${encodeURIComponent(text)}`,
    { headers: { Accept: "application/json" } },
  );
  if (!response.ok) throw new Error("The translation service could not translate this text.");
  const payload = (await response.json()) as unknown;
  const rows = Array.isArray(payload) && Array.isArray(payload[0]) ? payload[0] : [];
  const translated = rows
    .map((row) => (Array.isArray(row) && typeof row[0] === "string" ? row[0] : ""))
    .join("")
    .trim();
  if (!translated) throw new Error("The translation service could not translate this text.");
  return translated;
}

async function callProvider(text: string, source: string, target: string) {
  const provider = providerName();
  const attempts: Array<() => Promise<string>> = [];
  if (provider === "google" && process.env.TRANSLATION_API_KEY) attempts.push(() => callGoogleOfficial(text, source, target));
  if (provider === "libretranslate") attempts.push(() => callLibreTranslate(text, source, target));
  if (provider !== "google" || !process.env.TRANSLATION_API_KEY) attempts.push(() => callMyMemory(text, source, target));
  attempts.push(() => callGoogleFallback(text, source, target));
  let lastError: Error | null = null;
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error("The translation service could not translate this text.");
    }
  }
  throw lastError ?? new Error("The translation service could not translate this text.");
}

export function shouldSkipTranslation(text: string) {
  const value = text.trim();
  return !value || skipPattern.test(value) || /\.(jpg|jpeg|png|gif|webp|pdf|docx?)$/i.test(value);
}

function splitForTranslation(text: string) {
  if (text.length <= 450) return [text];
  const parts: string[] = [];
  let current = "";
  for (const paragraph of text.split(/\n{2,}/)) {
    const next = current ? `${current}\n\n${paragraph}` : paragraph;
    if (next.length > 450 && current) {
      parts.push(current);
      current = paragraph;
    } else {
      current = next;
    }
  }
  if (current) parts.push(current);
  return parts.flatMap((part) => {
    if (part.length <= 450) return [part];
    const chunks: string[] = [];
    for (let index = 0; index < part.length; index += 450) chunks.push(part.slice(index, index + 450));
    return chunks;
  });
}

async function translateChunk(text: string, source: string, target: string) {
  if (!allowTranslationRequest()) throw new Error("Translation rate limit reached. Try again shortly.");
  try {
    const translated = await callProvider(text, source, target);
    await recordUsage(text.length);
    return translated;
  } catch (firstError) {
    try {
      await new Promise((resolve) => setTimeout(resolve, 400));
      const translated = await callProvider(text, source, target);
      await recordUsage(text.length);
      return translated;
    } catch (error) {
      await recordUsage(text.length, true);
      throw error instanceof Error ? error : firstError;
    }
  }
}

export async function translateLongText(text: string, sourceLang: string, targetLang: string) {
  return translateText(text, sourceLang, targetLang);
}

export async function translateText(text: string, sourceLang: string, targetLang: string) {
  const source = normalizeLanguage(sourceLang);
  const target = normalizeLanguage(targetLang);
  if (!text.trim() || source === target || shouldSkipTranslation(text)) return text;
  const glossary = glossaryTranslation(text, target);
  if (glossary) return glossary;
  const chunks = splitForTranslation(text);
  const translated: string[] = [];
  for (const chunk of chunks) {
    translated.push(await translateChunk(chunk, source, target));
  }
  const joined = chunks.length === 1 ? translated[0] : translated.join(text.includes("\n\n") ? "\n\n" : "");
  return polishTranslation(joined, target);
}

export async function translateField(input: {
  entityType: string;
  entityId: string;
  field: string;
  text: string;
  sourceLang: string;
  targetLang: string;
}, wait = true) {
  const sourceLang = normalizeLanguage(input.sourceLang);
  const targetLang = normalizeLanguage(input.targetLang);
  if (!input.text.trim() || sourceLang === targetLang) {
    return { text: input.text, status: "ORIGINAL", original: input.text };
  }
  const glossary = glossaryTranslation(input.text, targetLang);
  if (glossary) return { text: glossary, status: "COMPLETE", original: input.text };
  const cached = await prisma.translationRecord.findUnique({
    where: {
      entityType_entityId_field_targetLang: {
        entityType: input.entityType,
        entityId: input.entityId,
        field: input.field,
        targetLang,
      },
    },
  });
  if (cached?.status === "COMPLETE" && cached.sourceText === input.text && cached.translatedText) {
    return { text: polishTranslation(cached.translatedText, targetLang), status: "COMPLETE", original: input.text };
  }
  if (!wait) {
    void translateField(input, true).catch(() => undefined);
    return { text: input.text, status: "PENDING", original: input.text };
  }
  try {
    const translatedText = await translateText(input.text, sourceLang, targetLang);
    await prisma.translationRecord.upsert({
      where: {
        entityType_entityId_field_targetLang: {
          entityType: input.entityType,
          entityId: input.entityId,
          field: input.field,
          targetLang,
        },
      },
      update: { sourceText: input.text, translatedText, status: "COMPLETE", errorMessage: null, sourceLang },
      create: {
        entityType: input.entityType,
        entityId: input.entityId,
        field: input.field,
        sourceLang,
        targetLang,
        sourceText: input.text,
        translatedText,
        status: "COMPLETE",
      },
    });
    return { text: translatedText, status: "COMPLETE", original: input.text };
  } catch (error) {
    await prisma.translationRecord.upsert({
      where: {
        entityType_entityId_field_targetLang: {
          entityType: input.entityType,
          entityId: input.entityId,
          field: input.field,
          targetLang,
        },
      },
      update: { status: "FAILED", errorMessage: error instanceof Error ? error.message : "Translation failed", sourceText: input.text },
      create: {
        entityType: input.entityType,
        entityId: input.entityId,
        field: input.field,
        sourceLang,
        targetLang,
        sourceText: input.text,
        status: "FAILED",
        errorMessage: error instanceof Error ? error.message : "Translation failed",
      },
    });
    return { text: input.text, status: "FAILED", original: input.text };
  }
}

export async function translateObjectStrings(value: unknown, sourceLang: string, targetLang: string, path = "root"): Promise<unknown> {
  if (typeof value === "string") {
    if (shouldSkipTranslation(value)) return value;
    return translateText(value, sourceLang, targetLang);
  }
  if (Array.isArray(value)) {
    return Promise.all(value.map((item, index) => translateObjectStrings(item, sourceLang, targetLang, `${path}.${index}`)));
  }
  if (value && typeof value === "object") {
    const entries = await Promise.all(
      Object.entries(value as Record<string, unknown>).map(async ([key, item]) => {
        if (["email", "phone", "id", "fileId", "kind", "reportType"].includes(key) || /email|phone|url|id$/i.test(key)) {
          return [key, item] as const;
        }
        return [key, await translateObjectStrings(item, sourceLang, targetLang, `${path}.${key}`)] as const;
      }),
    );
    return Object.fromEntries(entries);
  }
  return value;
}

export async function queueEntityTranslations(entityType: string, entityId: string, fields: Record<string, string>, sourceLang: string) {
  const languages = await enabledLanguages();
  for (const language of languages) {
    if (language.code === sourceLang) continue;
    for (const [field, text] of Object.entries(fields)) {
      await translateField({ entityType, entityId, field, text, sourceLang, targetLang: language.code });
    }
  }
}

export async function translationStats() {
  const [records, usage, languages] = await Promise.all([
    prisma.translationRecord.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.translationUsage.aggregate({ _sum: { characters: true, requests: true, failures: true, estimatedCost: true } }),
    enabledLanguages(),
  ]);
  return {
    languages,
    records: Object.fromEntries(records.map((item) => [item.status, item._count._all])),
    usage: {
      characters: usage._sum.characters ?? 0,
      requests: usage._sum.requests ?? 0,
      failures: usage._sum.failures ?? 0,
      estimatedCost: usage._sum.estimatedCost ?? 0,
      provider: providerName(),
      keyConfigured: Boolean(process.env.TRANSLATION_API_KEY),
    },
  };
}
