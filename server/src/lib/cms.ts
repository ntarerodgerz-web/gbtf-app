import { Prisma } from "@prisma/client";
import { inDemoWorld, inWorld, prisma } from "./prisma.js";
import { ensureLanguages, normalizeLanguage } from "./languages.js";
import { localize } from "./translate.js";

export function slideshowSettings(home: unknown) {
  const saved = ((home ?? {}) as { slideshow?: { effect?: string; seconds?: number } }).slideshow ?? {};
  const seconds = Number(saved.seconds);
  return { effect: saved.effect === "fade" ? "fade" : "slide", seconds: Number.isFinite(seconds) && seconds > 0 ? Math.min(30, Math.max(2, Math.round(seconds))) : 4 };
}

export function canSeeVisibility(
  visibility: string | null | undefined,
  auth?: { roles: string[]; permissions: string[] } | null,
) {
  const value = visibility || "PUBLIC";
  if (value === "PUBLIC") return true;
  if (!auth) return false;
  if (value === "REGISTERED") return true;
  if (inDemoWorld()) return false;
  if (value === "ADMIN") {
    return auth.roles.includes("super_administrator") || auth.permissions.includes("platform.manage");
  }
  return auth.roles.includes("super_administrator");
}

export const defaultTheme = {
  organizationName: "Global Baptist Training Foundation",
  appName: "GBTF App",
  tagline: "Taking Biblical Education to Nationals",
  logoFileId: null as string | null,
  colors: {
    primary: "#9111FF",
    gold: "#FDC200",
    background: "#F7F4FB",
    text: "#1F1630",
    muted: "#6B6280",
    white: "#FFFFFF",
  },
  fonts: {
    family: "System",
    headingSize: 26,
    bodySize: 15,
    headingWeight: "700",
  },
  layout: {
    cardRadius: 16,
    cardPadding: 18,
    buttonRadius: 12,
  },
  hidden: [] as string[],
};

const defaultPages = [
  { slug: "home", title: "Home", kind: "NATIVE", nativeRoute: "/(tabs)", summary: "GBTF home screen." },
  { slug: "trainer-info", title: "GBTF Trainer info", kind: "NATIVE", nativeRoute: "/trainer-form", jotformUrl: "https://app.jotform.com/242156829331558/page/24" },
  { slug: "create-post", title: "Create a post", kind: "EXTERNAL", nativeRoute: "/pages/create-post", jotformUrl: "https://app.jotform.com/242156829331558/page/53" },
  { slug: "travel-funds", title: "Trainers travel funds request form", kind: "NATIVE", nativeRoute: "/travel-form", jotformUrl: "https://app.jotform.com/242156829331558/page/58" },
  { slug: "payment-initiation", title: "GBTF Payment Initiation Form", kind: "NATIVE", nativeRoute: "/payment-list", jotformUrl: "https://form.jotform.com/263626110122039" },
  { slug: "calendar", title: "GBTF Calendar", kind: "NATIVE", nativeRoute: "/calendar-form", jotformUrl: "https://app.jotform.com/242156829331558/page/39" },
  { slug: "reports", title: "GBTF Reports", kind: "NATIVE", nativeRoute: "/reports", jotformUrl: "https://app.jotform.com/242156829331558/page/30" },
  { slug: "phone-beneficiary", title: "GBTF Phone Beneficiary Log Form", kind: "NATIVE", nativeRoute: "/beneficiary-form", jotformUrl: "https://app.jotform.com/242156829331558/page/57" },
  { slug: "statement-of-faith", title: "GBTF Statement of Faith", kind: "NATIVE", nativeRoute: "/faith-form", jotformUrl: "https://app.jotform.com/242156829331558/page/52" },
  { slug: "africa-website", title: "Africa Website", kind: "EXTERNAL", nativeRoute: "/pages/africa-website", jotformUrl: "https://app.jotform.com/242156829331558/page/37" },
  { slug: "associates-contract", title: "Associates Contract", kind: "NATIVE", nativeRoute: "/contract-form?kind=ASSOCIATE_CONTRACT", jotformUrl: "https://app.jotform.com/242156829331558/page/61" },
  { slug: "faq", title: "FAQ", kind: "NATIVE", nativeRoute: "/pages/faq", jotformUrl: "https://app.jotform.com/242156829331558/page/40" },
  { slug: "contracts", title: "Contracts", kind: "NATIVE", nativeRoute: "/pages/contracts", jotformUrl: "https://app.jotform.com/242156829331558/page/67" },
  { slug: "resources", title: "Resources", kind: "NATIVE", nativeRoute: "/(tabs)/resources", jotformUrl: "https://app.jotform.com/242156829331558/page/173" },
];

