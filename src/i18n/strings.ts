import { phrases } from "./phrases";
import { phrasesMore } from "./phrasesMore";

export const uiStrings: Record<string, Record<string, string>> = {
  en: {
    home: "Home",
    reports: "Reports",
    resources: "Resources",
    profile: "Profile",
    create: "Create",
    about: "About",
    updates: "Updates",
    events: "Events",
    more: "More",
    signIn: "Sign in",
    language: "Language",
    viewOriginal: "View Original Language",
    translateMine: "Translate to My Language",
    memberServices: "Member services",
    signInRequired: "Sign in to use this GBTF service.",
    publicHome: "Public GBTF updates",
    conversations: "Conversations",
    send: "Send",
    website: "Official GBTF website",
  },
  fr: {
    home: "Accueil",
    reports: "Rapports",
    resources: "Ressources",
    profile: "Profil",
    create: "Créer",
    about: "À propos",
    updates: "Actualités",
    events: "Événements",
    more: "Plus",
    signIn: "Connexion",
    language: "Langue",
    viewOriginal: "Voir la langue originale",
    translateMine: "Traduire dans ma langue",
    memberServices: "Services membres",
    signInRequired: "Connectez-vous pour utiliser ce service GBTF.",
    publicHome: "Actualités publiques GBTF",
    conversations: "Conversations",
    send: "Envoyer",
    website: "Site officiel GBTF",
  },
  sw: {
    home: "Nyumbani",
    reports: "Ripoti",
    resources: "Rasilimali",
    profile: "Wasifu",
    create: "Unda",
    about: "Kuhusu",
    updates: "Taarifa",
    events: "Matukio",
    more: "Zaidi",
    signIn: "Ingia",
    language: "Lugha",
    viewOriginal: "Ona lugha asili",
    translateMine: "Tafsiri kwa lugha yangu",
    memberServices: "Huduma za wanachama",
    signInRequired: "Ingia ili kutumia huduma hii ya GBTF.",
    publicHome: "Taarifa za umma za GBTF",
    conversations: "Majadiliano",
    send: "Tuma",
    website: "Tovuti rasmi ya GBTF",
  },
  pt: {
    home: "Início",
    reports: "Relatórios",
    resources: "Recursos",
    profile: "Perfil",
    create: "Criar",
    about: "Sobre",
    updates: "Atualizações",
    events: "Eventos",
    more: "Mais",
    signIn: "Entrar",
    language: "Idioma",
    viewOriginal: "Ver idioma original",
    translateMine: "Traduzir para o meu idioma",
    memberServices: "Serviços de membros",
    signInRequired: "Entre para usar este serviço GBTF.",
    publicHome: "Atualizações públicas da GBTF",
    conversations: "Conversas",
    send: "Enviar",
    website: "Site oficial da GBTF",
  },
  ar: {
    home: "الرئيسية",
    reports: "التقارير",
    resources: "الموارد",
    profile: "الملف الشخصي",
    create: "إنشاء",
    about: "حول",
    updates: "المستجدات",
    events: "الفعاليات",
    more: "المزيد",
    signIn: "تسجيل الدخول",
    language: "اللغة",
    viewOriginal: "عرض اللغة الأصلية",
    translateMine: "الترجمة إلى لغتي",
    memberServices: "خدمات الأعضاء",
    signInRequired: "سجّل الدخول لاستخدام هذه الخدمة.",
    publicHome: "مستجدات GBTF العامة",
    conversations: "النقاشات",
    send: "إرسال",
    website: "الموقع الرسمي لـ GBTF",
  },
};

// Readable names for status and type codes.
const codeLabels: Record<string, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under review",
  IN_REVIEW: "Under review",
  PENDING: "Pending",
  PENDING_REVIEW: "Pending review",
  PENDING_APPROVAL: "Pending approval",
  PENDING_RECEIPT: "Waiting for receipt",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  RETURNED: "Returned for changes",
  PUBLISHED: "Published",
  SCHEDULED: "Scheduled",
  ARCHIVED: "Archived",
  COMPLETE: "Complete",
  COMPLETED: "Completed",
  RECEIVED: "Received",
  CANCELLED: "Cancelled",
  CHURCH_PLANTER_MONTHLY: "Church Planter Monthly Report",
  TRAINER_QUARTERLY: "Trainer Quarterly Report",
  NATIONAL_COORDINATOR: "National Coordinator Report",
  REGIONAL_DIRECTOR: "Regional Director Report",
  CONTINENTAL_DIRECTOR: "Continent Director Report",
  OTHER: "Other",
};

