export type Language = "en" | "hi";

export type NewsCategory =
  | "India"
  | "World"
  | "Politics"
  | "Business"
  | "Technology"
  | "Sports";

export const OWNER_ADMIN_EMAIL = "pl6639286@gmail.com";

export const NEWS_CATEGORIES: NewsCategory[] = [
  "India",
  "World",
  "Politics",
  "Business",
  "Technology",
  "Sports",
];

export type ArticleItem = {
  id: string;
  category: string;
  title: string;
  description: string;
  content: string;
  image: string;
  url: string;
  publishedAt: string;
  sourceName: string;
  isEditorial?: boolean;
};

export type AdminArticleDoc = {
  articleId: string;
  category: NewsCategory;
  titleEn: string;
  titleHi: string;
  summaryEn: string;
  summaryHi: string;
  contentEn: string;
  contentHi: string;
  imageUrl?: string;
  sourceName: string;
  published: boolean;
  authorUid: string;
  authorEmail: string;
  createdAt?: unknown;
  updatedAt?: unknown;
};

export type EPaperEditionDoc = {
  epaperId: string;
  titleEn: string;
  titleHi: string;
  editionDate: string;
  pdfUrl: string;
  sourceType: "upload" | "link";
  fileName?: string;
  updatedBy: string;
  updatedAt?: unknown;
};

export type NewsletterSubscriberDoc = {
  subscriberId: string;
  email: string;
  preferredLanguage: "en" | "hi" | "both";
  subscribedAt?: unknown;
};

export function isVerifiedOwner(
  user: { email?: string | null; emailVerified?: boolean } | null | undefined
): boolean {
  return Boolean(
    user &&
      user.emailVerified &&
      typeof user.email === "string" &&
      user.email.toLowerCase() === OWNER_ADMIN_EMAIL
  );
}

export function safeUrlOrRelativePdf(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("/api/epaper/file/") && /^\/api\/epaper\/file\/[a-zA-Z0-9_-]+\.pdf$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : "";
  } catch {
    return "";
  }
}

export function getEmbeddablePdfUrl(rawUrl: string): string {
  const safe = safeUrlOrRelativePdf(rawUrl);
  if (!safe) return "";
  if (safe.startsWith("/api/epaper/file/")) {
    return safe;
  }
  try {
    const parsed = new URL(safe);
    if (parsed.hostname.includes("drive.google.com")) {
      const fileMatch = parsed.pathname.match(/\/file\/d\/([^/]+)/);
      const idParam = parsed.searchParams.get("id");
      const fileId = fileMatch?.[1] || idParam;
      if (fileId) {
        return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
      }
    }
    return safe;
  } catch {
    return safe;
  }
}

export type YoutubeVideoItem = {
  videoId: string;
  title: string;
  publishedAt: string;
  thumbnail: string;
};

export type YouTubeLiveStatus = {
  isLive: boolean;
  liveVideoId: string;
  liveTitle: string;
  channelId: string;
  channelHandle: string;
  channelTitle: string;
  channelUrl: string;
  recentVideos: YoutubeVideoItem[];
  checkedAt: string;
};

export type SiteLiveSettingDoc = {
  settingId: string;
  mode: "auto" | "manual" | "off";
  customYoutubeUrl?: string;
  streamTitle?: string;
  updatedBy: string;
  updatedAt?: unknown;
};

export type CnaFeedItem = {
  id: string;
  title: string;
  description: string;
  url: string;
  image: string;
  category: string;
  section: string;
  publishedAt: string;
  sourceName: string;
};

export type CnaArticleDetail = {
  title: string;
  description: string;
  image: string;
  publishedAt: string;
  sourceName: string;
  sourceUrl: string;
  paragraphs: string[];
};

export function extractYoutubeVideoId(rawInput: string): string {
  const trimmed = (rawInput || "").trim();
  if (!trimmed) return "";
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host === "youtu.be") {
      const id = parsed.pathname.replace(/^\//, "").slice(0, 11);
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : "";
    }
    if (host.includes("youtube.com")) {
      const vParam = parsed.searchParams.get("v");
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;
      const liveMatch = parsed.pathname.match(/\/(?:live|embed|shorts)\/([a-zA-Z0-9_-]{11})/);
      if (liveMatch?.[1]) return liveMatch[1];
    }
    return "";
  } catch {
    return "";
  }
}