const defaultMenus = {
  bottom: [
    { label: "Home", icon: "home", href: "/(tabs)" },
    { label: "Reports", icon: "document-text", href: "/(tabs)/reports" },
    { label: "Resources", icon: "folder", href: "/(tabs)/resources" },
    { label: "Profile", icon: "person", href: "/(tabs)/profile" },
  ],
  home: [
    { label: "Submit Report", icon: "document-text", href: "/reports" },
    { label: "Trainer's Details", icon: "people", href: "/trainer-form" },
    { label: "Requests", icon: "airplane", href: "/travel-form" },
    { label: "Doctrinal Stand", icon: "book", href: "/faith-form" },
  ],
  pages: [
    { label: "GBTF Trainer info", icon: "people", href: "/trainer-form" },
    { label: "Create a post", icon: "create", href: "/pages/create-post" },
    { label: "Trainers travel funds request form", icon: "airplane", href: "/travel-form" },
    { label: "GBTF Payment Initiation Form", icon: "card", href: "/payment-list" },
    { label: "GBTF Calendar", icon: "calendar", href: "/calendar-form" },
    { label: "GBTF Reports", icon: "document-text", href: "/reports" },
    { label: "GBTF Phone Beneficiary Log Form", icon: "call", href: "/beneficiary-form" },
    { label: "GBTF Statement of Faith", icon: "book", href: "/faith-form" },
    { label: "Africa Website", icon: "globe", href: "/pages/africa-website" },
    { label: "Associates Contract", icon: "document", href: "/contract-form?kind=ASSOCIATE_CONTRACT" },
    { label: "FAQ", icon: "help-circle", href: "/pages/faq" },
    { label: "Contracts", icon: "reader", href: "/pages/contracts" },
  ],
};

let cmsReady: Promise<void> | null = null;

export async function ensureCmsDefaults() {
  if (!cmsReady) {
    cmsReady = inWorld(false, ensureCmsDefaultsUncached).catch((error) => {
      cmsReady = null;
      throw error;
    });
  }
  return cmsReady;
}

async function ensureCmsDefaultsUncached() {
  await ensureLanguages();
  const theme = await prisma.systemSetting.findUnique({ where: { key: "app.theme" } });
  if (!theme) {
    await prisma.systemSetting.create({
      data: { key: "app.theme", value: { draft: defaultTheme, published: defaultTheme } },
    });
  }

  for (const [index, page] of defaultPages.entries()) {
    const existing = await prisma.appPage.findUnique({ where: { slug: page.slug } });
    if (existing) continue;
    const blocks = page.summary ? [{ id: `${page.slug}-intro`, type: "paragraph", text: page.summary }] : [];
    await prisma.appPage.create({
      data: {
        slug: page.slug,
        title: page.title,
        summary: page.summary,
        kind: page.kind,
        nativeRoute: page.nativeRoute,
        jotformUrl: page.jotformUrl,
        sortOrder: index,
        status: "PUBLISHED",
        draftBlocks: blocks as Prisma.InputJsonValue,
        publishedBlocks: blocks as Prisma.InputJsonValue,
        publishedAt: new Date(),
      },
    });
  }

  for (const [code, items] of Object.entries(defaultMenus)) {
    const menu = await prisma.appMenu.upsert({
      where: { code },
      update: {},
      create: { code, title: code === "bottom" ? "Bottom navigation" : code === "home" ? "Home cards" : "All pages" },
    });
    const existingItems = await prisma.appMenuItem.findMany({ where: { menuId: menu.id } });
    if (!existingItems.length) {
      await prisma.appMenuItem.createMany({
        data: items.map((item, index) => ({
          menuId: menu.id,
          label: item.label,
          icon: item.icon,
          href: item.href,
          sortOrder: index,
          visible: true,
        })),
      });
      continue;
    }
    for (const [index, item] of items.entries()) {
      if (existingItems.some((saved) => saved.href === item.href)) continue;
      await prisma.appMenuItem.create({
        data: {
          menuId: menu.id,
          label: item.label,
          icon: item.icon,
          href: item.href,
          sortOrder: index,
          visible: true,
        },
      });
    }
  }
}

export async function publishDueContent() {
  const now = new Date();
  const duePages = await prisma.appPage.findMany({
    where: { status: "SCHEDULED", scheduledAt: { lte: now }, archivedAt: null },
  });
  for (const page of duePages) {
    await prisma.appPage.update({
      where: { id: page.id },
      data: {
        status: "PUBLISHED",
        publishedBlocks: page.draftBlocks as Prisma.InputJsonValue,
        publishedAt: now,
        scheduledAt: null,
      },
    });
  }
  const duePosts = await prisma.announcement.findMany({
    where: { status: "SCHEDULED", scheduledAt: { lte: now }, archivedAt: null },
  });
  for (const post of duePosts) {
    const live = await prisma.announcement.update({
      where: { id: post.id },
      data: { status: "PUBLISHED", published: true, publishedAt: now, scheduledAt: null },
    });
    const { publishPostImages } = await import("./postReview.js");
    const { broadcastAnnouncement } = await import("./announcements.js");
    await publishPostImages(live);
    await broadcastAnnouncement(live);
  }
}

const localizeText = localize;

