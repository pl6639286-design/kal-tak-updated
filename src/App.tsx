import { useEffect, useMemo, useState } from "react";
import AdSlot from "./components/AdSlot";
import LoginPage from "./components/LoginPage";
import WeatherWidget from "./components/WeatherWidget";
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
  where,
  type User,
} from "./firebase";

type Language = "en" | "hi";
type ViewMode = "home" | "login";

type ArticleItem = {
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

        const res = await fetch(`/api/news?${params.toString()}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { articles?: ArticleItem[] };
        if (!cancelled) {
          setLiveArticles(Array.isArray(data.articles) ? data.articles : []);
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

  const hi = language === "hi";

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

  const displayedArticles: ArticleItem[] = useMemo(() => {
    if (category === "Saved") {
      const savedList = Object.values(savedArticlesMap);
      const q = searchInput.trim().toLowerCase();
      return q
        ? savedList.filter((a) => a.title.toLowerCase().includes(q))
        : savedList;
    }

    if (liveArticles.length > 0) {
      return liveArticles;
    }

    if (loadingNews) return [];

    return starterArticles.filter((article) => {
      const matchesCategory = category === "All News" || article.category === category;
      const q = searchInput.trim().toLowerCase();
      const matchesSearch =
        !q ||
        article.title.toLowerCase().includes(q) ||
        article.description.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [category, liveArticles, loadingNews, starterArticles, savedArticlesMap, searchInput]);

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
          <a href="https://youtube.com/@metrixgaming-br?si=3l_pdnwMedI03u1e" target="_blank" rel="noreferrer">
            YouTube
          </a>
          <a href="https://www.channelnewsasia.com/international" target="_blank" rel="noreferrer">
            CNA International
          </a>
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
        />
      ) : (
        <>
          <section className="breaking">
            <div className="container breaking-inner">
              <span className="breaking-label">{hi ? "ब्रेकिंग न्यूज़" : "BREAKING"}</span>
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
            </div>
          </section>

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
                    src={selectedArticle.image}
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
                <h2>{selectedArticle.title}</h2>
                {selectedArticle.description && (
                  <p className="modal-lead">{selectedArticle.description}</p>
                )}
                {selectedArticle.content &&
                  selectedArticle.content !== selectedArticle.description && (
                    <p>{selectedArticle.content}</p>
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
                        ? `${selectedArticle.sourceName} पर पूरी रिपोर्ट पढ़ें ↗`
                        : `Read Full Article on ${selectedArticle.sourceName} ↗`}
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}

          <section className="container source-section">
            <div>
              <span className="eyebrow">{hi ? "अंतरराष्ट्रीय न्यूज़ सोर्स" : "INTERNATIONAL NEWS SOURCE"}</span>
              <h2>{hi ? "CNA International से जुड़ें" : "Follow CNA International"}</h2>
              <p>
                {hi
                  ? "एशिया और दुनिया की खबरों के लिए CNA International की आधिकारिक वेबसाइट देखें।"
                  : "Explore Asia and global updates from Channel NewsAsia's official international news page."}
              </p>
            </div>
            <a
              className="primary-btn"
              href="https://www.channelnewsasia.com/international"
              target="_blank"
              rel="noreferrer"
            >
              {hi ? "CNA पर खबरें पढ़ें" : "Visit CNA International"} →
            </a>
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
        <div className="container footer-inner">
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
            </p>
            <p>
              <a
                href="https://youtube.com/@metrixgaming-br?si=3l_pdnwMedI03u1e"
                target="_blank"
                rel="noreferrer"
              >
                YouTube Channel
              </a>
            </p>
            <p>
              <a href="https://www.channelnewsasia.com/international" target="_blank" rel="noreferrer">
                CNA International
              </a>
            </p>
          </div>
        </div>
        <AdSlot placement="footer" language={language} className="footer-ad" />
        <div className="copyright">© {new Date().getFullYear()} Kal Tak. All rights reserved.</div>
      </footer>
    </main>
  );
}
