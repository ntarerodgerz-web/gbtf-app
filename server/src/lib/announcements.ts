import type { Announcement, Prisma } from "@prisma/client";
import { config } from "../config.js";
import { canSeeVisibility, publishDueContent } from "./cms.js";
import { normalizeLanguage } from "./languages.js";
import { notifyUser } from "./notify.js";
import { inDemoWorld, inWorld, isDemoId, prisma } from "./prisma.js";
import type { AccessClaims } from "./tokens.js";
import { localize, translateField, translateShared } from "./translate.js";

export const ANNOUNCEMENT_CATEGORY = "announcements";
const JOB_KIND = "announcement.broadcast";
const POPUP_DAYS = 14;
const POPUP_LIMIT = 5;
const STALE_MS = 5 * 60_000;

const jobId = (id: string) => `announce-${id}`;

export function announcementImages(post: { featuredImageId: string | null; mediaJson: unknown }) {
  const media = post.mediaJson && typeof post.mediaJson === "object" ? (post.mediaJson as { imageIds?: unknown }) : null;
  const ids = Array.isArray(media?.imageIds) ? media.imageIds.filter((item): item is string => typeof item === "string") : [];
  if (post.featuredImageId && !ids.includes(post.featuredImageId)) ids.unshift(post.featuredImageId);
  return [...new Set(ids)];
}

export function excerpt(text: string, limit = 180) {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= limit) return flat;
  const cut = flat.slice(0, limit);
  const space = cut.lastIndexOf(" ");
  return `${(space > limit * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, "")}…`;
}

export function isAnnouncement(post: { contentType: string }) {
  return post.contentType === "ANNOUNCEMENT";
}

// Sample content marked DEMO may appear in the app but is never emailed or pushed.
export function canBroadcast(post: Pick<Announcement, "contentType" | "status" | "published" | "archivedAt" | "isDemo">) {
  return isAnnouncement(post) && post.status === "PUBLISHED" && post.published && !post.archivedAt && !post.isDemo;
}

export function orderForPopup<T extends { priority: string; publishedAt: Date | null }>(posts: T[]) {
  return [...posts].sort((a, b) => Number(b.priority === "HIGH") - Number(a.priority === "HIGH") || +(b.publishedAt ?? 0) - +(a.publishedAt ?? 0));
}

export async function popupAnnouncements(auth: AccessClaims | undefined, lang: string) {
  await inWorld(false, publishDueContent);
  nudgeBroadcasts();
  const since = new Date(Date.now() - POPUP_DAYS * 86_400_000);
  const posts = await prisma.announcement.findMany({
    where: { contentType: "ANNOUNCEMENT", published: true, status: "PUBLISHED", archivedAt: null, publishedAt: { gte: since } },
    orderBy: { publishedAt: "desc" },
    take: 30,
  });
  const visible = orderForPopup(posts.filter((post) => canSeeVisibility(post.visibility, auth ?? null))).slice(0, POPUP_LIMIT);
  const read = auth && visible.length
    ? new Set(
        (await prisma.notification.findMany({
          where: { userId: auth.sub, category: ANNOUNCEMENT_CATEGORY, entityId: { in: visible.map((post) => post.id) }, readAt: { not: null } },
          select: { entityId: true },
        })).map((item) => item.entityId),
      )
    : new Set<string | null>();
  return {
    announcements: await Promise.all(
      visible.filter((post) => !read.has(post.id)).map(async (post) => {
        const [title, body, category] = await Promise.all([
          localize("Announcement", post.id, "title", post.title, post.originalLanguage, lang),
          localize("Announcement", post.id, "body", post.body, post.originalLanguage, lang),
          localize("Announcement", post.id, "category", post.category, post.originalLanguage, lang),
        ]);
        return { id: post.id, title: title.text, body: body.text, category: category.text, authorName: post.authorName, priority: post.priority, publishedAt: post.publishedAt, images: announcementImages(post) };
      }),
    ),
  };
}

export async function markAnnouncementSeen(userId: string, id: string) {
  await prisma.notification.updateMany({ where: { userId, category: ANNOUNCEMENT_CATEGORY, entityId: id, readAt: null }, data: { readAt: new Date() } });
}

// The same audience that can open the announcement in the app.
export function audienceWhere(visibility: string): Prisma.UserWhereInput {
  const active: Prisma.UserWhereInput = { deletedAt: null, status: "ACTIVE" };
  if (visibility === "PUBLIC" || visibility === "REGISTERED") return active;
  const superAdmin: Prisma.UserWhereInput = { roles: { some: { role: { code: "super_administrator" } } } };
  if (visibility !== "ADMIN") return { ...active, ...superAdmin };
  return {
    ...active,
    OR: [
      superAdmin,
      { roles: { some: { role: { permissions: { some: { permission: { code: "platform.manage" } } } } } } },
      { permissions: { some: { permission: { code: "platform.manage" } } } },
    ],
  };
}

