import "dotenv/config";
import crypto from "crypto";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ADMIN_OWNER_EMAIL = "pl6639286@gmail.com";
const EPAPER_UPLOAD_DIR = path.resolve(__dirname, "uploads", "epaper");
const MAX_PDF_BYTES = 15 * 1024 * 1024;

function loadFirebaseApiKey(): string {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, "firebase-applet-config.json"), "utf8");
    const parsed = JSON.parse(raw) as { apiKey?: string };
    return typeof parsed.apiKey === "string" ? parsed.apiKey.trim() : "";
  } catch {
    return "";
  }
}

async function verifyAdminIdToken(
  authHeader: string | undefined
): Promise<{ ok: true; email: string } | { ok: false; status: number; error: string }> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Authentication token required." };
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) {
    return { ok: false, status: 401, error: "Invalid authentication token." };
  }
  const apiKey = loadFirebaseApiKey();
  if (!apiKey) {
    return { ok: false, status: 500, error: "Firebase configuration missing on server." };
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!lookupRes.ok) {
      return { ok: false, status: 401, error: "Invalid or expired Firebase session." };
    }
    const rawLookup = await lookupRes.text();
    let payload: {
      users?: Array<{ email?: string; emailVerified?: boolean; disabled?: boolean }>;
    };
    try {
      payload = JSON.parse(rawLookup) as {
        users?: Array<{ email?: string; emailVerified?: boolean; disabled?: boolean }>;
      };
    } catch {
      return { ok: false, status: 502, error: "Invalid authentication response from Firebase." };
    }
    const account = payload.users?.[0];
    if (!account || account.disabled) {
      return { ok: false, status: 401, error: "User account not found." };
    }
    if (
      !account.emailVerified ||
      typeof account.email !== "string" ||
      account.email.toLowerCase() !== ADMIN_OWNER_EMAIL
    ) {
      return { ok: false, status: 403, error: "Access restricted to verified site owner." };
    }
    return { ok: true, email: account.email.toLowerCase() };
  } catch {
    return { ok: false, status: 502, error: "Unable to verify authentication session." };
  }
}

type NewsArticleDto = {
  id: string;
  category: string;
  title: string;
  description: string;
  content: string;
  image: string;
  url: string;
  publishedAt: string;
  sourceName: string;
};

type NewsResponseDto = {
  articles: NewsArticleDto[];
  provider: "gnews" | "newsapi" | "fallback";
};

const ALLOWED_CATEGORIES = new Set([
  "All News",
  "India",
  "World",
  "Politics",
  "Business",
  "Technology",
  "Sports",
]);

const CACHE_TTL_MS = 5 * 60 * 1000;
const GNEWS_COOLDOWN_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;

const newsCache = new Map<string, { expiresAt: number; payload: NewsResponseDto }>();
let gnewsCooldownUntil = 0;

function safeHttpUrl(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) return "";
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, maxLen);
}

function isQuotaOrRateLimit(status: number, bodyText: string): boolean {
  if (status === 401 || status === 402 || status === 403 || status === 429 || status >= 500) {
    return true;
  }
  const lower = bodyText.toLowerCase();
  return (
    lower.includes("limit") ||
    lower.includes("quota") ||
    lower.includes("too many") ||
    lower.includes("exceeded") ||
    lower.includes("rate")
  );
}

function setCachedNews(key: string, payload: NewsResponseDto) {
  if (newsCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = newsCache.keys().next().value;
    if (firstKey) newsCache.delete(firstKey);
  }
  newsCache.set(key, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    payload,
  });
}

