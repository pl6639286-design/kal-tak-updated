import { useEffect, useMemo, useState } from "react";
import { Analytics } from "@vercel/analytics/react";
import AdminPanel from "./components/AdminPanel";
import AdSlot from "./components/AdSlot";
import CnaInternationalView from "./components/CnaInternationalView";
import EPaperModal from "./components/EPaperModal";
import LoginPage from "./components/LoginPage";
import NewsletterForm from "./components/NewsletterForm";
import WeatherWidget from "./components/WeatherWidget";
import YouTubeLiveSection from "./components/YouTubeLiveSection";
import {
  auth,
  collection,
  db,
  deleteDoc,
  doc,
  getDoc,
  handleFirestoreError,
  limit,
  onAuthStateChanged,
  onSnapshot,
  OperationType,
  query,
  serverTimestamp,
  setDoc,
  type Timestamp,
  where,
  type User,
} from "./firebase";
import {
  isVerifiedOwner,
  type AdminArticleDoc,
  type ArticleItem,
  type CnaArticleDetail,
  type CnaFeedItem,
  type EPaperEditionDoc,
  type Language,
  type SiteLiveSettingDoc,
  type YouTubeLiveStatus,
} from "./types/editorial";
import { safeFetchJson } from "./utils/http";

type ViewMode = "home" | "login" | "admin" | "live" | "cna";

function toIsoDate(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (typeof (value as Timestamp)?.toDate === "function") {
    return (value as Timestamp).toDate().toISOString();
  }
  if (typeof value === "string") return value;
  return new Date().toISOString();
}

type FallbackArticle = {
  id: string;
  category: string;
  timeOffsetMin: number;
  sourceName: string;
  title: { en: string; hi: string };
  summary: { en: string; hi: string };
};

const fallbackArticles: FallbackArticle[] = [
  {
    id: "starter-1",
    category: "India",
    timeOffsetMin: 12,
    sourceName: "Kal Tak Desk",
    title: {
      en: "India's infrastructure and digital economy accelerate across metro corridors",
      hi: "भारत में बुनियादी ढांचे और डिजिटल अर्थव्यवस्था ने पकड़ी नई रफ्तार",
    },
    summary: {
      en: "Policy announcements, regional rail upgrades, and clean-energy investments lead today's national coverage.",
      hi: "प्रमुख शहरों के बीच नई कनेक्टिविटी, ऊर्जा निवेश और नीतिगत फैसलों पर आज की बड़ी खबरें।",
    },
  },
  {
    id: "starter-2",
    category: "World",
    timeOffsetMin: 28,
    sourceName: "Kal Tak Desk",
    title: {
      en: "Global leaders convene on trade resilience and climate financing",
      hi: "वैश्विक नेताओं ने व्यापार सहयोग और जलवायु वित्त पर की अहम चर्चा",
    },
    summary: {
      en: "Diplomatic summits across Asia and Europe focus on supply-chain stability and clean technology.",
      hi: "एशिया और यूरोप में आयोजित शिखर बैठकों में सप्लाई चेन और स्वच्छ तकनीक पर जोर।",
    },
  },
  {
    id: "starter-3",
    category: "Technology",
    timeOffsetMin: 45,
    sourceName: "Kal Tak Tech",
    title: {
      en: "Next-generation AI tools reshape everyday productivity and newsrooms",
      hi: "नई पीढ़ी की एआई तकनीक बदल रही है कामकाज और डिजिटल मीडिया का स्वरूप",
    },
    summary: {
      en: "Multilingual language models and edge computing expand access across regional Indian languages.",
      hi: "भारतीय भाषाओं में नई तकनीक और डिजिटल सेवाओं के विस्तार पर विशेष रिपोर्ट।",
    },
  },
  {
    id: "starter-4",
    category: "Business",
    timeOffsetMin: 70,
    sourceName: "Kal Tak Markets",
    title: {
      en: "Domestic markets steady as banking and manufacturing stocks lead gains",
      hi: "बैंकिंग और मैन्युफैक्चरिंग शेयरों में मजबूती से घरेलू बाजार में स्थिरता",
    },
    summary: {
      en: "Analysts track quarterly corporate earnings, RBI liquidity signals, and export momentum.",
      hi: "तिमाही नतीजों, आरबीआई के संकेतों और निर्यात आंकड़ों पर निवेशकों की नजर।",
    },
  },
  {
    id: "starter-5",
    category: "Sports",
    timeOffsetMin: 110,
    sourceName: "Kal Tak Sports",
    title: {
      en: "Cricket and athletics highlights: Key fixtures and tournament standings",
      hi: "खेल जगत की प्रमुख सुर्खियां: आगामी मुकाबलों और अंक तालिका का पूरा अपडेट",
    },
    summary: {
      en: "Match previews, squad updates, and standout performances from national and international arenas.",
      hi: "राष्ट्रीय और अंतरराष्ट्रीय खेल प्रतियोगिताओं की ताजा मैच रिपोर्ट और विश्लेषण।",
    },
  },
  {
    id: "starter-6",
    category: "Politics",
    timeOffsetMin: 155,
    sourceName: "Kal Tak Bureau",
    title: {
      en: "Parliamentary committees review key public welfare and urban bills",
      hi: "संसदीय समितियों ने जनकल्याण और शहरी विकास से जुड़े प्रमुख विधेयकों की समीक्षा की",
    },
    summary: {
      en: "Lawmakers examine budget allocations, state-level infrastructure grants, and digital governance.",
      hi: "बजट आवंटन, राज्यों को मिलने वाले अनुदान और डिजिटल शासन पर विस्तृत चर्चा।",
    },
  },
];

