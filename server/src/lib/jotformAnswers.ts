type RawAnswer = {
  name?: string;
  text?: string;
  type?: string;
  order?: string | number;
  answer?: unknown;
  prettyFormat?: string;
  fields?: string | unknown;
  cfname?: string;
};

type InlineField = { id?: string; type?: string; label?: string; options?: { id?: string; name?: string; label?: string }[] };

export type JotformFile = { name: string; url: string };
export type JotformAnswer = {
  key: string;
  order: number;
  type: string;
  section: string;
  label: string;
  value: string;
  files: JotformFile[];
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function text(value: unknown) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

export function rawAnswers(raw: unknown) {
  return asRecord(asRecord(raw).answers) as Record<string, RawAnswer>;
}

export function rawAnswer(raw: unknown, key: string) {
  return rawAnswers(raw)[key]?.answer;
}

export function rawParts(raw: unknown, key: string) {
  const parts: Record<string, string> = {};
  for (const [name, value] of Object.entries(asRecord(rawAnswer(raw, key)))) parts[name] = text(value);
  return parts;
}

export function jotformStatus(raw: unknown) {
  return text(asRecord(raw).status) || "ACTIVE";
}

function plain(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(tr|p|li|div)>/gi, "\n")
    .replace(/<\/td>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .split("\n")
    .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function flatten(value: unknown): string {
  if (Array.isArray(value)) return value.map(flatten).filter(Boolean).join(", ");
  if (value && typeof value === "object") {
    const record = asRecord(value);
    if (record.year && record.month && record.day) return `${text(record.year)}-${text(record.month).padStart(2, "0")}-${text(record.day).padStart(2, "0")}`;
    return Object.values(record).map(flatten).filter(Boolean).join(" ");
  }
  return text(value);
}

function fullName(value: unknown) {
  const record = asRecord(value);
  const entries = Object.entries(record);
  const part = (pattern: RegExp) => entries.filter(([key]) => pattern.test(key)).map(([, item]) => text(item)).filter(Boolean);
  const ordered = [...part(/^prefix/i), ...part(/^first/i), ...part(/^middle/i), ...part(/^last/i), ...part(/^suffix/i)];
  return ordered.length ? ordered.join(" ") : flatten(value);
}

function fileFrom(url: string): JotformFile {
  let name = url.split("?")[0].split("/").pop() || "file";
  try {
    name = decodeURIComponent(name);
  } catch {
    // Keep the encoded name.
  }
  return { name, url };
}

function inlineFields(item: RawAnswer): InlineField[] {
  try {
    const parsed = typeof item.fields === "string" ? JSON.parse(item.fields) : item.fields;
    return Array.isArray(parsed) ? (parsed as InlineField[]) : [];
  } catch {
    return [];
  }
}

function inlineName(item: RawAnswer) {
  const record = asRecord(item.answer);
  const field = inlineFields(item).find((entry) => entry.type === "control_fullname");
  if (!field) return "";
  const scoped: Record<string, unknown> = {};
  for (const option of field.options ?? []) if (option.id && record[option.id] != null) scoped[option.id] = record[option.id];
  return fullName(scoped);
}

function inlineLabel(item: RawAnswer) {
  const fields = inlineFields(item);
  const strong = /<strong>([^<]{2,60}):<\/strong>/i.exec(item.prettyFormat ?? "");
  if (strong) return strong[1].trim();
  if (fields.length === 1) {
    const [field] = fields;
    if (field.type === "control_fullname") return field.label && field.label.length > 2 ? field.label : "Full Name";
    if (field.type === "control_datetime") return field.label || "Date";
    if (field.label) return field.label;
  }
  return fields.map((field) => field.label).filter(Boolean).join(", ");
}

function inlineValue(item: RawAnswer) {
  const pretty = item.prettyFormat ?? "";
  if (/^<table/i.test(pretty.trim())) {
    const cells = [...pretty.matchAll(/<td><b>(.*?)<\/b>:?\s*<\/td><td>(.*?)<\/td>/gi)].map((match) => [plain(match[1]), plain(match[2])]);
    if (cells.length === 1) return cells[0][1];
    if (cells.length) return cells.map(([label, value]) => (label ? `${label}: ${value}` : value)).join("\n");
  }
  const unlabeled = inlineFields(item).length === 1 ? pretty.replace(/<strong>[^<]{2,60}:<\/strong>/i, "") : pretty;
  return plain(unlabeled) || inlineName(item) || flatten(item.answer);
}

function paymentValue(value: unknown) {
  const record = asRecord(value);
  let currency = "";
  try {
    currency = text(asRecord(JSON.parse(text(record.paymentArray) || "{}")).currency);
  } catch {
    currency = "";
  }
  const price = text(record.price);
  return price ? `${price} ${currency}`.trim() : "";
}

function formatAnswer(item: RawAnswer): { value: string; files: JotformFile[] } {
  const { answer, type } = item;
  const pretty = typeof item.prettyFormat === "string" ? plain(item.prettyFormat) : "";
  if (type === "control_fileupload" || type === "control_signature") {
    const urls = (Array.isArray(answer) ? answer : [answer]).map(text).filter(Boolean);
    const files = urls.filter((url) => /^https?:\/\//i.test(url)).map(fileFrom);
    return { value: urls.map((url) => (/^https?:\/\//i.test(url) ? fileFrom(url).name : url)).join(", "), files };
  }
  let value: string;
  if (type === "control_fullname") value = fullName(answer) || pretty;
  else if (type === "control_inline") value = inlineValue(item);
  else if (type === "control_payment") value = paymentValue(answer) || pretty;
  else if (type === "control_address") {
    const parts = asRecord(answer);
    value = ["addr_line1", "addr_line2", "city", "state", "postal", "country"].map((key) => text(parts[key])).filter(Boolean).join(", ") || pretty;
  } else if (typeof answer === "string" || typeof answer === "number") value = text(answer);
  else if (Array.isArray(answer)) value = flatten(answer) || pretty;
  else value = pretty || flatten(answer);
  return { value, files: [] };
}

function labelFor(item: RawAnswer, key: string) {
  const label = plain(item.text ?? "").replace(/[:\s]+$/, "");
  if (label) return label;
  if (item.type === "control_inline") return inlineLabel(item) || `Field ${key}`;
  if (item.type === "control_checkbox") return "Acknowledgement";
  return item.cfname || item.name || `Field ${key}`;
}

export function jotformAnswers(raw: unknown): JotformAnswer[] {
  const entries = Object.entries(rawAnswers(raw)).sort((a, b) => Number(a[1].order ?? 0) - Number(b[1].order ?? 0));
  const result: JotformAnswer[] = [];
  let section = "";
  for (const [key, item] of entries) {
    if (!item || typeof item !== "object") continue;
    if (item.type === "control_head") {
      section = plain(item.text ?? "");
      continue;
    }
    if (item.answer == null) continue;
    const { value, files } = formatAnswer(item);
    if (!value) continue;
    result.push({ key, order: Number(item.order ?? 0), type: item.type ?? "", section, label: labelFor(item, key), value, files });
  }
  return result;
}

export function answerText(raw: unknown, key: string) {
  const item = rawAnswers(raw)[key];
  return item && item.answer != null ? formatAnswer(item).value : "";
}

export function jotformSubmitter(raw: unknown) {
  const answers = jotformAnswers(raw);
  const person = answers.find((item) => item.type === "control_fullname");
  if (person) return person.value;
  const source = rawAnswers(raw);
  for (const item of answers) {
    if (item.type !== "control_inline") continue;
    const name = inlineName(source[item.key]);
    if (name) return name;
  }
  const named = answers.find((item) => /(full name|first name|submitted by|administrator|presenter|^name$)/i.test(item.label));
  return (named ?? answers.find((item) => item.type === "control_email"))?.value ?? "";
}

export function jotformCountry(raw: unknown) {
  const source = rawAnswers(raw);
  for (const item of jotformAnswers(raw)) {
    if (item.type === "control_address") {
      const country = text(asRecord(source[item.key].answer).country);
      if (country) return country;
    } else if (/country/i.test(item.label)) return item.value;
  }
  return "";
}

export function jotformDate(raw: unknown, key: string) {
  const parts = rawParts(raw, key);
  if (!parts.year || !parts.month || !parts.day) return null;
  const date = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function jotformLanguage(raw: unknown) {
  return jotformAnswers(raw).find((item) => item.type === "control_inputLanguage")?.value.toLowerCase() ?? "";
}
