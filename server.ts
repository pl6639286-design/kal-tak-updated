import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
    const payload = (await response.json()) as {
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

    res.json({
      articles: [],
      provider: "fallback",
    } satisfies NewsResponseDto);
  });

  if (process.env.NODE_ENV === "production") {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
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
