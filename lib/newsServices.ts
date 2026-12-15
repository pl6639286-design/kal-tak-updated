export type NewsArticleDto = {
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

export type NewsResponseDto = {
  articles: NewsArticleDto[];
  provider: "gnews" | "newsapi" | "rss" | "fallback";
};

export type YoutubeVideoItem = {
  videoId: string;
  title: string;
  publishedAt: string;
  thumbnail: string;
};

export type YoutubeLivePayload = {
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

export type CnaFeedItemDto = {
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

export type CnaArticlePayload = {
  title: string;
  description: string;
  image: string;
  publishedAt: string;
  sourceName: string;
  sourceUrl: string;
  paragraphs: string[];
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

const YOUTUBE_CHANNEL_ID = "UC609W4TeLiKtv8oLsratzXw";
const YOUTUBE_CHANNEL_URL = "https://youtube.com/@metrixgaming-br?si=3l_pdnwMedI03u1e";
const CNA_RSS_URL = "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml";

const newsCache = new Map<string, { expiresAt: number; payload: NewsResponseDto }>();
let gnewsCooldownUntil = 0;

let youtubeLiveCache: { expiresAt: number; payload: YoutubeLivePayload } | null = null;
let cnaFeedCache: { expiresAt: number; items: CnaFeedItemDto[] } | null = null;
const cnaArticleCache = new Map<string, { expiresAt: number; payload: CnaArticlePayload }>();

export function safeHttpUrl(raw: unknown): string {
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

export function sanitizeText(raw: unknown, maxLen: number): string {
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

function decodeEntities(raw: string): string {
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
}

function stripTags(raw: string): string {
  return decodeEntities(raw).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function extractTag(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = block.match(regex);
  return match ? stripTags(match[1]) : "";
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

async function fetchFromGoogleNewsRss(
  lang: "en" | "hi",
  category: string,
  searchQuery: string
): Promise<NewsArticleDto[]> {
  const localeParams = lang === "hi" ? "hl=hi&gl=IN&ceid=IN:hi" : "hl=en-IN&gl=IN&ceid=IN:en";
  let rssUrl = `https://news.google.com/rss?${localeParams}`;

  if (searchQuery) {
    rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(searchQuery)}&${localeParams}`;
  } else {
    const topicMap: Record<string, { en: string; hi: string }> = {
      "All News": { en: "India latest news", hi: "भारत ताजा खबर" },
      India: { en: "India national news", hi: "भारत राष्ट्रीय समाचार" },
      World: { en: "World international news", hi: "दुनिया अंतरराष्ट्रीय समाचार" },
      Politics: { en: "India politics government", hi: "भारत राजनीति संसद" },
      Business: { en: "India business economy markets", hi: "भारत बिजनेस अर्थव्यवस्था शेयर बाजार" },
      Technology: { en: "India technology AI science", hi: "टेक्नोलॉजी विज्ञान एआई" },
      Sports: { en: "India cricket sports", hi: "खेल क्रिकेट भारत" },
    };
    if (category !== "All News") {
      const q = topicMap[category]?.[lang] || category;
      rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&${localeParams}`;
    }
  }

  try {
    const response = await fetch(rssUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; KalTakNews/1.0)" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return [];
    const xml = await response.text();
    const rawItems = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];

    return rawItems
      .slice(0, 12)
      .map((itemXml, index) => {
        const rawTitle = extractTag(itemXml, "title");
        const link = safeHttpUrl(extractTag(itemXml, "link"));
        if (!rawTitle) return null;

        const sourceFromTag = extractTag(itemXml, "source");
        const parts = rawTitle.split(" - ");
        const cleanTitle =
          parts.length > 1 && sourceFromTag && rawTitle.endsWith(sourceFromTag)
            ? parts.slice(0, -1).join(" - ").trim()
            : rawTitle;
        const sourceName = sourceFromTag || (parts.length > 1 ? parts[parts.length - 1] : "Kal Tak Wire");

        const desc = extractTag(itemXml, "description") || cleanTitle;
        const pubDate = extractTag(itemXml, "pubDate");
        const parsedDate = pubDate ? Date.parse(pubDate) : Number.NaN;
        const publishedAt = Number.isNaN(parsedDate)
          ? new Date().toISOString()
          : new Date(parsedDate).toISOString();

        return {
          id: `rss-${lang}-${category.replace(/\s+/g, "")}-${index}-${Date.now()}`,
          category: category === "All News" ? "India" : category,
          title: sanitizeText(cleanTitle, 260),
          description: sanitizeText(desc, 420) || sanitizeText(cleanTitle, 260),
          content: sanitizeText(desc, 1200) || sanitizeText(cleanTitle, 260),
          image: "",
          url: link,
          publishedAt,
          sourceName: sanitizeText(sourceName, 80) || "Kal Tak Wire",
        };
      })
      .filter((item): item is NewsArticleDto => item !== null);
  } catch (err) {
    console.warn("Google News RSS fallback failed:", err instanceof Error ? err.message : err);
    return [];
  }
}

export async function getNewsPayload(
  rawLang: string,
  rawCategory: string,
  rawQuery: string
): Promise<NewsResponseDto> {
  const lang: "en" | "hi" = rawLang === "hi" ? "hi" : "en";
  const category = ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : "All News";
  const q = sanitizeText(rawQuery, 100);
  const cacheKey = `${lang}:${category}:${q.toLowerCase()}`;

  const cached = newsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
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
      return payload;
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
      return payload;
    }
  }

  const rssArticles = await fetchFromGoogleNewsRss(lang, category, q);
  if (rssArticles.length > 0) {
    const payload: NewsResponseDto = {
      articles: rssArticles,
      provider: "rss",
    };
    setCachedNews(cacheKey, payload);
    return payload;
  }

  return {
    articles: [],
    provider: "fallback",
  };
}

export async function getYoutubeLivePayload(): Promise<YoutubeLivePayload> {
  if (youtubeLiveCache && youtubeLiveCache.expiresAt > Date.now()) {
    return youtubeLiveCache.payload;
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

  const payload: YoutubeLivePayload = {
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

  return payload;
}

export async function getCnaFeedPayload(
  requestedSection: string
): Promise<{ status: number; body: Record<string, unknown> }> {
  const sectionFilter = requestedSection.trim() || "All";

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
        return {
          status: 502,
          body: { error: "Unable to load CNA International feed.", items: [] },
        };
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
      sectionFilter === "All"
        ? allItems
        : allItems.filter(
            (item) => item.section.toLowerCase() === sectionFilter.toLowerCase()
          );

    return {
      status: 200,
      body: {
        items: filtered,
        totalCount: allItems.length,
        sourceUrl: "https://www.channelnewsasia.com/international",
      },
    };
  } catch (err) {
    console.warn("CNA feed error:", err instanceof Error ? err.message : err);
    return {
      status: 502,
      body: { error: "CNA International feed temporarily unavailable.", items: [] },
    };
  }
}

export async function getCnaArticlePayload(
  rawUrl: string
): Promise<{ status: number; body: CnaArticlePayload | { error: string } }> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl.trim());
  } catch {
    return { status: 400, body: { error: "Invalid article URL." } };
  }

  const host = parsedUrl.hostname.toLowerCase();
  if (
    parsedUrl.protocol !== "https:" ||
    (host !== "www.channelnewsasia.com" && host !== "channelnewsasia.com") ||
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.port
  ) {
    return {
      status: 403,
      body: { error: "Only channelnewsasia.com HTTPS articles are allowed." },
    };
  }

  const canonicalInput = parsedUrl.toString();
  const cached = cnaArticleCache.get(canonicalInput);
  if (cached && cached.expiresAt > Date.now()) {
    return { status: 200, body: cached.payload };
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
      return { status: 403, body: { error: "Blocked unexpected external redirect." } };
    }

    if (!response.ok) {
      return { status: 502, body: { error: "Failed to load full CNA article." } };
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

    const payload: CnaArticlePayload = {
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

    return { status: 200, body: payload };
  } catch (err) {
    console.warn("CNA article fetch error:", err instanceof Error ? err.message : err);
    return { status: 502, body: { error: "Could not load full article right now." } };
  }
}
