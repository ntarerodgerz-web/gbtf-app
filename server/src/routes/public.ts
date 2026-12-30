import { Router, type NextFunction, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { optionalAuth, requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { notifyUser } from "../lib/notify.js";
import { inDemoWorld, inWorld, isDemoId, prisma } from "../lib/prisma.js";
import { canReviewPosts, postImageIds, reviewableInApp, reviewPostInApp } from "../lib/postReview.js";
import { markAnnouncementSeen, popupAnnouncements } from "../lib/announcements.js";
import { streamStoredFile } from "../lib/streamFile.js";
import { signFileLink, validFileLink } from "../lib/tokens.js";
import { scheduleTranslationSweep } from "../lib/translationSweep.js";
import { canSeeVisibility, publishedAppConfig, slideshowSettings } from "../lib/cms.js";
import { defaultHomeSections, enabledLanguages, ensureLanguages, normalizeLanguage } from "../lib/languages.js";
import { cachedShared, detectLanguageSoon, localize, queueEntityTranslations, textId, translateField, translateShared, withTranslationBudget } from "../lib/translate.js";
import { AppError } from "../lib/errors.js";

export const publicRouter = Router();

function canSee(visibility: string, req: AuthedRequest) {
  return canSeeVisibility(visibility, req.auth ?? null);
}

function homeSectionFor(contentType: string) {
  if (contentType === "NEWS") return "news";
  if (contentType === "POST") return "daily";
  if (contentType === "ARTICLE") return "articles";
  if (contentType === "VIDEO") return "videos";
  if (contentType === "MESSAGE") return "messages";
  if (contentType === "LIVESTREAM") return "livestreams";
  return "announcements";
}

// Answers within a short time and tells the app when more translations are on the way.
function translated(build: (req: AuthedRequest, lang: string) => Promise<object>) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const lang = await supportedLanguage(String(req.query.lang ?? "en"));
      const result = await withTranslationBudget(() => build(req, lang));
      res.json({ ...result.value, translationPending: result.pending > 0 });
    } catch (error) {
      next(error);
    }
  };
}

let supported: { at: number; codes: Set<string> } | null = null;
async function supportedLanguage(code: string) {
  const lang = normalizeLanguage(code);
  if (lang === "en") return lang;
  if (!supported || Date.now() - supported.at > 30_000) supported = { at: Date.now(), codes: new Set((await enabledLanguages()).map((item) => item.code)) };
  return supported.codes.has(lang) ? lang : "en";
}

const translateLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false });

publicRouter.post("/translate", translateLimit, async (req, res, next) => {
  try {
    const body = z
      .object({
        text: z.string().trim().min(1).max(40000),
        sourceLang: z.string().trim().min(2).max(8).default("en"),
        targetLang: z.string().trim().min(2).max(8),
        documentId: z.string().trim().max(80).optional(),
      })
      .parse(req.body);
    const sourceLang = body.sourceLang === "auto" ? "auto" : normalizeLanguage(body.sourceLang);
    const targetLang = await supportedLanguage(body.targetLang);
    if (sourceLang === targetLang || (targetLang === "en" && normalizeLanguage(body.targetLang) !== "en")) {
      res.json({ text: body.text, original: body.text, status: "ORIGINAL" });
      return;
    }
    // Keyed by content, so a caller cannot overwrite the translation of another document.
    res.json(
      body.documentId
        ? await translateField({ entityType: "OfficialDocument", entityId: textId(`${sourceLang}|${body.text}`), field: "body", text: body.text, sourceLang, targetLang })
        : await translateShared("FreeText", body.text, sourceLang, targetLang, true),
    );
  } catch (error) {
    next(error);
  }
});

publicRouter.get("/ui-strings", async (req, res, next) => {
  try {
    const lang = await supportedLanguage(String(req.query.lang ?? "en"));
    if (lang === "en") {
      res.json({ language: lang, strings: {}, reviewed: {} });
      return;
    }
    res.json({ language: lang, strings: await cachedShared("UiString", lang), reviewed: await cachedShared("UiString", lang, true) });
  } catch (error) {
    next(error);
  }
});