async function fetchFromGNews(
  apiKey: string,
  lang: "en" | "hi",
  category: string,
  searchQuery: string
): Promise<{ ok: true; articles: NewsArticleDto[] } | { ok: false; exhausted: boolean }> {
  const gnewsCategoryMap: Record<string, string> = {
    "All News": "general",
    India: "nation",
    World: "world",
    Business: "business",
    Technology: "technology",
    Sports: "sports",
  };

  let endpoint = "";
  if (searchQuery) {
    endpoint =
      `https://gnews.io/api/v4/search?q=${encodeURIComponent(searchQuery)}` +
      `&lang=${lang}&max=10&apikey=${encodeURIComponent(apiKey)}`;
  } else if (category === "Politics") {
    const topic = lang === "hi" ? "भारत राजनीति" : "India politics";
    endpoint =
      `https://gnews.io/api/v4/search?q=${encodeURIComponent(topic)}` +
      `&lang=${lang}&max=10&apikey=${encodeURIComponent(apiKey)}`;
  } else {
    const mappedCat = gnewsCategoryMap[category] ?? "general";
    const countryParam = category === "World" ? "" : "&country=in";
    endpoint =
      `https://gnews.io/api/v4/top-headlines?category=${mappedCat}` +
      `&lang=${lang}${countryParam}&max=10&apikey=${encodeURIComponent(apiKey)}`;
  }

  try {
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
    const rawText = await response.text();
    if (!response.ok) {
      return { ok: false, exhausted: isQuotaOrRateLimit(response.status, rawText) };
    }

    const parsed = JSON.parse(rawText) as {
      errors?: unknown;
      articles?: Array<{
        id?: string;
        title?: string;
        description?: string;
        content?: string;
        url?: string;
        image?: string;
        publishedAt?: string;
        source?: { name?: string };
      }>;
    };

    if (parsed.errors || !Array.isArray(parsed.articles)) {
      return { ok: false, exhausted: isQuotaOrRateLimit(response.status, rawText) };
    }

    const normalized: NewsArticleDto[] = parsed.articles
      .map((item, idx) => {
        const title = sanitizeText(item.title, 260);
        if (!title) return null;
        return {
          id: sanitizeText(item.id, 64) || `gn-${category}-${idx}-${Date.now()}`,
          category: category === "All News" ? "India" : category,
          title,
          description: sanitizeText(item.description, 420) || title,
          content: sanitizeText(item.content, 1200) || sanitizeText(item.description, 420),
          image: safeHttpUrl(item.image),
          url: safeHttpUrl(item.url),
          publishedAt: sanitizeText(item.publishedAt, 40) || new Date().toISOString(),
          sourceName: sanitizeText(item.source?.name, 80) || "GNews",
        };
      })
      .filter((item): item is NewsArticleDto => item !== null);

    return { ok: true, articles: normalized };
  } catch (err) {
    console.warn("GNews fetch failed:", err instanceof Error ? err.message : err);
    return { ok: false, exhausted: true };
  }
}

