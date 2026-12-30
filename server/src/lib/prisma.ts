import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";

// Demonstration records live in the same tables but carry this id prefix. Every query is limited
// to one side: demo requests only reach demo records, and everything else only reaches real ones.
export const DEMO_ID_PREFIX = "de30de30-";
export const DEMO_EMAIL_DOMAIN = "demo.gbtf.example";

type World = { demo: boolean };
const world = new AsyncLocalStorage<World>();

export function isDemoId(id: string | null | undefined) {
  return Boolean(id && id.startsWith(DEMO_ID_PREFIX));
}

export function isDemoEmail(email: string | null | undefined) {
  return Boolean(email && email.trim().toLowerCase().endsWith(`@${DEMO_EMAIL_DOMAIN}`));
}

export function demoId() {
  return `${DEMO_ID_PREFIX}${randomUUID().slice(DEMO_ID_PREFIX.length)}`;
}

export function inDemoWorld() {
  return world.getStore()?.demo === true;
}

export function runInWorld<T>(demo: boolean, work: () => T): T {
  return world.run({ demo }, work);
}

// Prisma queries start when awaited, so the await has to happen inside the chosen world.
export function inWorld<T>(demo: boolean, work: () => PromiseLike<T> | T): Promise<T> {
  return world.run({ demo }, async () => await work());
}

const partitioned = new Set([
  "User",
  "UserProfile",
  "UserSession",
  "Device",
  "Trainer",
  "ChurchPlanter",
  "PhoneBeneficiary",
  "Report",
  "TravelFundRequest",
  "FinancialAuditLog",
  "SignedContract",
  "FaithAcceptance",
  "LastFormInput",
  "Notification",
  "NotificationDelivery",
  "NotificationPreference",
  "AuditLog",
  "ActivityLog",
  "FormSubmission",
  "PaymentInitiation",
  "ConversationPost",
]);

// Demo users may read published real content here, alongside their own demo entries.
const sharedPublic: Record<string, object> = {
  UploadedFile: { visibility: "PUBLIC", archivedAt: null },
  Announcement: { published: true, status: "PUBLISHED", visibility: "PUBLIC", archivedAt: null },
  Event: { published: true, deletedAt: null },
};

const childOf: Record<string, string> = {
  UserRole: "userId",
  UserPermission: "userId",
  UserCountryAssignment: "userId",
  UserRegionAssignment: "userId",
  ChurchPlanterReport: "reportId",
  TrainerReport: "reportId",
  NationalCoordinatorReport: "reportId",
  RegionalDirectorReport: "reportId",
  ContinentalDirectorReport: "reportId",
  ReportAttachment: "reportId",
  ReportApproval: "reportId",
  ReportStatusHistory: "reportId",
  TravelApproval: "requestId",
  TravelCostItem: "requestId",
  PhoneDistribution: "beneficiaryId",
};

const realOnly = new Set(["JotformSubmission", "ExternalRecordMapping", "SynchronizationJob", "MigrationBatch", "MigrationLog", "MigrationError", "WebhookEvent", "PublicationEvent"]);
const sharedWritable = new Set(["TranslationRecord", "TranslationUsage"]);

const readOps = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy"]);
const writeOps = new Set(["update", "updateMany", "updateManyAndReturn", "delete", "deleteMany", "upsert"]);
const createOps = new Set(["create", "createMany", "createManyAndReturn"]);

const demoSide = { startsWith: DEMO_ID_PREFIX };
const realSide = { not: { startsWith: DEMO_ID_PREFIX } };

function withFilter(where: Record<string, unknown> | undefined, filter: object) {
  const current = where ?? {};
  const and = current.AND === undefined ? [] : Array.isArray(current.AND) ? current.AND : [current.AND];
  return { ...current, AND: [...and, filter] };
}

function stamp(data: Record<string, unknown>) {
  const id = typeof data.id === "string" && isDemoId(data.id) ? data.id : demoId();
  const next: Record<string, unknown> = { ...data, id };
  const profile = data.profile as { create?: Record<string, unknown> } | undefined;
  if (profile?.create) next.profile = { ...profile, create: stamp(profile.create) };
  return next;
}

const base = new PrismaClient();

const scoped = base.$extends({
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const demo = inDemoWorld();
        const input = (args ?? {}) as { where?: Record<string, unknown>; data?: unknown; create?: Record<string, unknown> };
        const isRead = readOps.has(operation);
        const isWrite = writeOps.has(operation);
        const isCreate = createOps.has(operation);

        if (partitioned.has(model) || model in sharedPublic) {
          let filter: object = { id: demo ? demoSide : realSide };
          if (demo && isRead && model in sharedPublic) filter = { OR: [filter, sharedPublic[model]] };
          const next = { ...input };
          if (isRead || isWrite) next.where = withFilter(input.where, filter);
          if (demo && isCreate) next.data = Array.isArray(input.data) ? input.data.map(stamp) : stamp(input.data as Record<string, unknown>);
          if (demo && operation === "upsert" && input.create) next.create = stamp(input.create);
          return query(next as typeof args);
        }
        const parent = childOf[model];
        if (parent) {
          if (isRead || isWrite) return query({ ...input, where: withFilter(input.where, { [parent]: demo ? demoSide : realSide }) } as typeof args);
          if (demo && isCreate) {
            const rows = (Array.isArray(input.data) ? input.data : [input.data]) as Record<string, unknown>[];
            if (rows.some((row) => !isDemoId(String(row[parent] ?? "")))) throw new Error("Demo accounts cannot change real records.");
          }
          return query(args);
        }
        if (demo) {
          if (realOnly.has(model)) {
            if (isRead) return query({ ...input, where: withFilter(input.where, { id: { in: [] } }) } as typeof args);
            throw new Error("Demo accounts cannot change real records.");
          }
          if ((isWrite || isCreate) && !sharedWritable.has(model)) throw new Error("Demo accounts cannot change real records.");
        }
        return query(args);
      },
    },
  },
});

export const prisma = scoped as unknown as PrismaClient;