publicRouter.post("/ui-strings", translateLimit, async (req, res, next) => {
  try {
    const body = z.object({ language: z.string().trim().min(2).max(8), texts: z.array(z.string().trim().min(1).max(1500)).max(150) }).parse(req.body);
    const lang = await supportedLanguage(body.language);
    if (lang === "en") {
      res.json({ strings: {}, translationPending: false });
      return;
    }
    const texts = [...new Set(body.texts)];
    const result = await withTranslationBudget(() => Promise.all(texts.map((text) => translateShared("UiString", text, "en", lang))), 6000);
    const strings: Record<string, string> = {};
    result.value.forEach((item, index) => {
      if (item.status === "COMPLETE" || item.status === "ORIGINAL") strings[texts[index]] = item.text;
    });
    res.json({ strings, translationPending: result.pending > 0 });
  } catch (error) {
    next(error);
  }
});

publicRouter.get("/languages", async (_req, res, next) => {
  try {
    const languages = await enabledLanguages();
    const settings = await prisma.systemSetting.findUnique({ where: { key: "app.translation" } });
    res.json({ languages, settings: settings?.value ?? { fallback: "en", adminLanguage: "en" } });
  } catch (error) {
    next(error);
  }
});

async function localizePost(post: { id: string; authorName: string; body: string; originalLanguage: string }, lang: string) {
  return { ...post, body: (await localize("ConversationPost", post.id, "body", post.body, post.originalLanguage, lang)).text, originalBody: post.body };
}