async function deliver(post: Announcement, heartbeat: () => Promise<void>) {
  const [users, done] = await Promise.all([
    prisma.user.findMany({ where: audienceWhere(post.visibility), select: { id: true, preferredLanguage: true } }),
    prisma.notification.findMany({ where: { category: ANNOUNCEMENT_CATEGORY, entityId: post.id }, select: { userId: true } }),
  ]);
  const reached = new Set(done.map((item) => item.userId));
  const site = config.appPublicUrl.replace(/\/$/, "");
  const image = announcementImages(post)[0];
  const imageUrl = image && (await prisma.uploadedFile.count({ where: { id: image, visibility: "PUBLIC", mimeType: { in: ["image/jpeg", "image/png", "image/gif"] } } })) ? `${site}/files/${image}` : undefined;

  const wording = new Map<string, Promise<{ title: string; body: string; label: string }>>();
  const wordingFor = (lang: string) => {
    let found = wording.get(lang);
    if (!found) {
      const field = (name: "title" | "body") => translateField({ entityType: "Announcement", entityId: post.id, field: name, text: post[name], sourceLang: post.originalLanguage, targetLang: lang }, true).then((item) => item.text, () => post[name]);
      found = Promise.all([field("title"), field("body"), translateShared("UiString", "Read More", "en", lang, true).then((item) => item.text, () => "Read More")]).then(([title, body, label]) => ({ title, body, label }));
      wording.set(lang, found);
    }
    return found;
  };

  let sent = 0;
  for (const user of users) {
    if (reached.has(user.id)) continue;
    const text = await wordingFor(normalizeLanguage(user.preferredLanguage || "en"));
    await notifyUser({
      userId: user.id,
      category: ANNOUNCEMENT_CATEGORY,
      copyKey: "announcement",
      content: { title: post.title, body: excerpt(post.body), localized: { title: text.title, body: excerpt(text.body) }, full: text.body },
      entityType: "Announcement",
      entityId: post.id,
      actionUrl: `${site}/posts/${post.id}`,
      actionLabel: text.label,
      imageUrl,
    }).catch((error) => console.error("Could not deliver an announcement", error instanceof Error ? error.message : error));
    if (++sent % 10 === 0) await heartbeat();
  }
}

const active = new Set<string>();

async function run(id: string) {
  if (active.has(id)) return;
  active.add(id);
  try {
    const post = await prisma.announcement.findUnique({ where: { id } });
    if (post && canBroadcast(post)) await deliver(post, async () => void (await prisma.synchronizationJob.update({ where: { id: jobId(id) }, data: { status: "SENDING" } })));
    await prisma.synchronizationJob.update({ where: { id: jobId(id) }, data: { status: "COMPLETE" } });
  } catch (error) {
    console.error("Announcement delivery stopped and will resume", error instanceof Error ? error.message : error);
  } finally {
    active.delete(id);
  }
}

// Each announcement goes out once. Editing or republishing it does not notify everyone again.
export async function broadcastAnnouncement(post: Announcement, send = true) {
  if (!canBroadcast(post)) return;
  if (isDemoId(post.id)) {
    if (send && inDemoWorld()) void inWorld(true, () => deliver(post, async () => undefined)).catch(() => undefined);
    return;
  }
  if (inDemoWorld()) return;
  try {
    await prisma.synchronizationJob.create({ data: { id: jobId(post.id), kind: JOB_KIND, status: send ? "SENDING" : "SKIPPED", details: { announcementId: post.id } } });
  } catch {
    return; // Already handled.
  }
  if (send) void inWorld(false, () => run(post.id));
}

// Hosting may stop the server partway, so unfinished deliveries continue later.
let lastNudge = 0;
export function nudgeBroadcasts() {
  if (Date.now() - lastNudge < 60_000) return;
  lastNudge = Date.now();
  inWorld(false, async () => {
    const stale = { kind: JOB_KIND, status: "SENDING", updatedAt: { lt: new Date(Date.now() - STALE_MS) } };
    for (const job of await prisma.synchronizationJob.findMany({ where: stale, take: 5 })) {
      const claimed = await prisma.synchronizationJob.updateMany({ where: { ...stale, id: job.id }, data: { status: "SENDING", updatedAt: new Date() } });
      if (claimed.count) await run(job.id.slice("announce-".length));
    }
  }).catch((error) => console.error("Could not resume announcement delivery", error instanceof Error ? error.message : error));
}

export function startBroadcasts() {
  if (config.nodeEnv !== "production") return;
  const tick = () => {
    inWorld(false, publishDueContent).catch(() => undefined);
    nudgeBroadcasts();
  };
  setTimeout(tick, 10_000).unref();
  setInterval(tick, 5 * 60_000).unref();
}

export async function broadcastSummaries(ids: string[]) {
  const [jobs, rows] = await Promise.all([
    prisma.synchronizationJob.findMany({ where: { id: { in: ids.map(jobId) } } }),
    prisma.notification.groupBy({ by: ["entityId", "emailStatus", "pushStatus"], where: { category: ANNOUNCEMENT_CATEGORY, entityId: { in: ids } }, _count: { _all: true } }),
  ]);
  const summaries = new Map(jobs.map((job) => [job.id.slice("announce-".length), { status: job.status, people: 0, emails: 0, emailFailed: 0, pushes: 0 }]));
  for (const row of rows) {
    const item = summaries.get(row.entityId ?? "");
    if (!item) continue;
    const count = row._count._all;
    item.people += count;
    if (row.emailStatus === "SENT") item.emails += count;
    if (row.emailStatus === "FAILED") item.emailFailed += count;
    if (row.pushStatus === "SENT") item.pushes += count;
  }
  return summaries;
}
