export function listQuery(query: Record<string, unknown>) {
  const page = Math.max(1, Number(query.page ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(query.pageSize ?? 100) || 100));
  const search = String(query.search ?? "").trim();
  const sort = String(query.sort ?? "createdAt");
  const dir = String(query.dir ?? "desc") === "asc" ? ("asc" as const) : ("desc" as const);
  const status = String(query.status ?? "").trim();
  const country = String(query.country ?? "").trim();
  const from = String(query.from ?? "").trim();
  const to = String(query.to ?? "").trim();
  return { page, pageSize, search, sort, dir, status, country, from, to, skip: (page - 1) * pageSize };
}

export function csvEscape(value: unknown) {
  const text = value == null ? "" : String(value);
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function toCsv(headers: string[], rows: unknown[][]) {
  return [headers.map(csvEscape).join(","), ...rows.map((row) => row.map(csvEscape).join(","))].join("\n");
}

export function dateRange(from?: string, to?: string) {
  if (!from && !to) return undefined;
  return {
    gte: from ? new Date(`${from}T00:00:00.000Z`) : undefined,
    lte: to ? new Date(`${to}T23:59:59.999Z`) : undefined,
  };
}