export async function buildHome(auth: AuthedRequest["auth"] | null, lang: string) {
  await ensureLanguages();
  const visible = (visibility: string) => canSeeVisibility(visibility, auth ?? null);
  const [config, home, posts, files, conversations, resources] = await Promise.all([
    publishedAppConfig(auth ?? null, lang),
    prisma.systemSetting.findUnique({ where: { key: "app.home" } }),
    prisma.announcement.findMany({
      where: { published: true, archivedAt: null, status: "PUBLISHED" },
      orderBy: [{ pinned: "desc" }, { publishedAt: "desc" }],
      take: 40,
    }),
    prisma.uploadedFile.findMany({
      where: { archivedAt: null, visibility: { in: auth ? ["PUBLIC", "REGISTERED"] : ["PUBLIC"] }, mimeType: { not: "application/json" } },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
    prisma.conversation.findMany({
      where: { status: "PUBLISHED", visibility: auth ? { in: ["PUBLIC", "REGISTERED"] } : "PUBLIC" },
      orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
      take: 12,
      include: { posts: { orderBy: { createdAt: "desc" }, take: 3 } },
    }),
    prisma.resource.findMany({ include: { category: true }, orderBy: { updatedAt: "desc" }, take: 20 }),
  ]);
  const homeValue = (home?.value ?? {}) as {
    sections?: { code: string; title: string; visible: boolean; sortOrder: number }[];
    website?: string;
    social?: { title: string; url: string }[];
  };

  const [localizedPosts, sections, social, media, localizedConversations, links] = await Promise.all([
    Promise.all(
      posts.filter((item) => visible(item.visibility)).map(async (item) => {
        const [title, body, category] = await Promise.all([
          localize("Announcement", item.id, "title", item.title, item.originalLanguage, lang),
          localize("Announcement", item.id, "body", item.body, item.originalLanguage, lang),
          localize("Announcement", item.id, "category", item.category, item.originalLanguage, lang),
        ]);
        return {
          id: item.id,
          contentType: item.contentType,
          homeSection: item.homeSection,
          pinned: item.pinned,
          featuredImageId: item.featuredImageId,
          featuredImages: postImageIds(item),
          mediaJson: item.mediaJson,
          publishedAt: item.publishedAt,
          originalLanguage: item.originalLanguage,
          category: item.category ? category.text : item.category,
          originalCategory: item.category,
          authorName: item.authorName,
          priority: item.priority,
          isDemo: item.isDemo,
          title: title.text,
          body: body.text,
          originalTitle: item.title,
          originalBody: item.body,
          translationStatus: title.status === "FAILED" || body.status === "FAILED" ? "FAILED" : title.status,
        };
      }),
    ),
    Promise.all(
      (homeValue.sections ?? defaultHomeSections).map(async (section) => ({
        ...section,
        title: (await localize("HomeSection", section.code, "title", section.title, "en", lang)).text,
        originalTitle: section.title,
      })),
    ),
    Promise.all(
      (Array.isArray(homeValue.social) ? homeValue.social : []).map(async (item) => ({
        ...item,
        title: item.title ? (await translateShared("SocialLink", item.title, "en", lang)).text : item.title,
        originalTitle: item.title,
      })),
    ),
    Promise.all(
      files.map(async (file) => {
        const [title, caption] = await Promise.all([
          localize("UploadedFile", file.id, "title", file.title, "en", lang),
          localize("UploadedFile", file.id, "caption", file.caption, "en", lang),
        ]);
        return {
          id: file.id,
          title: file.title ? title.text : file.originalName,
          originalTitle: file.title || file.originalName,
          caption: file.caption ? caption.text : file.caption,
          originalCaption: file.caption,
          mimeType: file.mimeType,
          category: file.category,
          visibility: file.visibility,
          publishedAt: file.publishedAt ?? file.createdAt,
          thumbnailId: file.id,
          isDemo: file.isDemo,
        };
      }),
    ),
    Promise.all(
      conversations.map(async (item) => {
        const [title, body, replies] = await Promise.all([
          localize("Conversation", item.id, "title", item.title, item.originalLanguage, lang),
          localize("Conversation", item.id, "body", item.body, item.originalLanguage, lang),
          Promise.all(item.posts.filter((post) => visible(post.visibility)).map((post) => localizePost(post, lang))),
        ]);
        return { id: item.id, title: title.text, originalTitle: item.title, originalLanguage: item.originalLanguage, body: body.text, originalBody: item.body ?? "", posts: replies };
      }),
    ),
    Promise.all(
      resources.map(async (item) => {
        const [title, description, category] = await Promise.all([
          localize("Resource", item.id, "title", item.title, "en", lang),
          localize("Resource", item.id, "description", item.description, "en", lang),
          item.category ? localize("ResourceCategory", item.category.id, "name", item.category.name, "en", lang) : { text: "" },
        ]);
        return {
          id: item.id,
          title: title.text,
          originalTitle: item.title,
          url: item.url,
          description: item.description ? description.text : item.description,
          originalDescription: item.description,
          category: category.text,
          originalCategory: item.category?.name ?? "",
          isDemo: item.isDemo,
        };
      }),
    ),
  ]);

  return {
    theme: config.theme,
    menus: config.menus,
    pages: config.pages,
    sections,
    slideshow: slideshowSettings(homeValue),
    website: homeValue.website ?? "https://gbtfinafrica.com",
    social,
    posts: localizedPosts,
    media,
    conversations: localizedConversations,
    links,
    forms: config.forms,
  };
}

publicRouter.get("/home", optionalAuth, translated((req, lang) => buildHome(req.auth, lang)));

publicRouter.get("/announcements/popup", optionalAuth, translated((req, lang) => popupAnnouncements(req.auth, lang)));

publicRouter.post("/announcements/:id/seen", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    await markAnnouncementSeen(req.auth!.sub, String(req.params.id));
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

publicRouter.get("/posts/mine", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const posts = await prisma.announcement.findMany({
      where: { createdById: req.auth!.sub, archivedAt: null },
      orderBy: { updatedAt: "desc" },
      take: 40,
    });
    const lang = req.query.lang ? normalizeLanguage(String(req.query.lang)) : "";
    const result = await withTranslationBudget(() =>
      Promise.all(
        posts.map(async (post) => ({
        id: post.id,
        title: post.title,
        body: post.body,
        contentType: post.contentType,
        status: post.status,
        reviewNote: lang && post.reviewNote ? (await translateShared("Notification", post.reviewNote, "auto", lang)).text : post.reviewNote,
        featuredImages: postImageIds(post),
        createdAt: post.createdAt,
        })),
      ),
    );
    res.json({ posts: result.value, translationPending: result.pending > 0 });
  } catch (error) {
    next(error);
  }
});

publicRouter.post("/posts", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().trim().min(3).max(180),
        body: z.string().trim().min(10).max(8000),
        contentType: z.enum(["ANNOUNCEMENT", "NEWS", "POST", "ARTICLE", "VIDEO", "MESSAGE", "LIVESTREAM"]),
        category: z.string().trim().max(80).optional(),
        imageIds: z.array(z.string().uuid()).min(1).max(8),
        language: z.string().max(8).optional(),
      })
      .parse(req.body);
    const author = await prisma.user.findUnique({ where: { id: req.auth!.sub }, include: { profile: true } });
    const originalLanguage = await detectLanguageSoon(`${body.title}\n${body.body}`, normalizeLanguage(body.language ?? author?.preferredLanguage));
    const post = await prisma.announcement.create({
      data: {
        title: body.title,
        body: body.body,
        contentType: body.contentType,
        category: body.category,
        authorName: author?.profile ? `${author.profile.firstName} ${author.profile.lastName}` : author?.email,
        featuredImageId: body.imageIds[0],
        mediaJson: { imageIds: body.imageIds },
        homeSection: homeSectionFor(body.contentType),
        createdById: req.auth!.sub,
        status: "PENDING_REVIEW",
        published: false,
        visibility: "PUBLIC",
        originalLanguage,
      },
    });
    await prisma.uploadedFile.updateMany({
      where: { id: { in: body.imageIds }, uploadedById: req.auth!.sub },
      data: { visibility: "REGISTERED", category: "Post images" },
    });
    const reviewers = await prisma.user.findMany({
      where: {
        deletedAt: null,
        status: "ACTIVE",
        OR: [
          { roles: { some: { role: { code: "super_administrator" } } } },
          { permissions: { some: { permission: { code: "posts.approve" } } } },
          { roles: { some: { role: { permissions: { some: { permission: { code: "posts.approve" } } } } } } },
        ],
      },
    });
    await Promise.all(
      reviewers.map((user) =>
        notifyUser({
          userId: user.id,
          category: "posts",
          copyKey: "post.submitted",
          vars: { title: post.title },
          entityType: "Announcement",
          entityId: post.id,
        }),
      ),
    );
    res.status(201).json({ post });
  } catch (error) {
    next(error);
  }
});

