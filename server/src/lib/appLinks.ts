import { config } from "../config.js";
import { prisma } from "./prisma.js";

// The name and links added to everything people share from the app.
export type AppLinks = { name: string; web: string; playStore: string };

const LISTING = "https://play.google.com/store/apps/details?id=com.gbtf.app";
const HOUR = 60 * 60 * 1000;

let listed = false;
let checkedAt = 0;
let checking: Promise<void> | null = null;

// Google Play answers 404 while a listing is unpublished or in closed testing.
function checkListing() {
  if (checking) return checking;
  if (checkedAt && Date.now() - checkedAt < HOUR) return Promise.resolve();
  checking = (async () => {
    try {
      const response = await fetch(`${LISTING}&hl=en&gl=UG`, { signal: AbortSignal.timeout(5000), headers: { "user-agent": "Mozilla/5.0" } });
      await response.body?.cancel().catch(() => undefined);
      if (response.status === 200) listed = true;
      else if (response.status === 404) listed = false;
      checkedAt = response.status === 200 || response.status === 404 ? Date.now() : Date.now() - HOUR + 10 * 60 * 1000;
    } catch {
      checkedAt = Date.now() - HOUR + 10 * 60 * 1000;
    } finally {
      checking = null;
    }
  })();
  return checking;
}

export function cleanPlayStoreUrl(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && url.hostname === "play.google.com" ? url.toString() : "";
  } catch {
    return "";
  }
}

export function webAppUrl() {
  return config.appPublicUrl.replace(/\/+$/, "");
}

export async function appLinks(): Promise<AppLinks> {
  const rows = await prisma.systemSetting.findMany({ where: { key: { in: ["app.theme", "app.home"] } } }).catch(() => []);
  const value = (key: string) => (rows.find((row) => row.key === key)?.value ?? {}) as { published?: { appName?: unknown }; playStoreUrl?: unknown };
  const saved = cleanPlayStoreUrl(value("app.home").playStoreUrl);
  if (!saved) {
    const first = !checkedAt;
    const job = checkListing();
    // Only the first caller after a restart waits, and briefly.
    if (first) await Promise.race([job, new Promise((resolve) => setTimeout(resolve, 1500).unref())]);
  }
  const name = value("app.theme").published?.appName;
  return { name: (typeof name === "string" && name.trim()) || "GBTF App", web: webAppUrl(), playStore: saved || (listed ? LISTING : "") };
}

export function shareFooter(links: AppLinks) {
  return [
    `Shared from ${links.name}`,
    ...(links.playStore ? [`Download on Google Play: ${links.playStore}`] : []),
    `Open online: ${links.web}`,
  ].join("\n");
}

// One short link for documents. /get-app sends Android phones to Google Play when the listing is public.
export function documentLink(links: AppLinks) {
  return links.playStore ? `${links.web}/get-app` : links.web;
}

export function appTarget(links: AppLinks, userAgent: string) {
  return links.playStore && /android/i.test(userAgent) ? links.playStore : "/";
}

// Prints the app name and a tappable link in the bottom margin of every page. Needs bufferPages.
export function stampAppLink(doc: PDFKit.PDFDocument, links: AppLinks, clean: (text: string) => string) {
  const link = documentLink(links);
  const text = `${clean(links.name)}  |  ${link}`;
  const { start, count } = doc.bufferedPageRange();
  for (let page = start; page < start + count; page++) {
    doc.switchToPage(page);
    doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(9).fillColor("#6B6280");
    const width = doc.widthOfString(text);
    const x = (doc.page.width - width) / 2;
    const y = doc.page.height - 30;
    doc.text(text, x, y, { lineBreak: false });
    doc.link(x, y - 2, width, 14, link);
  }
}
