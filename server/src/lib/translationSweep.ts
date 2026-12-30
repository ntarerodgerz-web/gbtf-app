import { config } from "../config.js";
import { localizeFormFields } from "./cms.js";
import { enabledLanguages } from "./languages.js";
import { inWorld, prisma } from "./prisma.js";
import { translateReportToEnglish } from "./reportView.js";
import { cachedShared, textId, translateField, translateShared, translationSettings, withTranslationBudget } from "./translate.js";
import { uiCatalog } from "./uiCatalog.js";

const state = { running: false, finishedAt: null as Date | null, error: "" };
let timer: NodeJS.Timeout | null = null;
let again = false;

export function sweepState() {
  return { ...state, running: state.running || Boolean(timer) };
}

// Prepares translations ahead of time so readers get them immediately.
async function sweep() {
  if (!(await translationSettings()).autoTranslate) return;
  const { buildEvents, buildHome } = await import("../routes/public.js");
  const [languages, forms, contracts, faith] = await Promise.all([
    enabledLanguages(),
    prisma.formDefinition.findMany({ where: { status: "PUBLISHED", visible: true, archivedAt: null } }),
    prisma.contractTemplate.findMany({ include: { versions: { orderBy: { createdAt: "desc" }, take: 1 } } }),
    prisma.statementOfFaithVersion.findFirst({ orderBy: { createdAt: "desc" } }),
  ]);
  const documents = [faith?.body, ...contracts.map((item) => item.versions[0]?.body)].map((text) => text?.trim() ?? "").filter(Boolean);
  for (const { code } of languages) {
    if (code !== "en") {
      const ready = await cachedShared("UiString", code);
      const missing = uiCatalog.filter(([text, builtIn]) => !ready[text] && !builtIn.split(",").includes(code));
      await Promise.all(missing.map(([text]) => translateShared("UiString", text, "en", code, true)));
    }
    await withTranslationBudget(async () => {
      await buildHome({ sub: "", email: "", roles: [], permissions: [] }, code);
      await buildEvents(code);
      await Promise.all(forms.map((form) => localizeFormFields(form, code)));
    }, 60_000);
    if (code === "en") continue;
    for (const text of documents) {
      await translateField({ entityType: "OfficialDocument", entityId: textId(`en|${text}`), field: "body", text, sourceLang: "en", targetLang: code });
    }
  }
  await prisma.report.updateMany({ where: { originalLanguage: "en", translationStatus: "PENDING" }, data: { translationStatus: "ORIGINAL" } });
  const reports = await prisma.report.findMany({
    where: { deletedAt: null, originalLanguage: { not: "en" }, translationStatus: { in: ["PENDING", "FAILED"] } },
    orderBy: { submittedAt: "desc" },
    take: 25,
    select: { id: true },
  });
  for (const report of reports) await translateReportToEnglish(report.id);
}

async function run() {
  timer = null;
  if (state.running) {
    again = true;
    return;
  }
  state.running = true;
  state.error = "";
  try {
    await inWorld(false, sweep);
    state.finishedAt = new Date();
  } catch (error) {
    state.error = error instanceof Error ? error.message : "Translations could not be prepared.";
    console.error("Could not prepare translations", state.error);
  } finally {
    state.running = false;
    if (again) {
      again = false;
      scheduleTranslationSweep();
    }
  }
}

export function scheduleTranslationSweep(delay = 3000) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void run(), delay);
  timer.unref();
}

export function startTranslationSweep() {
  if (config.nodeEnv !== "production" && process.env.TRANSLATION_SWEEP !== "true") return;
  scheduleTranslationSweep(15_000);
  setInterval(() => scheduleTranslationSweep(0), 30 * 60_000).unref();
}