// Unpublished posts open only for their author and for reviewers.
async function postAccess(post: { status: string; visibility: string; archivedAt: Date | null; createdById: string | null } | null, req: AuthedRequest) {
  if (!post || post.archivedAt) return null;
  const live = post.status === "PUBLISHED" && canSee(post.visibility, req);
  const mine = Boolean(req.auth && post.createdById === req.auth.sub);
  const reviewer = !live && (await canReviewPosts(req.auth));
  return live || mine || reviewer ? { live, reviewer } : null;
}

// Images of an unpublished post are private, and image views send no sign-in header.
async function privatePostImages(post: { id: string; createdById: string | null; featuredImageId: string | null; mediaJson: unknown }) {
  const ids = postImageIds(post);
  const files = await prisma.uploadedFile.findMany({
    where: { id: { in: ids }, mimeType: { startsWith: "image/" }, OR: [{ visibility: "PUBLIC" }, ...(post.createdById ? [{ uploadedById: post.createdById }] : [])] },
    select: { id: true },
  });
  return ids.filter((id) => files.some((file) => file.id === id)).map((id) => ({ id, path: signFileLink(`/public/posts/${post.id}/images/${id}`) }));
}

publicRouter.get("/posts/:id/images/:fileId", async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const fileId = String(req.params.fileId);
    if (!validFileLink(`/public/posts/${id}/images/${fileId}`, req.query.expires, req.query.sig)) {
      throw new AppError(403, "FORBIDDEN", "This photo link has expired. Open the post again.");
    }
    const file = await inWorld(isDemoId(fileId), async () => await prisma.uploadedFile.findUnique({ where: { id: fileId } }));
    if (!file) throw new AppError(404, "NOT_FOUND", "File not found.");
    await streamStoredFile(res, file.storageKey, file.mimeType, file.originalName);
  } catch (error) {
    next(error);
  }
});

publicRouter.post("/posts/:id/review", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ decision: z.enum(["APPROVED", "REJECTED"]), note: z.string().trim().max(500).optional() }).parse(req.body);
    const post = await reviewPostInApp(req.auth!, String(req.params.id), body.decision, body.note);
    if (!inDemoWorld()) scheduleTranslationSweep();
    res.json({ id: post.id, status: post.status });
  } catch (error) {
    next(error);
  }
});

publicRouter.get(
  "/posts/:id",
  optionalAuth,
  translated(async (req, lang) => {
    const post = await prisma.announcement.findUnique({ where: { id: String(req.params.id) } });
    const access = await postAccess(post, req);
    if (!post || !access) {
      throw new AppError(404, "NOT_FOUND", "This published page is not available.");
    }
    const [title, body, category] = await Promise.all([
      localize("Announcement", post.id, "title", post.title, post.originalLanguage, lang),
      localize("Announcement", post.id, "body", post.body, post.originalLanguage, lang),
      localize("Announcement", post.id, "category", post.category, post.originalLanguage, lang),
    ]);
    const review = access.live
      ? null
      : {
          status: post.status,
          submittedAt: post.createdAt,
          note: post.reviewNote ? (await translateShared("Notification", post.reviewNote, "auto", lang)).text : "",
          canReview: access.reviewer && reviewableInApp(post),
          images: await privatePostImages(post),
        };
    return {
      post: {
        id: post.id,
        review,
        title: title.text,
        body: body.text,
        originalTitle: post.title,
        originalBody: post.body,
        contentType: post.contentType,
        category: post.category ? category.text : post.category,
        originalCategory: post.category,
        authorName: post.authorName,
        priority: post.priority,
        publishedAt: post.publishedAt,
        featuredImageId: post.featuredImageId,
        featuredImages: postImageIds(post),
        mediaJson: post.mediaJson,
        homeSection: post.homeSection,
        isDemo: post.isDemo,
      },
    };
  }),
);

