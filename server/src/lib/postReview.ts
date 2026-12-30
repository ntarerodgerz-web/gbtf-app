import type { Announcement } from "@prisma/client";
import { broadcastAnnouncement } from "./announcements.js";
import { writeAudit } from "./audit.js";
import { AppError } from "./errors.js";
import { notifyUser } from "./notify.js";
import { inDemoWorld, isDemoId, prisma } from "./prisma.js";
import type { AccessClaims } from "./tokens.js";
import { queueEntityTranslations } from "./translate.js";

export function postImageIds(post: { featuredImageId: string | null; mediaJson: unknown }) {
  const media = post.mediaJson && typeof post.mediaJson === "object" ? (post.mediaJson as { imageIds?: unknown }) : null;
  const ids = Array.isArray(media?.imageIds) ? media.imageIds.filter((item): item is string => typeof item === "string") : [];
  if (post.featuredImageId && !ids.includes(post.featuredImageId)) ids.unshift(post.featuredImageId);
  return ids;
}

// The same people who may approve posts in the admin portal.
export async function canReviewPosts(auth: AccessClaims | undefined) {
  if (!auth) return false;
  if (auth.roles.includes("super_administrator") || auth.permissions.some((code) => ["platform.manage", "admin.modify", "posts.approve"].includes(code))) return true;
  return Boolean(await prisma.userPermission.findFirst({ where: { userId: auth.sub, permission: { code: "posts.approve" } }, select: { userId: true } }));
}

export async function publishPostImages(post: { featuredImageId: string | null; mediaJson: unknown }) {
  const ids = [...new Set(postImageIds(post))];
  if (!ids.length) return;
  await prisma.uploadedFile.updateMany({ where: { id: { in: ids } }, data: { visibility: "PUBLIC", publishedAt: new Date() } });
}

async function tellAuthor(post: Announcement, copyKey: string) {
  if (!post.createdById) return;
  await notifyUser({ userId: post.createdById, category: "posts", copyKey, vars: { title: post.title }, entityType: "Announcement", entityId: post.id });
}

export async function approvePost(id: string, reviewerId: string, notify = true) {
  const before = await prisma.announcement.findUnique({ where: { id }, select: { publishedAt: true } });
  const post = await prisma.announcement.update({ where: { id }, data: { status: "PUBLISHED", published: true, publishedAt: new Date(), reviewNote: null } });
  await publishPostImages(post);
  queueEntityTranslations("Announcement", post.id, { title: post.title, body: post.body }, post.originalLanguage).catch(() => undefined);
  if (!before?.publishedAt) await broadcastAnnouncement(post, notify);
  await tellAuthor(post, "post.approved");
  await writeAudit({ userId: reviewerId, action: "cms.post.approve", entity: "Announcement", entityId: post.id });
  return post;
}

export async function rejectPost(id: string, reviewerId: string, reviewNote?: string) {
  const post = await prisma.announcement.update({
    where: { id },
    data: { status: "REJECTED", published: false, reviewNote: reviewNote || "This submission was not approved." },
  });
  await tellAuthor(post, "post.rejected");
  await writeAudit({ userId: reviewerId, action: "cms.post.reject", entity: "Announcement", entityId: post.id });
  return post;
}

// In the app, reviewers decide on posts that are waiting and may still approve one they rejected.
export function reviewableInApp(post: Announcement) {
  if (post.archivedAt || (inDemoWorld() && !isDemoId(post.id))) return false;
  return post.status === "PENDING_REVIEW" || post.status === "REJECTED";
}

export async function reviewPostInApp(auth: AccessClaims, id: string, decision: "APPROVED" | "REJECTED", note?: string) {
  if (!(await canReviewPosts(auth))) throw new AppError(403, "FORBIDDEN", "You do not have permission to review posts.");
  const post = await prisma.announcement.findUnique({ where: { id } });
  if (!post || post.archivedAt) throw new AppError(404, "NOT_FOUND", "This published page is not available.");
  if (!reviewableInApp(post) || post.status === decision) throw new AppError(409, "CONFLICT", "This post has already been reviewed.");
  return decision === "APPROVED" ? approvePost(id, auth.sub) : rejectPost(id, auth.sub, note);
}