export async function localizeFormFields(form: { id: string; fields: unknown; originalLanguage: string }, lang: string) {
  const fields = Array.isArray(form.fields) ? form.fields : [];
  return Promise.all(
    fields.map(async (field, index) => {
      const item = field as { key?: string; label?: string; type?: string; required?: boolean; options?: string[] };
      const key = "field." + (item.key || index);
      const [label, options] = await Promise.all([
        localize("FormDefinition", form.id, key + ".label", item.label, form.originalLanguage, lang),
        Array.isArray(item.options)
          ? Promise.all(item.options.map(async (option, at) => (typeof option === "string" ? (await localize("FormDefinition", form.id, key + ".option." + at, option, form.originalLanguage, lang)).text : option)))
          : item.options,
      ]);
      return { ...item, label: item.label ? label.text : item.label, options, originalOptions: item.options, originalLabel: item.label };
    }),
  );
}

export async function publishedAppConfig(auth?: { roles: string[]; permissions: string[] } | null, language = "en") {
  const lang = normalizeLanguage(language);
  await ensureCmsDefaults();
  await inWorld(false, publishDueContent);
  const [theme, pages, menus, announcements, forms, home] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { key: "app.theme" } }),
    prisma.appPage.findMany({
      where: { status: "PUBLISHED", visible: true, archivedAt: null },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.appMenu.findMany({ include: { items: { orderBy: { sortOrder: "asc" } } } }),
    prisma.announcement.findMany({
      where: { published: true, archivedAt: null, status: "PUBLISHED" },
      orderBy: { publishedAt: "desc" },
      take: 8,
    }),
    prisma.formDefinition.findMany({
      where: { status: "PUBLISHED", visible: true, archivedAt: null },
      orderBy: { title: "asc" },
    }),
    prisma.systemSetting.findUnique({ where: { key: "app.home" } }),
  ]);
  const themeValue = (theme?.value ?? {}) as { published?: typeof defaultTheme };
  const publishedTheme = themeValue.published ?? defaultTheme;
  const tagline = await localizeText("Theme", "app", "tagline", publishedTheme.tagline, "en", lang);
  const visiblePages = pages.filter((page) => canSeeVisibility(page.visibility, auth));
  const localizedPages = await Promise.all(
    visiblePages.map(async (page) => {
      const title = await localizeText("AppPage", page.id, "title", page.title, page.originalLanguage, lang);
      const summary = await localizeText("AppPage", page.id, "summary", page.summary, page.originalLanguage, lang);
      const blocks = Array.isArray(page.publishedBlocks) ? page.publishedBlocks : [];
      const localizedBlocks = await Promise.all(
        blocks.map(async (block, index) => {
          const item = block as { id?: string; type?: string; text?: string; url?: string };
          if (!item.text) return { ...item, originalText: item.text };
          const translated = await localizeText("AppPage", page.id, `block.${item.id || index}`, item.text, page.originalLanguage, lang);
          return { ...item, text: translated.text, originalText: item.text };
        }),
      );
      return {
        slug: page.slug,
        title: title.text,
        originalTitle: page.title,
        summary: summary.text,
        originalSummary: page.summary,
        kind: page.kind,
        nativeRoute: page.nativeRoute,
        jotformUrl: page.jotformUrl,
        visibility: page.visibility,
        originalLanguage: page.originalLanguage,
        blocks: localizedBlocks,
      };
    }),
  );
  const localizedMenus = Object.fromEntries(
    await Promise.all(
      menus.map(async (menu) => [
        menu.code,
        await Promise.all(
          menu.items.filter((item) => item.visible).map(async (item) => {
            const label = await localizeText("AppMenuItem", item.id, "label", item.label, "en", lang);
            return {
              id: item.id,
              parentId: item.parentId,
              label: label.text,
              originalLabel: item.label,
              icon: item.icon,
              href: item.href,
            };
          }),
        ),
      ]),
    ),
  );
  return {
    slideshow: slideshowSettings(home?.value),
    theme: { ...publishedTheme, tagline: tagline.text, originalTagline: publishedTheme.tagline },
    pages: localizedPages,
    menus: localizedMenus,
    announcements: await Promise.all(
      announcements.filter((item) => canSeeVisibility(item.visibility, auth)).map(async (item) => {
        const title = await localizeText("Announcement", item.id, "title", item.title, item.originalLanguage, lang);
        const body = await localizeText("Announcement", item.id, "body", item.body, item.originalLanguage, lang);
        return {
          id: item.id,
          title: title.text,
          body: body.text,
          originalTitle: item.title,
          originalBody: item.body,
          contentType: item.contentType,
          featuredImageId: item.featuredImageId,
          publishedAt: item.publishedAt,
          visibility: item.visibility,
          originalLanguage: item.originalLanguage,
        };
      }),
    ),
    forms: await Promise.all(
      forms
        .filter((form) => form.publicSubmit || canSeeVisibility(form.visibility, auth))
        .map(async (form) => {
          const title = await localizeText("FormDefinition", form.id, "title", form.title, form.originalLanguage, lang);
          const description = await localizeText("FormDefinition", form.id, "description", form.description, form.originalLanguage, lang);
          return {
            slug: form.slug,
            title: title.text,
            originalTitle: form.title,
            description: description.text,
            originalDescription: form.description,
            fields: await localizeFormFields(form, lang),
            visibility: form.visibility,
            publicSubmit: form.publicSubmit,
            originalLanguage: form.originalLanguage,
          };
        }),
    ),
  };
}