publicRouter.get(
  "/conversations/:id",
  optionalAuth,
  translated(async (req, lang) => {
    const conversation = await prisma.conversation.findUnique({
      where: { id: String(req.params.id) },
      include: { posts: { orderBy: { createdAt: "asc" } } },
    });
    if (!conversation || !canSee(conversation.visibility, req)) throw new AppError(404, "NOT_FOUND", "Conversation not found.");
    const [title, body, posts] = await Promise.all([
      localize("Conversation", conversation.id, "title", conversation.title, conversation.originalLanguage, lang),
      localize("Conversation", conversation.id, "body", conversation.body, conversation.originalLanguage, lang),
      Promise.all(conversation.posts.filter((post) => canSee(post.visibility, req)).map((post) => localizePost(post, lang))),
    ]);
    return {
      conversation: { ...conversation, title: title.text, originalTitle: conversation.title, body: conversation.body ? body.text : conversation.body, originalBody: conversation.body, posts },
    };
  }),
);

export async function buildEvents(lang: string) {
  const events = await prisma.event.findMany({
    where: { deletedAt: null, published: true },
    orderBy: [{ startsAt: "asc" }, { createdAt: "desc" }],
    take: 40,
  });
  return {
    events: await Promise.all(
      events.map(async (event) => {
        const location = event.locationJson && typeof event.locationJson === "object" ? (event.locationJson as { location?: string; city?: string; country?: string }) : {};
        const [eventType, title, note] = await Promise.all([
          event.eventType ? translateShared("EventType", event.eventType, "en", lang) : { text: event.eventType },
          event.title ? localize("Event", event.id, "title", event.title, "auto", lang) : null,
          localize("Event", event.id, "note", event.note, "auto", lang),
        ]);
        return {
          id: event.id,
          title: title?.text ?? (eventType.text || (await translateShared("UiString", "GBTF event", "en", lang)).text),
          originalTitle: event.title,
          eventType: eventType.text,
          originalEventType: event.eventType,
          startsAt: event.startsAt,
          endsAt: event.endsAt,
          location: [location.location, location.city, location.country].filter(Boolean).join(", "),
          note: event.note ? note.text : event.note,
          originalNote: event.note,
          imageFileId: event.imageFileId,
        };
      }),
    ),
  };
}

publicRouter.get("/events", optionalAuth, translated((_req, lang) => buildEvents(lang)));

publicRouter.post("/conversations/:id/posts", optionalAuth, async (req: AuthedRequest, res, next) => {
  try {
    if (inDemoWorld()) throw new AppError(403, "FORBIDDEN", "Demo accounts cannot post in public conversations.");
    const body = z.object({ body: z.string().trim().min(1).max(4000), authorName: z.string().trim().max(120).optional(), language: z.string().max(8).optional() }).parse(req.body);
    const conversation = await prisma.conversation.findUnique({ where: { id: String(req.params.id) } });
    if (!conversation || !canSee(conversation.visibility, req)) throw new AppError(404, "NOT_FOUND", "Conversation not found.");
    if (!req.auth && conversation.visibility !== "PUBLIC") throw new AppError(401, "UNAUTHENTICATED", "Sign in is required.");
    const post = await prisma.conversationPost.create({
      data: {
        conversationId: conversation.id,
        userId: req.auth?.sub,
        authorName: body.authorName || req.auth?.email || "Visitor",
        body: body.body,
        originalLanguage: await detectLanguageSoon(body.body, normalizeLanguage(body.language)),
      },
    });
    queueEntityTranslations("ConversationPost", post.id, { body: post.body }, post.originalLanguage).catch(() => undefined);
    res.status(201).json({ post });
  } catch (error) {
    next(error);
  }
});
