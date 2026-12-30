export function youtubeIdFromMedia(media: unknown): string | null {
  if (!media || typeof media !== "object") return null;
  const value = media as { youtubeId?: unknown; youtubeUrl?: unknown; url?: unknown };
  if (typeof value.youtubeId === "string" && /^[\w-]{11}$/.test(value.youtubeId)) return value.youtubeId;
  const url = typeof value.youtubeUrl === "string" ? value.youtubeUrl : typeof value.url === "string" ? value.url : "";
  const match = url.match(/(?:youtu\.be\/|v=|embed\/)([\w-]{11})/);
  return match?.[1] ?? null;
}

export function youtubeEmbedUrl(id: string) {
  return `https://www.youtube.com/embed/${id}?playsinline=1&rel=0`;
}