const CATEGORY_IMAGE_MAP: Record<string, string> = {
  India: "/src/assets/images/india_news_hero_1797251515819.jpg",
  World: "/src/assets/images/world_summit_news_1797251515483.jpg",
  Technology: "/src/assets/images/tech_innovation_news_1797251514889.jpg",
  Business: "/src/assets/images/business_markets_news_1797251515441.jpg",
  Sports: "/src/assets/images/sports_stadium_news_1797251514514.jpg",
  Politics: "/src/assets/images/politics_parliament_news_1797251514255.jpg",
};

const categories = [
  { en: "All News", hi: "सभी खबरें" },
  { en: "India", hi: "भारत" },
  { en: "World", hi: "दुनिया" },
  { en: "Politics", hi: "राजनीति" },
  { en: "Business", hi: "बिजनेस" },
  { en: "Technology", hi: "टेक्नोलॉजी" },
  { en: "Sports", hi: "खेल" },
];

function safeExternalUrl(raw: string): string {
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : "";
  } catch {
    return "";
  }
}

function formatPublishedTime(isoDate: string, hi: boolean): string {
  const timestamp = Date.parse(isoDate);
  if (Number.isNaN(timestamp)) return hi ? "अभी" : "Just now";
  const diffMin = Math.max(1, Math.floor((Date.now() - timestamp) / 60000));
  if (diffMin < 60) {
    return hi ? `${diffMin} मिनट पहले` : `${diffMin} min ago`;
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return hi ? `${diffHours} घंटे पहले` : `${diffHours} hr ago`;
  }
  return new Intl.DateTimeFormat(hi ? "hi-IN" : "en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(timestamp));
}

function NewsImage({
  src,
  alt,
  category,
  categoryLabel,
}: {
  src: string;
  alt: string;
  category: string;
  categoryLabel: string;
}) {
  const localFallback = CATEGORY_IMAGE_MAP[category] || CATEGORY_IMAGE_MAP.India;
  const [activeSrc, setActiveSrc] = useState(src || localFallback);
  const [allFailed, setAllFailed] = useState(false);

  useEffect(() => {
    setActiveSrc(src || localFallback);
    setAllFailed(false);
  }, [src, localFallback]);

  if (!activeSrc || allFailed) {
    return (
      <div className="news-image-fallback" aria-label={alt}>
        <span className="fallback-crest">KT</span>
        <span className="fallback-cat">{categoryLabel}</span>
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => {
        if (activeSrc !== localFallback) {
          setActiveSrc(localFallback);
        } else {
          setAllFailed(true);
        }
      }}
    />
  );
}

export default function App() {
  const [language, setLanguage] = useState<Language>("en");
  const [category, setCategory] = useState("All News");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [liveArticles, setLiveArticles] = useState<ArticleItem[]>([]);
  const [loadingNews, setLoadingNews] = useState(true);
  const [selectedArticle, setSelectedArticle] = useState<ArticleItem | null>(null);
  const [darkMode, setDarkMode] = useState(false);
  const [currentTime, setCurrentTime] = useState("");
  const [view, setView] = useState<ViewMode>("home");
  const [loginPrompt, setLoginPrompt] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [savedArticlesMap, setSavedArticlesMap] = useState<Record<string, ArticleItem>>({});
  const [adminArticleDocs, setAdminArticleDocs] = useState<AdminArticleDoc[]>([]);
  const [latestEpaper, setLatestEpaper] = useState<EPaperEditionDoc | null>(null);
  const [epaperModalOpen, setEpaperModalOpen] = useState(false);

  const [youtubeLiveStatus, setYoutubeLiveStatus] = useState<YouTubeLiveStatus | null>(null);
  const [liveSetting, setLiveSetting] = useState<SiteLiveSettingDoc | null>(null);
  const [cnaItems, setCnaItems] = useState<CnaFeedItem[]>([]);
  const [loadingCna, setLoadingCna] = useState(true);
  const [cnaError, setCnaError] = useState<string | null>(null);
  const [cnaArticleDetail, setCnaArticleDetail] = useState<CnaArticleDetail | null>(null);
  const [loadingCnaArticle, setLoadingCnaArticle] = useState(false);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("kal-tak-theme");
    if (savedTheme === "dark") setDarkMode(true);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? "dark" : "light";
    window.localStorage.setItem("kal-tak-theme", darkMode ? "dark" : "light");
  }, [darkMode]);

  useEffect(() => {
    const updateClock = () => {
      setCurrentTime(
        new Intl.DateTimeFormat("en-IN", {
          timeZone: "Asia/Kolkata",
          weekday: "short",
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        }).format(new Date())
      );
    };
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (category === "Saved") return;

    let cancelled = false;
    const loadNews = async () => {
      setLoadingNews(true);
      try {
        const params = new URLSearchParams({
          lang: language,
          category,
        });
        if (debouncedSearch) params.set("q", debouncedSearch);

        const res = await safeFetchJson<{ articles?: ArticleItem[] }>(
          `/api/news?${params.toString()}`
        );
        if (!res.ok) throw new Error(res.errorText || `HTTP ${res.status}`);
        if (!cancelled) {
          setLiveArticles(Array.isArray(res.data.articles) ? res.data.articles : []);
        }
      } catch (err) {
        console.warn("Live news request failed, showing starter feed:", err);
        if (!cancelled) {
          setLiveArticles([]);
        }
      } finally {
        if (!cancelled) setLoadingNews(false);
      }
    };

    void loadNews();
    return () => {
      cancelled = true;
    };
  }, [language, category, debouncedSearch]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setSavedArticlesMap({});
        return;
      }

      if (!nextUser.emailVerified || !nextUser.email) {
        return;
      }

      const userPath = `users/${nextUser.uid}`;
      try {
        const userRef = doc(db, "users", nextUser.uid);
        const snap = await getDoc(userRef);
        const basePayload: Record<string, unknown> = {
          uid: nextUser.uid,
          displayName: (nextUser.displayName || "Kal Tak Reader").slice(0, 120),
          email: (nextUser.email || "").slice(0, 254),
          preferredLanguage: language,
          updatedAt: serverTimestamp(),
        };
        if (nextUser.photoURL && nextUser.photoURL.length <= 500) {
          basePayload.photoURL = nextUser.photoURL;
        }
        if (!snap.exists()) {
          await setDoc(userRef, {
            ...basePayload,
            createdAt: serverTimestamp(),
          });
        } else {
          await setDoc(userRef, basePayload, { merge: true });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, userPath);
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    const savedPath = `users/${user.uid}/savedArticles`;
    const savedQuery = query(
      collection(db, savedPath),
      where("ownerId", "==", user.uid),
      limit(50)
    );
    const unsubscribe = onSnapshot(
      savedQuery,
      (snapshot) => {
        const nextMap: Record<string, ArticleItem> = {};
        snapshot.docs.forEach((docSnap) => {
          const data = docSnap.data() as {
            articleId?: string;
            category?: string;
            titleEn?: string;
            titleHi?: string;
          };
          nextMap[docSnap.id] = {
            id: docSnap.id,
            category: data.category || "India",
            title: (language === "hi" ? data.titleHi : data.titleEn) || data.titleEn || "",
            description: "",
            content: "",
            image: "",
            url: "",
            publishedAt: new Date().toISOString(),
            sourceName: "Saved",
          };
        });
        setSavedArticlesMap(nextMap);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, savedPath);
      }
    );
    return unsubscribe;
  }, [authReady, user, language]);

  useEffect(() => {
    const publishedQuery = query(
      collection(db, "articles"),
      where("published", "==", true),
      limit(30)
    );
    const unsubscribe = onSnapshot(
      publishedQuery,
      (snapshot) => {
        const docs = snapshot.docs.map((d) => d.data() as AdminArticleDoc);
        docs.sort((a, b) => Date.parse(toIsoDate(b.updatedAt || b.createdAt)) - Date.parse(toIsoDate(a.updatedAt || a.createdAt)));
        setAdminArticleDocs(docs);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "articles");
      }
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    const epaperRef = doc(db, "epapers", "latest");
    const unsubscribe = onSnapshot(
      epaperRef,
      (snap) => {
        setLatestEpaper(snap.exists() ? (snap.data() as EPaperEditionDoc) : null);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, "epapers/latest");
      }
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    const settingRef = doc(db, "siteSettings", "liveStream");
    const unsubscribe = onSnapshot(
      settingRef,
      (snap) => {
        setLiveSetting(snap.exists() ? (snap.data() as SiteLiveSettingDoc) : null);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, "siteSettings/liveStream");
      }
    );
    return unsubscribe;
  }, []);

  const fetchYoutubeLiveStatus = async () => {
    try {
      const res = await safeFetchJson<YouTubeLiveStatus>("/api/youtube-live");
      if (!res.ok) return;
      setYoutubeLiveStatus(res.data);
    } catch {
      // Non-fatal polling error
    }
  };

  useEffect(() => {
    void fetchYoutubeLiveStatus();
    const interval = window.setInterval(() => {
      void fetchYoutubeLiveStatus();
    }, 45 * 1000);
    return () => window.clearInterval(interval);
  }, []);

  const fetchCnaFeed = async () => {
    setLoadingCna(true);
    setCnaError(null);
    try {
      const res = await safeFetchJson<{ items?: CnaFeedItem[]; error?: string }>(
        "/api/cna/feed"
      );
      if (!res.ok) {
        throw new Error(res.errorText || `HTTP ${res.status}`);
      }
      setCnaItems(Array.isArray(res.data.items) ? res.data.items : []);
    } catch (err) {
      console.warn("CNA International feed unavailable:", err);
      setCnaError(
        language === "hi"
          ? "CNA International खबरें अभी लोड नहीं हो सकीं। कृपया पुनः प्रयास करें।"
          : "CNA International feed is temporarily unavailable. Please try again."
      );
    } finally {
      setLoadingCna(false);
    }
  };

  useEffect(() => {
    void fetchCnaFeed();
  }, []);

  useEffect(() => {
    const articleUrl = selectedArticle?.url || "";
    if (!articleUrl.startsWith("https://www.channelnewsasia.com/")) {
      setCnaArticleDetail(null);
      setLoadingCnaArticle(false);
      return;
    }

    let cancelled = false;
    setLoadingCnaArticle(true);
    setCnaArticleDetail(null);

    const loadFullCna = async () => {
      try {
        const res = await safeFetchJson<CnaArticleDetail>(
          `/api/cna/article?url=${encodeURIComponent(articleUrl)}`
        );
        if (!res.ok) return;
        if (!cancelled) {
          setCnaArticleDetail(res.data);
        }
      } catch {
        // Fallback cleanly to RSS summary if full article fetch fails
      } finally {
        if (!cancelled) setLoadingCnaArticle(false);
      }
    };

    void loadFullCna();
    return () => {
      cancelled = true;
    };
  }, [selectedArticle?.url]);

  const hi = language === "hi";
  const ownerVerified = isVerifiedOwner(user);

  const starterArticles: ArticleItem[] = useMemo(
    () =>
      fallbackArticles.map((item) => ({
        id: item.id,
        category: item.category,
        title: item.title[language],
        description: item.summary[language],
        content: item.summary[language],
        image: CATEGORY_IMAGE_MAP[item.category] || CATEGORY_IMAGE_MAP.India,
        url: "",
        publishedAt: new Date(Date.now() - item.timeOffsetMin * 60000).toISOString(),
        sourceName: item.sourceName,
      })),
    [language]
  );

  const editorialArticles: ArticleItem[] = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    return adminArticleDocs
      .map((item) => ({
        id: item.articleId,
        category: item.category,
        title: (hi ? item.titleHi : item.titleEn) || item.titleEn,
        description: (hi ? item.summaryHi : item.summaryEn) || item.summaryEn,
        content: (hi ? item.contentHi : item.contentEn) || item.contentEn,
        image: item.imageUrl || CATEGORY_IMAGE_MAP[item.category] || CATEGORY_IMAGE_MAP.India,
        url: "",
        publishedAt: toIsoDate(item.updatedAt || item.createdAt),
        sourceName: item.sourceName || "Kal Tak Desk",
        isEditorial: true,
      }))
      .filter((item) => {
        const matchesCategory = category === "All News" || item.category === category;
        const matchesSearch =
          !q ||
          item.title.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.content.toLowerCase().includes(q);
        return matchesCategory && matchesSearch;
      });
  }, [adminArticleDocs, hi, category, searchInput]);

  const displayedArticles: ArticleItem[] = useMemo(() => {
    if (category === "Saved") {
      const savedList = Object.values(savedArticlesMap);
      const q = searchInput.trim().toLowerCase();
      return q
        ? savedList.filter((a) => a.title.toLowerCase().includes(q))
        : savedList;
    }

    if (liveArticles.length > 0) {
      return [...editorialArticles, ...liveArticles];
    }

    if (loadingNews) {
      return editorialArticles;
    }

    const filteredStarter = starterArticles.filter((article) => {
      const matchesCategory = category === "All News" || article.category === category;
      const q = searchInput.trim().toLowerCase();
      const matchesSearch =
        !q ||
        article.title.toLowerCase().includes(q) ||
        article.description.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });

    return [...editorialArticles, ...filteredStarter];
  }, [
    category,
    editorialArticles,
    liveArticles,
    loadingNews,
    starterArticles,
    savedArticlesMap,
    searchInput,
  ]);

  const leadArticle = displayedArticles[0] || null;
  const topDigestArticles = displayedArticles.slice(1, 5);
  const gridArticles =
    displayedArticles.length > 5 ? displayedArticles.slice(5) : displayedArticles.slice(1);

  const savedIds = Object.keys(savedArticlesMap);

  const handleToggleLanguage = async () => {
    const nextLang: Language = hi ? "en" : "hi";
    setLanguage(nextLang);
    if (user) {
      const userPath = `users/${user.uid}`;
      try {
        await setDoc(
          doc(db, "users", user.uid),
          {
            preferredLanguage: nextLang,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, userPath);
      }
    }
  };

  const handleToggleSaveArticle = async (article: ArticleItem) => {
    if (!user) {
      setLoginPrompt(
        hi
          ? "खबरें सहेजने के लिए कृपया अपने Google खाते से लॉगिन करें।"
          : "Please sign in with Google to save articles to your reading list."
      );
      setSelectedArticle(null);
      setView("login");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const safeDocId = article.id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) || "story";
    const docPath = `users/${user.uid}/savedArticles/${safeDocId}`;
    const docRef = doc(db, "users", user.uid, "savedArticles", safeDocId);
    const isSaved = Boolean(savedArticlesMap[safeDocId]);

    try {
      if (isSaved) {
        await deleteDoc(docRef);
      } else {
        await setDoc(docRef, {
          articleId: safeDocId,
          ownerId: user.uid,
          category: (article.category || "India").slice(0, 50),
          titleEn: (article.title || "News Story").slice(0, 240),
          titleHi: (article.title || "समाचार").slice(0, 240),
          savedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(
        error,
        isSaved ? OperationType.DELETE : OperationType.CREATE,
        docPath
      );
    }
  };

  const openLoginPage = () => {
    setLoginPrompt(null);
    setView("login");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const getCategoryLabel = (catEn: string) =>
    categories.find((c) => c.en === catEn)?.[hi ? "hi" : "en"] || catEn;

  const isArticleSaved = (articleId: string) => {
    const safeDocId = articleId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) || "story";
    return Boolean(savedArticlesMap[safeDocId]);
  };

  return (
    <main>
      <div className="topbar">
        <div className="container topbar-inner">
          <span>{hi ? "आज की ताजा खबरें · भारत एवं विश्व संस्करण" : "India & World Digital Edition"}</span>
          <span className="topbar-right">
            <span className="live-clock" aria-live="off">{currentTime || "India Standard Time"}</span>
            <span>IST</span>
          </span>
        </div>
      </div>

      <header className="header">
        <div className="container header-inner">
          <a
            className="logo"
            href="#home"
            onClick={() => setView("home")}
          >
            KAL <span>TAK</span>
          </a>
          <div className="header-actions">
            <WeatherWidget language={language} />
            <button
              className="theme-btn"
              onClick={() => setDarkMode((value) => !value)}
              aria-label="Toggle dark mode"
            >
              {darkMode ? "☀ Light" : "☾ Dark"}
            </button>
            <button className="language-btn" onClick={() => void handleToggleLanguage()}>
              {hi ? "English" : "हिंदी"}
            </button>
            {ownerVerified && (
              <button
                type="button"
                className={view === "admin" ? "admin-header-btn active" : "admin-header-btn"}
                onClick={() => {
                  setView("admin");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                {hi ? "एडमिन पैनल" : "Admin Panel"}
              </button>
            )}
            <button
              type="button"
              className={user ? "login-header-btn signed-in" : "login-header-btn"}
              onClick={openLoginPage}
            >
              {user ? (
                <>
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || "Account"}
                      className="header-avatar"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="header-avatar-dot">
                      {(user.displayName || user.email || "U").charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span>{(user.displayName || "Account").split(" ")[0]}</span>
                </>
              ) : (
                <span>{hi ? "लॉगिन" : "Login"}</span>
              )}
            </button>
          </div>
        </div>
      </header>

      <nav className="nav">
        <div className="container nav-inner">
          <a href="#home" onClick={() => setView("home")}>
            {hi ? "होम" : "Home"}
          </a>
          <a href="#latest" onClick={() => setView("home")}>
            {hi ? "ताजा खबरें" : "Latest News"}
          </a>
          {latestEpaper && (
            <button
              type="button"
              className="nav-btn nav-epaper-btn"
              onClick={() => setEpaperModalOpen(true)}
            >
              📰 {hi ? "ई-पेपर (PDF)" : "E-Paper (PDF)"}
            </button>
          )}
          <a href="#about" onClick={() => setView("home")}>
            {hi ? "हमारे बारे में" : "About Us"}
          </a>
          <a href="mailto:pl6639286@gmail.com">
            {hi ? "संपर्क करें" : "Contact Me"}
          </a>
          <button
            type="button"
            className={view === "login" ? "nav-btn active" : "nav-btn"}
            onClick={openLoginPage}
          >
            {user ? (hi ? "मेरा खाता" : "Account") : hi ? "लॉगिन" : "Login"}
          </button>
          {ownerVerified && (
            <button
              type="button"
              className={view === "admin" ? "nav-btn active" : "nav-btn"}
              onClick={() => {
                setView("admin");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              {hi ? "एडमिन पैनल" : "Admin Panel"}
            </button>
          )}
          <button
            type="button"
            className={view === "live" ? "nav-btn active nav-live-btn" : "nav-btn nav-live-btn"}
            onClick={() => {
              setView("live");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            {youtubeLiveStatus?.isLive || liveSetting?.mode === "manual" ? (
              <>
                <span className="live-pulse-dot" aria-hidden="true" />{" "}
                {hi ? "लाइव टीवी" : "LIVE TV"}
              </>
            ) : (
              <>▶ {hi ? "YouTube लाइव" : "YouTube Live"}</>
            )}
          </button>
          <button
            type="button"
            className={view === "cna" ? "nav-btn active" : "nav-btn"}
            onClick={() => {
              setView("cna");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            CNA International
          </button>
        </div>
      </nav>

      {view === "login" ? (
        <LoginPage
          language={language}
          user={user}
          authReady={authReady}
          savedCount={savedIds.length}
          promptReason={loginPrompt}
          onBackToHome={() => {
            setLoginPrompt(null);
            setView("home");
          }}
          onOpenAdmin={() => {
            setLoginPrompt(null);
            setView("admin");
          }}
        />
      ) : view === "admin" ? (
        <AdminPanel
          language={language}
          user={user}
          authReady={authReady}
          latestEpaper={latestEpaper}
          liveSetting={liveSetting}
          onBackToHome={() => setView("home")}
          onOpenLogin={openLoginPage}
          onOpenEpaperPreview={() => setEpaperModalOpen(true)}
        />
      ) : view === "live" ? (
        <YouTubeLiveSection
          language={language}
          liveStatus={youtubeLiveStatus}
          liveSetting={liveSetting}
          fullPage
          onRefresh={() => void fetchYoutubeLiveStatus()}
          onBackToHome={() => setView("home")}
        />
      ) : view === "cna" ? (
        <CnaInternationalView
          language={language}
          items={cnaItems}
          loading={loadingCna}
          error={cnaError}
          onRefresh={() => void fetchCnaFeed()}
          onOpenStory={(item) =>
            setSelectedArticle({
              id: item.id,
              category: "World",
              title: item.title,
              description: item.description,
              content: item.description,
              image: item.image,
              url: item.url,
              publishedAt: item.publishedAt,
              sourceName: item.sourceName,
            })
          }
          onBackToHome={() => setView("home")}
          isArticleSaved={isArticleSaved}
          onToggleSave={(item) =>
            void handleToggleSaveArticle({
              id: item.id,
              category: "World",
              title: item.title,
              description: item.description,
              content: item.description,
              image: item.image,
              url: item.url,
              publishedAt: item.publishedAt,
              sourceName: item.sourceName,
            })
          }
        />
      ) : (
        <>
          <section className="breaking">
            <div className="container breaking-inner">
              <span className="breaking-label">{hi ? "ब्रेकिंग न्यूज़" : "BREAKING"}</span>
              <div className="breaking-content-row">
                {leadArticle ? (
                  <button
                    type="button"
                    className="breaking-headline-btn"
                    onClick={() => setSelectedArticle(leadArticle)}
                  >
                    {leadArticle.title}
                  </button>
                ) : (
                  <span>
                    {hi
                      ? "कल तक पर पढ़ें देश और दुनिया की ताजा खबरें"
                      : "Read national and international headlines on Kal Tak"}
                  </span>
                )}
                {latestEpaper && (
                  <button
                    type="button"
                    className="epaper-pill-btn"
                    onClick={() => setEpaperModalOpen(true)}
                  >
                    📰 {hi ? "आज का ई-पेपर पढ़ें" : "Today's E-Paper PDF"}
                  </button>
                )}
              </div>
            </div>
          </section>

          <YouTubeLiveSection
            language={language}
            liveStatus={youtubeLiveStatus}
            liveSetting={liveSetting}
            onRefresh={() => void fetchYoutubeLiveStatus()}
            onOpenLiveTvPage={() => {
              setView("live");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />

          <section className="container editorial-hero" id="home">
            {leadArticle ? (
              <div className="lead-story-grid">
                <article className="lead-story-card">
                  <div
                    className="lead-story-media"
                    onClick={() => setSelectedArticle(leadArticle)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") setSelectedArticle(leadArticle);
                    }}
                  >
                    <NewsImage
                      src={leadArticle.image}
                      alt={leadArticle.title}
                      category={leadArticle.category}
                      categoryLabel={getCategoryLabel(leadArticle.category)}
                    />
                  </div>
                  <div className="lead-story-body">
                    <div className="story-meta-line">
                      <span className="story-meta-accent">{getCategoryLabel(leadArticle.category)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{leadArticle.sourceName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatPublishedTime(leadArticle.publishedAt, hi)}</span>
                    </div>
                    <h1 onClick={() => setSelectedArticle(leadArticle)}>{leadArticle.title}</h1>
                    <p>{leadArticle.description}</p>
                    <div className="card-actions">
                      <button
                        type="button"
                        className="primary-btn"
                        onClick={() => setSelectedArticle(leadArticle)}
                      >
                        {hi ? "पूरी खबर पढ़ें" : "Read Full Story"} →
                      </button>
                      <button
                        type="button"
                        className={isArticleSaved(leadArticle.id) ? "save-btn saved" : "save-btn"}
                        onClick={() => void handleToggleSaveArticle(leadArticle)}
                      >
                        {isArticleSaved(leadArticle.id)
                          ? hi
                            ? "★ सहेजी गई"
                            : "★ Saved"
                          : hi
                          ? "☆ सहेजें"
                          : "☆ Save"}
                      </button>
                    </div>
                  </div>
                </article>

                <aside className="digest-sidebar" aria-label={hi ? "प्रमुख सुर्खियां" : "Top Headlines"}>
                  <div className="digest-header">
                    <span className="eyebrow">{hi ? "प्रमुख सुर्खियां" : "TOP HEADLINES"}</span>
                    <h2>{hi ? "आज की बड़ी खबरें" : "In Brief"}</h2>
                  </div>
                  <div className="digest-list">
                    {topDigestArticles.map((item, idx) => (
                      <button
                        type="button"
                        key={item.id}
                        className="digest-item"
                        onClick={() => setSelectedArticle(item)}
                      >
                        <span className="digest-num">0{idx + 1}.</span>
                        <span className="digest-text">
                          <strong>{item.title}</strong>
                          <small>
                            {item.sourceName} · {formatPublishedTime(item.publishedAt, hi)}
                          </small>
                        </span>
                      </button>
                    ))}
                  </div>
                </aside>
              </div>
            ) : (
              <div className="hero-loading-skeleton">
                {hi ? "ताजा खबरें लोड हो रही हैं..." : "Loading latest headlines..."}
              </div>
            )}
          </section>

          <section className="container news-section" id="latest">
            <AdSlot placement="top" language={language} />

            <div className="section-heading">
              <div>
                <span className="eyebrow">{hi ? "लेटेस्ट अपडेट" : "LATEST UPDATES"}</span>
                <h2>{hi ? "ताजा खबरें" : "Latest News"}</h2>
              </div>
              <label className="search-box">
                <span>⌕</span>
                <input
                  type="search"
                  placeholder={hi ? "खबर खोजें..." : "Search live news..."}
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </label>
            </div>

            <div className="categories">
              {categories.map((item) => (
                <button
                  key={item.en}
                  className={category === item.en ? "category active" : "category"}
                  onClick={() => setCategory(item.en)}
                >
                  {hi ? item.hi : item.en}
                </button>
              ))}
              {user && (
                <button
                  className={category === "Saved" ? "category active" : "category"}
                  onClick={() => setCategory("Saved")}
                >
                  {hi ? `सहेजी गई (${savedIds.length})` : `Saved (${savedIds.length})`}
                </button>
              )}
            </div>

            {loadingNews ? (
              <div className="news-grid">
                {[1, 2, 3].map((n) => (
                  <div className="news-card news-card-skeleton" key={n}>
                    <div className="skeleton-img" />
                    <div className="news-content">
                      <div className="skeleton-line short" />
                      <div className="skeleton-line" />
                      <div className="skeleton-line" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="news-grid">
                {gridArticles.map((article) => {
                  const isSaved = isArticleSaved(article.id);
                  const categoryLabel = getCategoryLabel(article.category);
                  return (
                    <article className="news-card" key={article.id}>
                      <div
                        className="news-image"
                        onClick={() => setSelectedArticle(article)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") setSelectedArticle(article);
                        }}
                      >
                        <NewsImage
                          src={article.image}
                          alt={article.title}
                          category={article.category}
                          categoryLabel={categoryLabel}
                        />
                      </div>
                      <div className="news-content">
                        <div className="story-meta-line">
                          <span className="story-meta-accent">{categoryLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>{article.sourceName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatPublishedTime(article.publishedAt, hi)}</span>
                        </div>
                        <h3 onClick={() => setSelectedArticle(article)}>{article.title}</h3>
                        {article.description && <p>{article.description}</p>}
                        <div className="card-actions">
                          <button className="read-more" onClick={() => setSelectedArticle(article)}>
                            {hi ? "पूरी खबर पढ़ें" : "Read Full Story"} →
                          </button>
                          <button
                            type="button"
                            className={isSaved ? "save-btn saved" : "save-btn"}
                            onClick={() => void handleToggleSaveArticle(article)}
                          >
                            {isSaved ? (hi ? "★ सहेजी गई" : "★ Saved") : hi ? "☆ सहेजें" : "☆ Save"}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {!loadingNews && displayedArticles.length === 0 && (
              <div className="empty-state">{hi ? "कोई खबर नहीं मिली।" : "No news articles found."}</div>
            )}

            <AdSlot placement="infeed" language={language} className="infeed-ad" />
          </section>

          <section className="container cna-home-section">
            <div className="section-heading">
              <div>
                <span className="eyebrow">
                  {hi ? "अंतरराष्ट्रीय न्यूज़ डेस्क (मिरर्ड)" : "CNA INTERNATIONAL EDITION"}
                </span>
                <h2>{hi ? "CNA International की ताज़ा खबरें" : "CNA International — Live Desk"}</h2>
              </div>
              <button
                type="button"
                className="primary-btn"
                onClick={() => {
                  setView("cna");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                {hi ? "पूरा CNA International पेज खोलें" : "Open CNA International Page"} →
              </button>
            </div>

            {cnaItems.length > 0 ? (
              <div className="news-grid" style={{ marginTop: 24 }}>
                {cnaItems.slice(0, 3).map((item) => (
                  <article className="news-card" key={item.id}>
                    {item.image && (
                      <div
                        className="news-image"
                        role="button"
                        tabIndex={0}
                        onClick={() =>
                          setSelectedArticle({
                            id: item.id,
                            category: "World",
                            title: item.title,
                            description: item.description,
                            content: item.description,
                            image: item.image,
                            url: item.url,
                            publishedAt: item.publishedAt,
                            sourceName: item.sourceName,
                          })
                        }
                      >
                        <img
                          src={item.image}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                        />
                      </div>
                    )}
                    <div className="news-content">
                      <div className="story-meta-line">
                        <span className="story-meta-accent">{item.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>CNA International</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatPublishedTime(item.publishedAt, hi)}</span>
                      </div>
                      <h3
                        onClick={() =>
                          setSelectedArticle({
                            id: item.id,
                            category: "World",
                            title: item.title,
                            description: item.description,
                            content: item.description,
                            image: item.image,
                            url: item.url,
                            publishedAt: item.publishedAt,
                            sourceName: item.sourceName,
                          })
                        }
                      >
                        {item.title}
                      </h3>
                      <p>{item.description}</p>
                      <button
                        type="button"
                        className="read-more"
                        onClick={() =>
                          setSelectedArticle({
                            id: item.id,
                            category: "World",
                            title: item.title,
                            description: item.description,
                            content: item.description,
                            image: item.image,
                            url: item.url,
                            publishedAt: item.publishedAt,
                            sourceName: item.sourceName,
                          })
                        }
                      >
                        {hi ? "पूरी खबर यहीं खोलें" : "Open News"} →
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="admin-muted" style={{ marginTop: 14 }}>
                {loadingCna
                  ? hi
                    ? "CNA International खबरें लोड हो रही हैं..."
                    : "Loading CNA International headlines..."
                  : hi
                  ? "CNA International पेज खोलने के लिए ऊपर दिए बटन पर क्लिक करें।"
                  : "Click above to explore live Asia and global stories."}
              </p>
            )}
          </section>

          <section className="about-section" id="about">
            <div className="container">
              <span className="eyebrow">ABOUT KAL TAK</span>
              <h2>{hi ? "खबरों की दुनिया में आपका स्वागत है" : "Welcome to Kal Tak"}</h2>
              <p>
                {hi
                  ? "कल तक एक डिजिटल न्यूज़ प्लेटफॉर्म है जो भारत और दुनिया की ताजा खबरें हिंदी और अंग्रेजी में प्रस्तुत करता है।"
                  : "Kal Tak is a digital news platform bringing readers live headlines from India and around the world in Hindi and English."}
              </p>
            </div>
          </section>
        </>
      )}

      <footer className="footer" id="contact">
        <div className="container footer-inner footer-inner-newsletter">
          <div>
            <h2>KAL TAK</h2>
            <p>{hi ? "आपकी खबर, आपकी दुनिया।" : "Your News. Your World."}</p>
          </div>
          <div>
            <strong>{hi ? "संपर्क करें" : "Contact Me"}</strong>
            <p>
              <a href="mailto:pl6639286@gmail.com" className="footer-email-link">
                pl6639286@gmail.com ↗
              </a>
            </p>
            <p>
              <a
                href="https://mail.google.com/mail/?view=cm&fs=1&to=pl6639286@gmail.com"
                target="_blank"
                rel="noreferrer"
              >
                {hi ? "Gmail पर ईमेल भेजें ↗" : "Open Gmail to message pl6639286@gmail.com ↗"}
              </a>
            </p>
          </div>
          <div>
            <strong>{hi ? "महत्वपूर्ण लिंक" : "Quick Links"}</strong>
            <p>
              <a href="#home" onClick={() => setView("home")}>Home</a> ·{" "}
              <a href="#latest" onClick={() => setView("home")}>Latest News</a> ·{" "}
              <button type="button" className="footer-inline-btn" onClick={openLoginPage}>
                {user ? (hi ? "खाता" : "Account") : hi ? "लॉगिन" : "Login"}
              </button>
              {ownerVerified && (
                <>
                  {" · "}
                  <button
                    type="button"
                    className="footer-inline-btn"
                    onClick={() => {
                      setView("admin");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    {hi ? "एडमिन" : "Admin"}
                  </button>
                </>
              )}
            </p>
            {latestEpaper && (
              <p>
                <button
                  type="button"
                  className="footer-inline-btn footer-email-link"
                  onClick={() => setEpaperModalOpen(true)}
                >
                  📰 {hi ? "आज का ई-पेपर (PDF)" : "Today's E-Paper (PDF)"}
                </button>
              </p>
            )}
            <p>
              <button
                type="button"
                className="footer-inline-btn"
                onClick={() => {
                  setView("live");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                ▶ {hi ? "YouTube लाइव टीवी" : "YouTube Live TV"}
              </button>
            </p>
            <p>
              <button
                type="button"
                className="footer-inline-btn"
                onClick={() => {
                  setView("cna");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                CNA International
              </button>
            </p>
          </div>
          <NewsletterForm language={language} />
        </div>
        <AdSlot placement="footer" language={language} className="footer-ad" />
        <div className="copyright">© {new Date().getFullYear()} Kal Tak. All rights reserved.</div>
      </footer>

      {selectedArticle && (
        <div className="modal-backdrop" onClick={() => setSelectedArticle(null)}>
          <div className="article-modal" onClick={(e) => e.stopPropagation()}>
            <button
              className="close-btn"
              onClick={() => setSelectedArticle(null)}
              aria-label="Close article"
            >
              ×
            </button>
            <div className="modal-media-wrap">
              <NewsImage
                src={cnaArticleDetail?.image || selectedArticle.image}
                alt={selectedArticle.title}
                category={selectedArticle.category}
                categoryLabel={getCategoryLabel(selectedArticle.category)}
              />
            </div>
            <div className="story-meta-line">
              <span className="story-meta-accent">{getCategoryLabel(selectedArticle.category)}</span>
              <span aria-hidden="true">·</span>
              <span>{selectedArticle.sourceName}</span>
              <span aria-hidden="true">·</span>
              <span>{formatPublishedTime(selectedArticle.publishedAt, hi)}</span>
            </div>
            <h2>{cnaArticleDetail?.title || selectedArticle.title}</h2>
            {selectedArticle.description && (
              <p className="modal-lead">{selectedArticle.description}</p>
            )}
            {loadingCnaArticle && (
              <p className="admin-muted">
                {hi
                  ? "पूरी खबर लोड हो रही है..."
                  : "Loading complete news report inside Kal Tak..."}
              </p>
            )}
            {cnaArticleDetail && cnaArticleDetail.paragraphs.length > 0 ? (
              <div className="modal-article-prose">
                {cnaArticleDetail.paragraphs.map((para, index) => (
                  <p key={index}>{para}</p>
                ))}
              </div>
            ) : (
              selectedArticle.content &&
              selectedArticle.content !== selectedArticle.description && (
                <p>{selectedArticle.content}</p>
              )
            )}
            <div className="modal-actions">
              <button
                type="button"
                className={isArticleSaved(selectedArticle.id) ? "save-btn saved" : "save-btn"}
                onClick={() => void handleToggleSaveArticle(selectedArticle)}
              >
                {isArticleSaved(selectedArticle.id)
                  ? hi
                    ? "★ सहेजी गई"
                    : "★ Saved"
                  : hi
                  ? "☆ खबर सहेजें"
                  : "☆ Save Story"}
              </button>
              {safeExternalUrl(selectedArticle.url) && (
                <a
                  className="primary-btn"
                  href={safeExternalUrl(selectedArticle.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {hi
                    ? `${selectedArticle.sourceName} पर मूल लिंक देखें ↗`
                    : `View Original on ${selectedArticle.sourceName} ↗`}
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {epaperModalOpen && latestEpaper && (
        <EPaperModal
          language={language}
          epaper={latestEpaper}
          onClose={() => setEpaperModalOpen(false)}
        />
      )}
      <Analytics />
    </main>
  );
}