type Remote = { strings: Record<string, string>; reviewed: Record<string, string>; produced: Set<string> };
const remote = new Map<string, Remote>();
let requestMissing: (language: string, text: string) => void = () => undefined;

export function onMissingTranslation(handler: (language: string, text: string) => void) {
  requestMissing = handler;
}

function remoteFor(language: string) {
  let entry = remote.get(language);
  if (!entry) {
    entry = { strings: {}, reviewed: {}, produced: new Set() };
    remote.set(language, entry);
  }
  return entry;
}

export function addTranslations(language: string, strings: Record<string, string> = {}, reviewed: Record<string, string> = {}) {
  const entry = remoteFor(language);
  Object.assign(entry.strings, strings);
  Object.assign(entry.reviewed, reviewed);
  for (const value of [...Object.values(strings), ...Object.values(reviewed)]) entry.produced.add(value);
}

export function remoteTranslations(language: string) {
  const { strings, reviewed } = remoteFor(language);
  return { strings, reviewed };
}

const own = (map: Record<string, string> | undefined, key: string) =>
  map && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;

export function englishText(key: string) {
  const known = own(uiStrings.en, key) ?? own(codeLabels, key);
  if (known) return known;
  if (/^[A-Z]+(_[A-Z]+)+$/.test(key)) return key[0] + key.slice(1).toLowerCase().replace(/_/g, " ");
  return key;
}

export function builtIn(language: string, key: string): string | undefined {
  const find = (value: string) => own(uiStrings[language], value) ?? own(phrases[language], value) ?? own(phrasesMore[language], value);
  return find(key) ?? find(englishText(key));
}

const skip = /^(https?:\/\/\S+|www\.\S+|[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|org|net|app)(\/\S*)?|\S+@\S+\.\S+|Q[1-4]( \d{4})?|GBTF|Global Baptist Training Foundation|USD|[0-9a-f]{8}-[0-9a-f-]{27})$/i;

export function needsTranslation(text: string) {
  const value = text.trim();
  return value.length > 1 && value.length <= 1500 && /[A-Za-z\u00C0-\u024F\u0400-\u04FF\u0600-\u06FF\u1200-\u137F]/.test(value) && !skip.test(value);
}

export function knownEnglishTexts() {
  const keys = new Set<string>([...Object.keys(uiStrings.en), ...Object.keys(codeLabels)]);
  for (const map of [...Object.values(phrases), ...Object.values(phrasesMore)]) for (const key of Object.keys(map)) keys.add(key);
  return [...new Set([...keys].map((key) => englishText(key).trim()))].filter(needsTranslation);
}

export function hasBuiltIn(language: string) {
  return Boolean(uiStrings[language]);
}

export function t(language: string, key: string): string {
  if (!key || typeof key !== "string") return key;
  const numbered = /^(Image|Class photo) (\d+)$/.exec(key);
  if (numbered) return `${t(language, numbered[1])} ${numbered[2]}`;
  const english = englishText(key);
  if (language === "en") return english;
  const text = english.trim();
  const entry = remote.get(language);
  const reviewed = own(entry?.reviewed, text);
  if (reviewed) return reviewed;
  const local = builtIn(language, key);
  if (local) return local;
  const saved = own(entry?.strings, text);
  if (saved) return saved;
  if (entry?.produced.has(text) || !needsTranslation(text)) return english;
  requestMissing(language, text);
  return english;
}

// Prefers the app's own wording for known labels and the server translation for custom ones.
export function label(language: string, original: string | null | undefined, translated: string | null | undefined) {
  const source = original || translated || "";
  if (language === "en") return source;
  const reviewed = own(remote.get(language)?.reviewed, englishText(source).trim());
  if (reviewed) return reviewed;
  const local = builtIn(language, source);
  if (local) return local;
  return translated && translated !== source ? translated : t(language, source);
}
