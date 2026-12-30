import { jotformAnswers, jotformCountry, jotformStatus, jotformSubmitter, type JotformAnswer } from "./jotformAnswers.js";
import { prisma } from "./prisma.js";

export type StoredSubmission = {
  id: string;
  formId: string;
  submittedAt: Date | null;
  mappingStatus: string;
  jotformStatus: string;
  submittedBy: string;
  country: string;
  answers: JotformAnswer[];
  searchText: string;
};

type Cache = { stamp: string; byForm: Map<string, StoredSubmission[]> };
let cache: Cache | null = null;
let loading: Promise<Cache> | null = null;

export function toStoredSubmission(item: { id: string; formId: string; submittedAt: Date | null; mappingStatus: string; rawJson: unknown }): StoredSubmission {
  const answers = jotformAnswers(item.rawJson);
  return {
    id: item.id,
    formId: item.formId,
    submittedAt: item.submittedAt,
    mappingStatus: item.mappingStatus,
    jotformStatus: jotformStatus(item.rawJson),
    submittedBy: jotformSubmitter(item.rawJson),
    country: jotformCountry(item.rawJson),
    answers,
    searchText: [item.id, ...answers.map((answer) => answer.value)].join("\n").toLowerCase(),
  };
}

async function currentStamp() {
  const [row] = await prisma.$queryRaw<{ stamp: string }[]>`
    SELECT concat_ws('|', count(*), max("importedAt"), max("modifiedAt"),
      count(*) FILTER (WHERE "mappingStatus" = 'ARCHIVED'), count(*) FILTER (WHERE "mappingStatus" = 'MAPPED')) AS stamp
    FROM "JotformSubmission"`;
  return row.stamp;
}

async function load(stamp: string): Promise<Cache> {
  const byForm = new Map<string, StoredSubmission[]>();
  let cursor: string | undefined;
  for (;;) {
    const batch = await prisma.jotformSubmission.findMany({
      orderBy: { id: "asc" },
      take: 300,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    for (const item of batch) {
      const list = byForm.get(item.formId) ?? [];
      list.push(toStoredSubmission(item));
      byForm.set(item.formId, list);
    }
    if (batch.length < 300) break;
    cursor = batch[batch.length - 1].id;
  }
  for (const list of byForm.values()) list.sort((a, b) => +(b.submittedAt ?? 0) - +(a.submittedAt ?? 0));
  return { stamp, byForm };
}

export async function storedSubmissions() {
  const stamp = await currentStamp();
  if (cache?.stamp === stamp) return cache.byForm;
  loading ??= load(stamp).finally(() => {
    loading = null;
  });
  cache = await loading;
  return cache.byForm;
}

export async function linkedJotformIds() {
  const select = { jotformSubmissionId: true };
  const where = { jotformSubmissionId: { not: null } };
  const [mappings, ...linked] = await Promise.all([
    prisma.externalRecordMapping.findMany({ where: { provider: "jotform" }, select: { externalId: true } }),
    prisma.report.findMany({ where, select }),
    prisma.faithAcceptance.findMany({ where, select }),
    prisma.signedContract.findMany({ where, select }),
    prisma.travelFundRequest.findMany({ where, select }),
    prisma.trainer.findMany({ where, select }),
    prisma.phoneBeneficiary.findMany({ where, select }),
    prisma.event.findMany({ where, select }),
  ]);
  const ids = new Set(mappings.map((item) => item.externalId));
  for (const list of linked) for (const item of list) if (item.jotformSubmissionId) ids.add(item.jotformSubmissionId);
  return ids;
}

export async function unlinkedSubmissions() {
  const [byForm, linked] = await Promise.all([storedSubmissions(), linkedJotformIds()]);
  return [...byForm.values()].flat().filter((item) => item.mappingStatus !== "ARCHIVED" && !linked.has(item.id));
}

export function publicAnswers(id: string, answers: JotformAnswer[]) {
  return answers.map((answer) => ({
    key: answer.key,
    label: answer.label,
    section: answer.section,
    type: answer.type,
    value: answer.value,
    files: answer.files.map((file, index) => ({ name: file.name, path: `/admin/data/jotform/files/${encodeURIComponent(id)}/${encodeURIComponent(answer.key)}/${index}` })),
  }));
}

export function tableColumns(rows: StoredSubmission[]) {
  const columns = new Map<string, { key: string; label: string; section: string; order: number }>();
  for (const row of rows) {
    for (const answer of row.answers) {
      if (!columns.has(answer.key)) columns.set(answer.key, { key: answer.key, label: answer.label, section: answer.section, order: answer.order });
    }
  }
  const list = [...columns.values()].sort((a, b) => a.order - b.order);
  const counts = new Map<string, number>();
  for (const column of list) counts.set(column.label.toLowerCase(), (counts.get(column.label.toLowerCase()) ?? 0) + 1);
  return list.map((column) => ({
    key: column.key,
    label: (counts.get(column.label.toLowerCase()) ?? 0) > 1 && column.section ? `${column.label} (${column.section})` : column.label,
  }));
}