async function fetchFromNewsApi(
  apiKey: string,
  lang: "en" | "hi",
  category: string,
  searchQuery: string
): Promise<NewsArticleDto[] | null> {
  const newsApiCategoryMap: Record<string, string> = {
    "All News": "general",
    India: "general",
    World: "general",
    Business: "business",
    Technology: "technology",
    Sports: "sports",
  };

  const buildUrl = (useEverything: boolean): string => {
    if (searchQuery) {
      return (
        `https://newsapi.org/v2/everything?q=${encodeURIComponent(searchQuery)}` +
        `&language=${lang}&sortBy=publishedAt&pageSize=10`
      );
    }
    if (useEverything || lang === "hi" || category === "Politics") {
      const topicMap: Record<string, { en: string; hi: string }> = {
        "All News": { en: "India news", hi: "भारत समाचार" },
        India: { en: "India", hi: "भारत" },
        World: { en: "world news", hi: "दुनिया समाचार" },
        Politics: { en: "India politics", hi: "भारत राजनीति" },
        Business: { en: "India business economy", hi: "बिजनेस अर्थव्यवस्था" },
        Technology: { en: "technology AI India", hi: "टेक्नोलॉजी विज्ञान" },
        Sports: { en: "India cricket sports", hi: "खेल क्रिकेट" },
      };
      const topic = topicMap[category]?.[lang] ?? (lang === "hi" ? "भारत" : "India");
      return (
        `https://newsapi.org/v2/everything?q=${encodeURIComponent(topic)}` +
        `&language=${lang}&sortBy=publishedAt&pageSize=10`
      );
    }
    const mapped = newsApiCategoryMap[category] ?? "general";
    const country = category === "World" ? "us" : "in";
    return `https://newsapi.org/v2/top-headlines?country=${country}&category=${mapped}&pageSize=10`;
  };

  const runFetch = async (endpoint: string) => {
    const response = await fetch(endpoint, {
      headers: {
        "X-Api-Key": apiKey,
        "User-Agent": "KalTakNews/1.0",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    const rawBody = await response.text();
    let payload: {
      status?: string;
      articles?: Array<{
        title?: string;
        description?: string;
        content?: string;
        url?: string;
        urlToImage?: string;
        publishedAt?: string;
        source?: { name?: string };
      }>;
    };
    try {
      payload = JSON.parse(rawBody) as typeof payload;
    } catch {
      return null;
    }
    if (payload.status !== "ok" || !Array.isArray(payload.articles)) return null;
    return payload.articles
      .filter((a) => a.title && a.title !== "[Removed]")
      .map((item, idx) => {
        const title = sanitizeText(item.title, 260);
        return {
          id: `na-${category}-${idx}-${Date.now()}`,
          category: category === "All News" ? "India" : category,
          title,
          description: sanitizeText(item.description, 420) || title,
          content: sanitizeText(item.content, 1200) || sanitizeText(item.description, 420),
          image: safeHttpUrl(item.urlToImage),
          url: safeHttpUrl(item.url),
          publishedAt: sanitizeText(item.publishedAt, 40) || new Date().toISOString(),
          sourceName: sanitizeText(item.source?.name, 80) || "NewsAPI",
        };
      });
  };

  try {
    let articles = await runFetch(buildUrl(false));
    if (articles && articles.length === 0 && !searchQuery) {
      articles = await runFetch(buildUrl(true));
    }
    return articles;
  } catch (err) {
    console.warn("NewsAPI fetch failed:", err instanceof Error ? err.message : err);
    return null;
  }
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);

  app.get("/api/news", async (req, res) => {
    const rawLang = typeof req.query.lang === "string" ? req.query.lang : "en";
    const lang: "en" | "hi" = rawLang === "hi" ? "hi" : "en";

    const rawCategory =
      typeof req.query.category === "string" ? req.query.category : "All News";
    const category = ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : "All News";

    const q = sanitizeText(req.query.q, 100);
    const cacheKey = `${lang}:${category}:${q.toLowerCase()}`;

    const cached = newsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    const gnewsKey = process.env.GNEWS_API_KEY?.trim() || "";
    const newsApiKey = process.env.NEWSAPI_KEY?.trim() || "";

    if (gnewsKey && Date.now() >= gnewsCooldownUntil) {
      const gnewsResult = await fetchFromGNews(gnewsKey, lang, category, q);
      if (gnewsResult.ok && gnewsResult.articles.length > 0) {
        const payload: NewsResponseDto = {
          articles: gnewsResult.articles,
          provider: "gnews",
        };
        setCachedNews(cacheKey, payload);
        res.json(payload);
        return;
      }
      if (!gnewsResult.ok && gnewsResult.exhausted) {
        gnewsCooldownUntil = Date.now() + GNEWS_COOLDOWN_MS;
        console.warn("GNews quota/request limit reached; switching to NewsAPI.org fallback.");
      }
    }

    if (newsApiKey) {
      const newsApiArticles = await fetchFromNewsApi(newsApiKey, lang, category, q);
      if (newsApiArticles && newsApiArticles.length > 0) {
        const payload: NewsResponseDto = {
          articles: newsApiArticles,
          provider: "newsapi",
        };
        setCachedNews(cacheKey, payload);
        res.json(payload);
        return;
      }
    }

    const fallbackPayload: NewsResponseDto = {
      articles: [],
      provider: "fallback",
    };
    res.json(fallbackPayload);
  });

  app.post(
    "/api/admin/epaper-upload",
    express.raw({ type: "application/pdf", limit: "15mb" }),
    async (req, res) => {
      const verification = await verifyAdminIdToken(req.headers.authorization);
      if (!verification.ok) {
        res.status(verification.status).json({ error: verification.error });
        return;
      }

      const fileBuffer = req.body;
      if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length < 8) {
        res.status(400).json({ error: "Please upload a valid PDF file." });
        return;
      }
      if (fileBuffer.length > MAX_PDF_BYTES) {
        res.status(413).json({ error: "PDF exceeds the 15 MB limit." });
        return;
      }
      if (fileBuffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
        res.status(400).json({ error: "Uploaded file is not a valid PDF document." });
        return;
      }

      const rawHeaderName =
        typeof req.headers["x-file-name"] === "string" ? req.headers["x-file-name"] : "epaper.pdf";
      let decodedName = rawHeaderName;
      try {
        decodedName = decodeURIComponent(rawHeaderName);
      } catch {
        decodedName = rawHeaderName;
      }
      const cleanBase = sanitizeText(decodedName.replace(/\.pdf$/i, ""), 80)
        .replace(/[^a-zA-Z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "") || "kal-tak-epaper";
      const safeFileName = `${cleanBase}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.pdf`;

      if (!/^[a-zA-Z0-9_-]+\.pdf$/.test(safeFileName)) {
        res.status(400).json({ error: "Invalid filename." });
        return;
      }

      fs.mkdirSync(EPAPER_UPLOAD_DIR, { recursive: true });
      const targetPath = path.resolve(EPAPER_UPLOAD_DIR, safeFileName);
      if (!targetPath.startsWith(EPAPER_UPLOAD_DIR + path.sep)) {
        res.status(400).json({ error: "Invalid upload destination." });
        return;
      }

      fs.writeFileSync(targetPath, fileBuffer);

      // Keep at most the 10 most recent uploaded PDFs to avoid unbounded container disk growth
      try {
        const existingFiles = fs
          .readdirSync(EPAPER_UPLOAD_DIR)
          .filter((name) => /^[a-zA-Z0-9_-]+\.pdf$/.test(name))
          .map((name) => {
            const full = path.join(EPAPER_UPLOAD_DIR, name);
            return { name, full, mtimeMs: fs.statSync(full).mtimeMs };
          })
          .sort((a, b) => b.mtimeMs - a.mtimeMs);
        for (const stale of existingFiles.slice(10)) {
          fs.unlinkSync(stale.full);
        }
      } catch {
        // Non-fatal cleanup
      }

      res.json({
        pdfUrl: `/api/epaper/file/${safeFileName}`,
        fileName: `${cleanBase}.pdf`,
        sizeBytes: fileBuffer.length,
      });
    }
  );

  app.get("/api/epaper/file/:filename", (req, res) => {
    const filename = typeof req.params.filename === "string" ? req.params.filename : "";
    if (!/^[a-zA-Z0-9_-]+\.pdf$/.test(filename)) {
      res.status(400).json({ error: "Invalid PDF filename." });
      return;
    }
    const targetPath = path.resolve(EPAPER_UPLOAD_DIR, filename);
    if (!targetPath.startsWith(EPAPER_UPLOAD_DIR + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: "E-Paper PDF not found." });
      return;
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.sendFile(targetPath);
  });

  const YOUTUBE_CHANNEL_ID = "UC609W4TeLiKtv8oLsratzXw";
  const YOUTUBE_CHANNEL_URL = "https://youtube.com/@metrixgaming-br?si=3l_pdnwMedI03u1e";
  const CNA_RSS_URL = "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml";

  type YoutubeVideoItem = {
    videoId: string;
    title: string;
    publishedAt: string;
    thumbnail: string;
  };

  type YoutubeLiveCache = {
    expiresAt: number;
    payload: {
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
  };

  let youtubeLiveCache: YoutubeLiveCache | null = null;

  type CnaFeedItemDto = {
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

  let cnaFeedCache: { expiresAt: number; items: CnaFeedItemDto[] } | null = null;
  const cnaArticleCache = new Map<
    string,
    {
      expiresAt: number;
      payload: {
        title: string;
        description: string;
        image: string;
        publishedAt: string;
        sourceName: string;
        sourceUrl: string;
        paragraphs: string[];
      };
    }
  >();

  const decodeEntities = (raw: string): string => {
    return raw
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#0*39;|&apos;/gi, "'")
      .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : "";
      })
      .replace(/&#(\d+);/g, (_, dec: string) => {
        const code = Number.parseInt(dec, 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : "";
      });
  };

  const stripTags = (raw: string): string =>
    decodeEntities(raw).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

  const extractTag = (block: string, tag: string): string => {
    const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
    const match = block.match(regex);
    return match ? stripTags(match[1]) : "";
  };

  app.get("/api/youtube-live", async (_req, res) => {
    if (youtubeLiveCache && youtubeLiveCache.expiresAt > Date.now()) {
      res.json(youtubeLiveCache.payload);
      return;
    }

    let isLive = false;
    let liveVideoId = "";
    let liveTitle = "";
    let channelTitle = "MetrixGaming";
    let recentVideos: YoutubeVideoItem[] = [];

    try {
      const [liveRes, rssRes] = await Promise.allSettled([
        fetch(`https://www.youtube.com/channel/${YOUTUBE_CHANNEL_ID}/live`, {
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; KalTakNews/1.0)",
            "Accept-Language": "en-US,en;q=0.9",
          },
          signal: AbortSignal.timeout(6500),
        }),
        fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${YOUTUBE_CHANNEL_ID}`, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; KalTakNews/1.0)" },
          signal: AbortSignal.timeout(6500),
        }),
      ]);

      if (liveRes.status === "fulfilled" && liveRes.value.ok) {
        const html = await liveRes.value.text();
        const canonicalMatch = html.match(
          /<link\s+rel="canonical"\s+href="https:\/\/www\.youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})"/i
        );
        const liveFlag = /"isLiveNow":true|"isLive":true/i.test(html);
        if (canonicalMatch?.[1] && liveFlag) {
          isLive = true;
          liveVideoId = canonicalMatch[1];
          const metaTitle =
            html.match(/<meta\s+name="title"\s+content="([^"]+)"/i)?.[1] ||
            html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i)?.[1] ||
            "";
          liveTitle = stripTags(metaTitle).slice(0, 180) || "YouTube Live Stream";
        }
      }

      if (rssRes.status === "fulfilled" && rssRes.value.ok) {
        const xml = await rssRes.value.text();
        const feedAuthor = extractTag(xml, "name");
        if (feedAuthor) channelTitle = feedAuthor;
        const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) || [];
        recentVideos = entries
          .slice(0, 6)
          .map((entry) => {
            const vidMatch = entry.match(/<yt:videoId>([a-zA-Z0-9_-]{11})<\/yt:videoId>/i);
            const videoId = vidMatch?.[1] || "";
            if (!videoId) return null;
            return {
              videoId,
              title: extractTag(entry, "title").slice(0, 180) || "Broadcast",
              publishedAt: extractTag(entry, "published") || new Date().toISOString(),
              thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            };
          })
          .filter((item): item is YoutubeVideoItem => item !== null);
      }
    } catch (err) {
      console.warn("YouTube live status check failed:", err instanceof Error ? err.message : err);
    }

    const payload = {
      isLive,
      liveVideoId,
      liveTitle,
      channelId: YOUTUBE_CHANNEL_ID,
      channelHandle: "@metrixgaming-br",
      channelTitle,
      channelUrl: YOUTUBE_CHANNEL_URL,
      recentVideos,
      checkedAt: new Date().toISOString(),
    };

    youtubeLiveCache = {
      expiresAt: Date.now() + 30 * 1000,
      payload,
    };

    res.json(payload);
  });

  app.get("/api/cna/feed", async (req, res) => {
    const requestedSection =
      typeof req.query.section === "string" ? req.query.section.trim() : "All";

    try {
      let allItems: CnaFeedItemDto[] = [];
      if (cnaFeedCache && cnaFeedCache.expiresAt > Date.now()) {
        allItems = cnaFeedCache.items;
      } else {
        const response = await fetch(CNA_RSS_URL, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; KalTakNews/1.0)" },
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) {
          res.status(502).json({ error: "Unable to load CNA International feed.", items: [] });
          return;
        }
        const xml = await response.text();
        const rawItems = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];

        allItems = rawItems
          .map((itemXml, index) => {
            const title = extractTag(itemXml, "title").slice(0, 260);
            const link = safeHttpUrl(extractTag(itemXml, "link"));
            if (!title || !link) return null;

            const description = extractTag(itemXml, "description").slice(0, 500) || title;
            const rawCat = extractTag(itemXml, "category") || "World";
            const pubDate = extractTag(itemXml, "pubDate") || new Date().toISOString();
            const parsedDate = Date.parse(pubDate);
            const publishedAt = Number.isNaN(parsedDate)
              ? new Date().toISOString()
              : new Date(parsedDate).toISOString();

            const thumbMatch = itemXml.match(/<media:thumbnail[^>]*url="([^"]+)"/i);
            const image = safeHttpUrl(thumbMatch?.[1] || "");

            let section = "World";
            const catLower = rawCat.toLowerCase();
            if (catLower.includes("asia") && !catLower.includes("world")) section = "Asia";
            else if (catLower.includes("singapore")) section = "Singapore";
            else if (catLower.includes("business")) section = "Business";
            else if (catLower.includes("sport")) section = "Sport";
            else if (catLower.includes("lifestyle") || catLower.includes("entertainment"))
              section = "Lifestyle";
            else if (catLower.includes("world")) section = "World";

            const guid = extractTag(itemXml, "guid") || link;
            const slugPart = guid.split("/").filter(Boolean).pop() || `item-${index}`;
            const id = `cna-${slugPart.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48)}`;

            return {
              id,
              title,
              description,
              url: link,
              image,
              category: rawCat.split(",")[0].trim() || section,
              section,
              publishedAt,
              sourceName: "CNA International",
            };
          })
          .filter((item): item is CnaFeedItemDto => item !== null);

        cnaFeedCache = {
          expiresAt: Date.now() + 5 * 60 * 1000,
          items: allItems,
        };
      }

      const filtered =
        requestedSection === "All"
          ? allItems
          : allItems.filter(
              (item) => item.section.toLowerCase() === requestedSection.toLowerCase()
            );

      res.json({
        items: filtered,
        totalCount: allItems.length,
        sourceUrl: "https://www.channelnewsasia.com/international",
      });
    } catch (err) {
      console.warn("CNA feed error:", err instanceof Error ? err.message : err);
      res.status(502).json({ error: "CNA International feed temporarily unavailable.", items: [] });
    }
  });

  app.get("/api/cna/article", async (req, res) => {
    const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: "Invalid article URL." });
      return;
    }

    const host = parsedUrl.hostname.toLowerCase();
    if (
      parsedUrl.protocol !== "https:" ||
      (host !== "www.channelnewsasia.com" && host !== "channelnewsasia.com") ||
      parsedUrl.username ||
      parsedUrl.password ||
      parsedUrl.port
    ) {
      res.status(403).json({ error: "Only channelnewsasia.com HTTPS articles are allowed." });
      return;
    }

    const canonicalInput = parsedUrl.toString();
    const cached = cnaArticleCache.get(canonicalInput);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    try {
      const response = await fetch(canonicalInput, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; KalTakNews/1.0)",
          "Accept-Language": "en-US,en;q=0.9",
        },
        signal: AbortSignal.timeout(8500),
      });

      const finalHost = new URL(response.url || canonicalInput).hostname.toLowerCase();
      if (finalHost !== "www.channelnewsasia.com" && finalHost !== "channelnewsasia.com") {
        res.status(403).json({ error: "Blocked unexpected external redirect." });
        return;
      }

      if (!response.ok) {
        res.status(502).json({ error: "Failed to load full CNA article." });
        return;
      }

      const html = await response.text();
      const ogTitle =
        html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i)?.[1] ||
        html.match(/<title>([^<]+)<\/title>/i)?.[1] ||
        "";
      const ogDesc =
        html.match(/<meta\s+(?:property="og:description"|name="description")\s+content="([^"]+)"/i)?.[1] ||
        "";
      const ogImage =
        html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i)?.[1] || "";
      const publishedMeta =
        html.match(/<meta\s+property="article:published_time"\s+content="([^"]+)"/i)?.[1] || "";

      const paragraphMatches = html.match(/<p(?:\s+class="[^"]*")?>[\s\S]*?<\/p>/gi) || [];
      const blockedPhrases = [
        "cookie",
        "accept all",
        "privacy policy",
        "mediacorp",
        "copyright",
        "all rights reserved",
        "get our newsletters",
        "download our app",
        "sign up for our",
      ];

      const paragraphs: string[] = [];
      const seen = new Set<string>();
      for (const pHtml of paragraphMatches) {
        const cleanText = stripTags(pHtml);
        if (cleanText.length < 40) continue;
        const lower = cleanText.toLowerCase();
        if (blockedPhrases.some((phrase) => lower.includes(phrase))) continue;
        if (seen.has(cleanText)) continue;
        seen.add(cleanText);
        paragraphs.push(cleanText);
        if (paragraphs.length >= 25) break;
      }

      const payload = {
        title: stripTags(ogTitle).slice(0, 260),
        description: stripTags(ogDesc).slice(0, 500),
        image: safeHttpUrl(decodeEntities(ogImage)),
        publishedAt: stripTags(publishedMeta) || new Date().toISOString(),
        sourceName: "CNA International",
        sourceUrl: canonicalInput,
        paragraphs,
      };

      if (cnaArticleCache.size >= 50) {
        const firstKey = cnaArticleCache.keys().next().value;
        if (firstKey) cnaArticleCache.delete(firstKey);
      }
      cnaArticleCache.set(canonicalInput, {
        expiresAt: Date.now() + 10 * 60 * 1000,
        payload,
      });

      res.json(payload);
    } catch (err) {
      console.warn("CNA article fetch error:", err instanceof Error ? err.message : err);
      res.status(502).json({ error: "Could not load full article right now." });
    }
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  app.use(
    "/api",
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error("API error:", err instanceof Error ? err.message : err);
      res.status(500).json({ error: "Unexpected server error." });
    }
  );

  if (process.env.NODE_ENV === "production") {
    const distDir = path.resolve(__dirname, "dist");
    const indexHtml = path.join(distDir, "index.html");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(503).send("Build artifacts not found. Run npm run build.");
      }
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`Kal Tak server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
