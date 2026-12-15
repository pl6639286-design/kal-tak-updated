import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import {
  collection,
  db,
  deleteDoc,
  doc,
  getDocs,
  handleFirestoreError,
  limit,
  OperationType,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Timestamp,
  type User,
} from "../firebase";
import {
  extractYoutubeVideoId,
  isVerifiedOwner,
  NEWS_CATEGORIES,
  OWNER_ADMIN_EMAIL,
  safeUrlOrRelativePdf,
  type AdminArticleDoc,
  type EPaperEditionDoc,
  type Language,
  type NewsCategory,
  type NewsletterSubscriberDoc,
  type SiteLiveSettingDoc,
} from "../types/editorial";
import { safeFetchJson } from "../utils/http";

type AdminPanelProps = {
  language: Language;
  user: User | null;
  authReady: boolean;
  latestEpaper: EPaperEditionDoc | null;
  liveSetting: SiteLiveSettingDoc | null;
  onBackToHome: () => void;
  onOpenLogin: () => void;
  onOpenEpaperPreview: () => void;
};

type AdminTab = "articles" | "epaper" | "subscribers" | "live";

function getTodayIstDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function formatFirestoreDate(value: unknown, hi: boolean): string {
  if (!value) return "-";
  let date: Date | null = null;
  if (typeof (value as Timestamp)?.toDate === "function") {
    date = (value as Timestamp).toDate();
  } else if (typeof value === "string") {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) date = new Date(parsed);
  }
  if (!date) return "-";
  return new Intl.DateTimeFormat(hi ? "hi-IN" : "en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

function csvSafeCell(raw: string): string {
  const cleaned = raw.replace(/"/g, '""');
  const guarded = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  return `"${guarded}"`;
}

export default function AdminPanel({
  language,
  user,
  authReady,
  latestEpaper,
  liveSetting,
  onBackToHome,
  onOpenLogin,
  onOpenEpaperPreview,
}: AdminPanelProps) {
  const hi = language === "hi";
  const ownerVerified = isVerifiedOwner(user);

  const [activeTab, setActiveTab] = useState<AdminTab>("articles");
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Article editor state
  const [articles, setArticles] = useState<AdminArticleDoc[]>([]);
  const [loadingArticles, setLoadingArticles] = useState(false);
  const [savingArticle, setSavingArticle] = useState(false);
  const [editingArticle, setEditingArticle] = useState<AdminArticleDoc | null>(null);

  const [category, setCategory] = useState<NewsCategory>("India");
  const [titleEn, setTitleEn] = useState("");
  const [titleHi, setTitleHi] = useState("");
  const [summaryEn, setSummaryEn] = useState("");
  const [summaryHi, setSummaryHi] = useState("");
  const [contentEn, setContentEn] = useState("");
  const [contentHi, setContentHi] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [sourceName, setSourceName] = useState("Kal Tak Desk");
  const [published, setPublished] = useState(true);

  // E-Paper state
  const [epaperSourceType, setEpaperSourceType] = useState<"upload" | "link">(
    latestEpaper?.sourceType || "upload"
  );
  const [epaperTitleEn, setEpaperTitleEn] = useState(
    latestEpaper?.titleEn || "Kal Tak Daily Morning Edition"
  );
  const [epaperTitleHi, setEpaperTitleHi] = useState(
    latestEpaper?.titleHi || "कल तक दैनिक प्रातः संस्करण"
  );
  const [epaperDate, setEpaperDate] = useState(latestEpaper?.editionDate || getTodayIstDate());
  const [epaperLinkUrl, setEpaperLinkUrl] = useState(
    latestEpaper?.sourceType === "link" ? latestEpaper.pdfUrl : ""
  );
  const [selectedPdfFile, setSelectedPdfFile] = useState<File | null>(null);
  const [savingEpaper, setSavingEpaper] = useState(false);

  // Subscribers state
  const [subscribers, setSubscribers] = useState<NewsletterSubscriberDoc[]>([]);
  const [loadingSubscribers, setLoadingSubscribers] = useState(false);
  const [subscriberSearch, setSubscriberSearch] = useState("");

  // Live stream state
  const [liveMode, setLiveMode] = useState<"auto" | "manual" | "off">(liveSetting?.mode || "auto");
  const [customYoutubeUrl, setCustomYoutubeUrl] = useState(liveSetting?.customYoutubeUrl || "");
  const [liveStreamTitle, setLiveStreamTitle] = useState(liveSetting?.streamTitle || "");
  const [savingLiveSetting, setSavingLiveSetting] = useState(false);

  useEffect(() => {
    if (latestEpaper) {
      setEpaperTitleEn(latestEpaper.titleEn);
      setEpaperTitleHi(latestEpaper.titleHi);
      setEpaperDate(latestEpaper.editionDate);
      if (latestEpaper.sourceType === "link") {
        setEpaperLinkUrl(latestEpaper.pdfUrl);
      }
    }
  }, [latestEpaper]);

  useEffect(() => {
    if (liveSetting) {
      setLiveMode(liveSetting.mode);
      setCustomYoutubeUrl(liveSetting.customYoutubeUrl || "");
      setLiveStreamTitle(liveSetting.streamTitle || "");
    }
  }, [liveSetting]);

  const loadOwnerArticles = async () => {
    if (!ownerVerified) return;
    setLoadingArticles(true);
    try {
      const q = query(collection(db, "articles"), orderBy("createdAt", "desc"), limit(50));
      const snap = await getDocs(q);
      setArticles(snap.docs.map((d) => d.data() as AdminArticleDoc));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, "articles");
    } finally {
      setLoadingArticles(false);
    }
  };

  const loadSubscribers = async () => {
    if (!ownerVerified) return;
    setLoadingSubscribers(true);
    try {
      const q = query(
        collection(db, "newsletterSubscribers"),
        orderBy("subscribedAt", "desc"),
        limit(200)
      );
      const snap = await getDocs(q);
      setSubscribers(snap.docs.map((d) => d.data() as NewsletterSubscriberDoc));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, "newsletterSubscribers");
    } finally {
      setLoadingSubscribers(false);
    }
  };

  useEffect(() => {
    if (!authReady || !ownerVerified) return;
    void loadOwnerArticles();
    void loadSubscribers();
  }, [authReady, ownerVerified]);

  const resetArticleForm = () => {
    setEditingArticle(null);
    setCategory("India");
    setTitleEn("");
    setTitleHi("");
    setSummaryEn("");
    setSummaryHi("");
    setContentEn("");
    setContentHi("");
    setImageUrl("");
    setSourceName("Kal Tak Desk");
    setPublished(true);
  };

  const handleEditArticle = (item: AdminArticleDoc) => {
    setEditingArticle(item);
    setCategory(item.category);
    setTitleEn(item.titleEn);
    setTitleHi(item.titleHi);
    setSummaryEn(item.summaryEn);
    setSummaryHi(item.summaryHi);
    setContentEn(item.contentEn);
    setContentHi(item.contentHi);
    setImageUrl(item.imageUrl || "");
    setSourceName(item.sourceName);
    setPublished(item.published);
    setActiveTab("articles");
    setStatusMsg(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSaveArticle = async (event: FormEvent) => {
    event.preventDefault();
    if (!user || !ownerVerified) return;
    setStatusMsg(null);

    const finalTitleEn = (titleEn.trim() || titleHi.trim()).slice(0, 240);
    const finalTitleHi = (titleHi.trim() || titleEn.trim()).slice(0, 240);
    const finalSummaryEn = (summaryEn.trim() || summaryHi.trim() || finalTitleEn).slice(0, 600);
    const finalSummaryHi = (summaryHi.trim() || summaryEn.trim() || finalTitleHi).slice(0, 600);
    const finalContentEn = (contentEn.trim() || contentHi.trim() || finalSummaryEn).slice(0, 10000);
    const finalContentHi = (contentHi.trim() || contentEn.trim() || finalSummaryHi).slice(0, 10000);
    const finalSource = (sourceName.trim() || "Kal Tak Desk").slice(0, 80);

    if (!finalTitleEn) {
      setStatusMsg({
        type: "error",
        text: hi ? "कृपया लेख का शीर्षक दर्ज करें।" : "Please enter an article headline.",
      });
      return;
    }

    const trimmedImg = imageUrl.trim();
    const validImg = trimmedImg ? safeUrlOrRelativePdf(trimmedImg) : "";
    if (trimmedImg && !validImg) {
      setStatusMsg({
        type: "error",
        text: hi
          ? "इमेज URL केवल http:// या https:// होना चाहिए।"
          : "Image URL must start with http:// or https://.",
      });
      return;
    }

    const articleId =
      editingArticle?.articleId ||
      `art_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const payload: Record<string, unknown> = {
      articleId,
      category,
      titleEn: finalTitleEn,
      titleHi: finalTitleHi,
      summaryEn: finalSummaryEn,
      summaryHi: finalSummaryHi,
      contentEn: finalContentEn,
      contentHi: finalContentHi,
      sourceName: finalSource,
      published,
      authorUid: editingArticle?.authorUid || user.uid,
      authorEmail: editingArticle?.authorEmail || user.email || OWNER_ADMIN_EMAIL,
      createdAt: editingArticle?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (validImg) {
      payload.imageUrl = validImg.slice(0, 1000);
    }

    setSavingArticle(true);
    try {
      await setDoc(doc(db, "articles", articleId), payload);
      await loadOwnerArticles();
      resetArticleForm();
      setStatusMsg({
        type: "success",
        text: editingArticle
          ? hi
            ? "लेख सफलतापूर्वक अपडेट हो गया।"
            : "Article updated and synced to homepage."
          : hi
          ? "नया लेख होमपेज के शीर्ष पर प्रकाशित हो गया।"
          : "New article published to the top of the homepage.",
      });
    } catch (error) {
      handleFirestoreError(
        error,
        editingArticle ? OperationType.UPDATE : OperationType.CREATE,
        `articles/${articleId}`
      );
    } finally {
      setSavingArticle(false);
    }
  };

  const handleTogglePublished = async (item: AdminArticleDoc) => {
    if (!ownerVerified) return;
    const payload: Record<string, unknown> = {
      articleId: item.articleId,
      category: item.category,
      titleEn: item.titleEn,
      titleHi: item.titleHi,
      summaryEn: item.summaryEn,
      summaryHi: item.summaryHi,
      contentEn: item.contentEn,
      contentHi: item.contentHi,
      sourceName: item.sourceName,
      published: !item.published,
      authorUid: item.authorUid,
      authorEmail: item.authorEmail,
      createdAt: item.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (item.imageUrl) payload.imageUrl = item.imageUrl;

    try {
      await setDoc(doc(db, "articles", item.articleId), payload);
      await loadOwnerArticles();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `articles/${item.articleId}`);
    }
  };

  const handleDeleteArticle = async (articleId: string) => {
    if (!ownerVerified) return;
    try {
      await deleteDoc(doc(db, "articles", articleId));
      if (editingArticle?.articleId === articleId) resetArticleForm();
      await loadOwnerArticles();
      setStatusMsg({
        type: "success",
        text: hi ? "लेख हटा दिया गया।" : "Article deleted.",
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `articles/${articleId}`);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (file && file.size > 15 * 1024 * 1024) {
      setStatusMsg({
        type: "error",
        text: hi ? "PDF फ़ाइल 15 MB से कम होनी चाहिए।" : "PDF file must be 15 MB or smaller.",
      });
      setSelectedPdfFile(null);
      return;
    }
    setSelectedPdfFile(file);
    setStatusMsg(null);
  };

  const handleSaveEpaper = async (event: FormEvent) => {
    event.preventDefault();
    if (!user || !ownerVerified) return;
    setStatusMsg(null);

    const finalTitleEn = (epaperTitleEn.trim() || epaperTitleHi.trim() || "Kal Tak E-Paper").slice(0, 180);
    const finalTitleHi = (epaperTitleHi.trim() || epaperTitleEn.trim() || "कल तक ई-पेपर").slice(0, 180);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(epaperDate)) {
      setStatusMsg({
        type: "error",
        text: hi ? "कृपया मान्य संस्करण दिनांक चुनें।" : "Please pick a valid edition date.",
      });
      return;
    }

    setSavingEpaper(true);
    try {
      let finalPdfUrl = "";
      let uploadedFileName: string | undefined;

      if (epaperSourceType === "upload") {
        if (!selectedPdfFile) {
          setStatusMsg({
            type: "error",
            text: hi ? "कृपया अपलोड करने के लिए एक PDF फ़ाइल चुनें।" : "Please choose a PDF file to upload.",
          });
          return;
        }
        try {
          const idToken = await user.getIdToken();
          const uploadRes = await safeFetchJson<{
            pdfUrl?: string;
            fileName?: string;
            error?: string;
          }>("/api/admin/epaper-upload", {
            method: "POST",
            headers: {
              "Content-Type": "application/pdf",
              Authorization: `Bearer ${idToken}`,
              "X-File-Name": encodeURIComponent(selectedPdfFile.name),
            },
            body: selectedPdfFile,
          });
          if (!uploadRes.ok || !uploadRes.data.pdfUrl) {
            setStatusMsg({
              type: "error",
              text:
                (!uploadRes.ok ? uploadRes.errorText : "") ||
                (hi ? "PDF अपलोड विफल रहा।" : "PDF upload failed."),
            });
            return;
          }
          finalPdfUrl = uploadRes.data.pdfUrl;
          uploadedFileName = uploadRes.data.fileName;
        } catch {
          setStatusMsg({
            type: "error",
            text: hi
              ? "PDF सर्वर से संपर्क नहीं हो सका। कृपया पुनः प्रयास करें।"
              : "Could not reach the PDF upload endpoint. Please try again.",
          });
          return;
        }
      } else {
        const cleanUrl = safeUrlOrRelativePdf(epaperLinkUrl);
        if (!cleanUrl) {
          setStatusMsg({
            type: "error",
            text: hi
              ? "कृपया मान्य https:// या http:// PDF लिंक दर्ज करें।"
              : "Please enter a valid https:// or http:// PDF link.",
          });
          return;
        }
        finalPdfUrl = cleanUrl;
      }

      const epaperPayload: Record<string, unknown> = {
        epaperId: "latest",
        titleEn: finalTitleEn,
        titleHi: finalTitleHi,
        editionDate: epaperDate,
        pdfUrl: finalPdfUrl.slice(0, 1500),
        sourceType: epaperSourceType,
        updatedBy: user.email || OWNER_ADMIN_EMAIL,
        updatedAt: serverTimestamp(),
      };
      if (uploadedFileName) {
        epaperPayload.fileName = uploadedFileName.slice(0, 180);
      }

      try {
        await setDoc(doc(db, "epapers", "latest"), epaperPayload);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, "epapers/latest");
      }

      setSelectedPdfFile(null);
      setStatusMsg({
        type: "success",
        text: hi
          ? "आज का ई-पेपर (PDF) अपडेट हो गया है और पाठकों के लिए उपलब्ध है।"
          : "Today's E-Paper (PDF) has been updated and is live for readers.",
      });
    } finally {
      setSavingEpaper(false);
    }
  };

  const handleRemoveEpaper = async () => {
    if (!ownerVerified) return;
    try {
      await deleteDoc(doc(db, "epapers", "latest"));
      setStatusMsg({
        type: "success",
        text: hi ? "ई-पेपर हटा दिया गया।" : "E-Paper edition removed.",
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, "epapers/latest");
    }
  };

  const handleDeleteSubscriber = async (subscriberId: string) => {
    if (!ownerVerified) return;
    try {
      await deleteDoc(doc(db, "newsletterSubscribers", subscriberId));
      setSubscribers((prev) => prev.filter((item) => item.subscriberId !== subscriberId));
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `newsletterSubscribers/${subscriberId}`
      );
    }
  };

  const filteredSubscribers = useMemo(() => {
    const q = subscriberSearch.trim().toLowerCase();
    if (!q) return subscribers;
    return subscribers.filter(
      (s) =>
        s.email.toLowerCase().includes(q) ||
        s.preferredLanguage.toLowerCase().includes(q)
    );
  }, [subscribers, subscriberSearch]);

  const handleExportSubscribersCsv = () => {
    const header = ["Email", "Preferred Edition", "Subscribed At"];
    const rows = filteredSubscribers.map((sub) => [
      csvSafeCell(sub.email),
      csvSafeCell(sub.preferredLanguage),
      csvSafeCell(formatFirestoreDate(sub.subscribedAt, false)),
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `kal-tak-subscribers-${getTodayIstDate()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSaveLiveSettings = async (event: FormEvent) => {
    event.preventDefault();
    if (!user || !ownerVerified) return;
    setStatusMsg(null);

    const trimmedUrl = customYoutubeUrl.trim();
    if (liveMode === "manual") {
      const videoId = extractYoutubeVideoId(trimmedUrl);
      if (!videoId) {
        setStatusMsg({
          type: "error",
          text: hi
            ? "कृपया एक मान्य YouTube लाइव वीडियो लिंक या ID दर्ज करें।"
            : "Please enter a valid YouTube Live watch URL or 11-character video ID.",
        });
        return;
      }
    }

    const payload: Record<string, unknown> = {
      settingId: "liveStream",
      mode: liveMode,
      updatedBy: user.email || OWNER_ADMIN_EMAIL,
      updatedAt: serverTimestamp(),
    };
    if (trimmedUrl) {
      payload.customYoutubeUrl = trimmedUrl.slice(0, 500);
    }
    if (liveStreamTitle.trim()) {
      payload.streamTitle = liveStreamTitle.trim().slice(0, 180);
    }

    setSavingLiveSetting(true);
    try {
      await setDoc(doc(db, "siteSettings", "liveStream"), payload);
      setStatusMsg({
        type: "success",
        text: hi
          ? "YouTube लाइव स्ट्रीम सेटिंग्स अपडेट हो गई हैं।"
          : "YouTube Live Stream settings updated.",
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, "siteSettings/liveStream");
    } finally {
      setSavingLiveSetting(false);
    }
  };

  if (!authReady) {
    return (
      <section className="container admin-page">
        <div className="login-loading">{hi ? "प्रमाणीकरण की जांच हो रही है..." : "Verifying access..."}</div>
      </section>
    );
  }

  if (!ownerVerified) {
    return (
      <section className="container admin-page">
        <div className="admin-locked-card">
          <span className="eyebrow">{hi ? "सीमित पहुंच" : "OWNER ACCESS ONLY"}</span>
          <h2>{hi ? "एडमिन पैनल लॉक है" : "Admin Panel Restricted"}</h2>
          <p>
            {hi
              ? `यह एडमिन पैनल केवल सत्यापित स्वामी (${OWNER_ADMIN_EMAIL}) के लिए है।`
              : `This workspace is accessible exclusively to the verified site owner (${OWNER_ADMIN_EMAIL}).`}
          </p>
          <div className="account-actions">
            {!user && (
              <button type="button" className="primary-btn" onClick={onOpenLogin}>
                {hi ? "Google से लॉगिन करें" : "Sign in with Google"}
              </button>
            )}
            <button type="button" className="secondary-btn" onClick={onBackToHome}>
              ← {hi ? "होमपेज पर लौटें" : "Back to News"}
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="container admin-page">
      <div className="admin-topbar">
        <div>
          <span className="eyebrow">{hi ? "संपादकीय एडमिन कंसोल" : "OWNER NEWSROOM CONSOLE"}</span>
          <h1>{hi ? "कल तक एडमिन पैनल" : "Kal Tak Admin Panel"}</h1>
          <p className="admin-owner-line">
            {hi ? "सत्यापित स्वामी:" : "Signed in as verified owner:"} <strong>{user?.email}</strong>
          </p>
        </div>
        <button type="button" className="back-link-btn" onClick={onBackToHome}>
          ← {hi ? "मुख्य न्यूज़पेज पर जाएं" : "Back to Live Homepage"}
        </button>
      </div>

      <div className="admin-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "articles"}
          className={activeTab === "articles" ? "admin-tab active" : "admin-tab"}
          onClick={() => {
            setActiveTab("articles");
            setStatusMsg(null);
          }}
        >
          {hi ? `लेख लिखें (${articles.length})` : `Articles (${articles.length})`}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "epaper"}
          className={activeTab === "epaper" ? "admin-tab active" : "admin-tab"}
          onClick={() => {
            setActiveTab("epaper");
            setStatusMsg(null);
          }}
        >
          {hi ? "समाचार पत्र PDF (E-Paper)" : "Daily Newspaper PDF"}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "subscribers"}
          className={activeTab === "subscribers" ? "admin-tab active" : "admin-tab"}
          onClick={() => {
            setActiveTab("subscribers");
            setStatusMsg(null);
          }}
        >
          {hi ? `सब्सक्राइबर (${subscribers.length})` : `Subscribers (${subscribers.length})`}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "live"}
          className={activeTab === "live" ? "admin-tab active" : "admin-tab"}
          onClick={() => {
            setActiveTab("live");
            setStatusMsg(null);
          }}
        >
          {hi ? "YouTube लाइव टीवी" : "YouTube Live TV"}
        </button>
      </div>

      {statusMsg && (
        <div className={`admin-banner ${statusMsg.type}`} role="status">
          {statusMsg.text}
        </div>
      )}

      {activeTab === "articles" && (
        <div className="admin-grid">
          <form className="admin-card" onSubmit={(e) => void handleSaveArticle(e)}>
            <div className="admin-card-head">
              <h2>
                {editingArticle
                  ? hi
                    ? "लेख संपादित करें"
                    : "Edit Article"
                  : hi
                  ? "नया लेख लिखें"
                  : "Write New Article"}
              </h2>
              {editingArticle && (
                <button type="button" className="secondary-btn" onClick={resetArticleForm}>
                  {hi ? "नया लिखें" : "Cancel Edit"}
                </button>
              )}
            </div>

            <div className="admin-form-row">
              <label className="admin-field">
                <span>{hi ? "श्रेणी" : "Category"}</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as NewsCategory)}
                >
                  {NEWS_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>
              <label className="admin-field">
                <span>{hi ? "बायलाइन / डेस्क" : "Source / Desk Byline"}</span>
                <input
                  type="text"
                  value={sourceName}
                  onChange={(e) => setSourceName(e.target.value)}
                  maxLength={80}
                  placeholder="Kal Tak Desk"
                />
              </label>
            </div>

            <div className="admin-form-row">
              <label className="admin-field">
                <span>{hi ? "शीर्षक (English)" : "Headline (English)"}</span>
                <input
                  type="text"
                  value={titleEn}
                  onChange={(e) => setTitleEn(e.target.value)}
                  maxLength={240}
                  placeholder="Enter headline in English..."
                />
              </label>
              <label className="admin-field">
                <span>{hi ? "शीर्षक (हिंदी)" : "Headline (Hindi)"}</span>
                <input
                  type="text"
                  value={titleHi}
                  onChange={(e) => setTitleHi(e.target.value)}
                  maxLength={240}
                  placeholder="हिंदी में शीर्षक लिखें..."
                />
              </label>
            </div>

            <div className="admin-form-row">
              <label className="admin-field">
                <span>{hi ? "सारांश (English)" : "Summary (English)"}</span>
                <textarea
                  rows={2}
                  value={summaryEn}
                  onChange={(e) => setSummaryEn(e.target.value)}
                  maxLength={600}
                  placeholder="Brief 1-2 line summary..."
                />
              </label>
              <label className="admin-field">
                <span>{hi ? "सारांश (हिंदी)" : "Summary (Hindi)"}</span>
                <textarea
                  rows={2}
                  value={summaryHi}
                  onChange={(e) => setSummaryHi(e.target.value)}
                  maxLength={600}
                  placeholder="संक्षिप्त सारांश लिखें..."
                />
              </label>
            </div>

            <div className="admin-form-row">
              <label className="admin-field">
                <span>{hi ? "पूरा लेख (English)" : "Full Story Body (English)"}</span>
                <textarea
                  rows={5}
                  value={contentEn}
                  onChange={(e) => setContentEn(e.target.value)}
                  maxLength={10000}
                  placeholder="Write the full English report..."
                />
              </label>
              <label className="admin-field">
                <span>{hi ? "पूरा लेख (हिंदी)" : "Full Story Body (Hindi)"}</span>
                <textarea
                  rows={5}
                  value={contentHi}
                  onChange={(e) => setContentHi(e.target.value)}
                  maxLength={10000}
                  placeholder="पूरी खबर हिंदी में लिखें..."
                />
              </label>
            </div>

            <label className="admin-field">
              <span>{hi ? "कवर इमेज URL (वैकल्पिक)" : "Cover Image URL (Optional)"}</span>
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                maxLength={1000}
                placeholder="https://... (leave blank for automatic category editorial photo)"
              />
            </label>

            <label className="admin-checkbox-row">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
              />
              <span>
                {hi
                  ? "होमपेज पर लाइव खबरों के साथ शीर्ष पर प्रकाशित करें"
                  : "Publish immediately at the top of the homepage alongside live news"}
              </span>
            </label>

            <button type="submit" className="primary-btn" disabled={savingArticle}>
              {savingArticle
                ? hi
                  ? "सहेजा जा रहा है..."
                  : "Saving..."
                : editingArticle
                ? hi
                  ? "लेख अपडेट करें"
                  : "Update Article"
                : hi
                ? "लेख प्रकाशित करें"
                : "Publish Article"}
            </button>
          </form>

          <div className="admin-card">
            <div className="admin-card-head">
              <h2>{hi ? "आपके लिखे लेख" : "Published & Draft Articles"}</h2>
              <button
                type="button"
                className="weather-refresh-btn"
                onClick={() => void loadOwnerArticles()}
              >
                ↻ {hi ? "रिफ्रेश" : "Refresh"}
              </button>
            </div>

            {loadingArticles ? (
              <p className="admin-muted">{hi ? "लेख लोड हो रहे हैं..." : "Loading articles..."}</p>
            ) : articles.length === 0 ? (
              <p className="admin-muted">
                {hi
                  ? "अभी तक कोई संपादकीय लेख नहीं लिखा गया है।"
                  : "No owner articles written yet. Publish your first headline on the left."}
              </p>
            ) : (
              <div className="admin-list">
                {articles.map((item) => (
                  <div className="admin-list-item" key={item.articleId}>
                    <div className="admin-list-meta">
                      <span className="story-meta-accent">{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.published ? (hi ? "लाइव" : "Live") : hi ? "ड्राफ्ट" : "Draft"}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatFirestoreDate(item.updatedAt || item.createdAt, hi)}</span>
                    </div>
                    <h3>{hi ? item.titleHi : item.titleEn}</h3>
                    <p>{hi ? item.summaryHi : item.summaryEn}</p>
                    <div className="admin-item-actions">
                      <button
                        type="button"
                        className="save-btn"
                        onClick={() => handleEditArticle(item)}
                      >
                        {hi ? "संपादित करें" : "Edit"}
                      </button>
                      <button
                        type="button"
                        className="save-btn"
                        onClick={() => void handleTogglePublished(item)}
                      >
                        {item.published
                          ? hi
                            ? "ड्राफ्ट करें"
                            : "Unpublish"
                          : hi
                          ? "लाइव करें"
                          : "Publish"}
                      </button>
                      <button
                        type="button"
                        className="save-btn danger"
                        onClick={() => void handleDeleteArticle(item.articleId)}
                      >
                        {hi ? "हटाएं" : "Delete"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "epaper" && (
        <div className="admin-grid">
          <form className="admin-card" onSubmit={(e) => void handleSaveEpaper(e)}>
            <div className="admin-card-head">
              <h2>{hi ? "दैनिक समाचार पत्र PDF अपडेट करें" : "Update Daily Newspaper PDF"}</h2>
            </div>

            <div className="admin-source-switch">
              <button
                type="button"
                className={epaperSourceType === "upload" ? "category active" : "category"}
                onClick={() => setEpaperSourceType("upload")}
              >
                {hi ? "PDF फ़ाइल अपलोड करें" : "Upload PDF File"}
              </button>
              <button
                type="button"
                className={epaperSourceType === "link" ? "category active" : "category"}
                onClick={() => setEpaperSourceType("link")}
              >
                {hi ? "PDF लिंक पेस्ट करें" : "Paste PDF Link"}
              </button>
            </div>

            <div className="admin-form-row">
              <label className="admin-field">
                <span>{hi ? "संस्करण शीर्षक (English)" : "Edition Title (English)"}</span>
                <input
                  type="text"
                  value={epaperTitleEn}
                  onChange={(e) => setEpaperTitleEn(e.target.value)}
                  maxLength={180}
                  required
                />
              </label>
              <label className="admin-field">
                <span>{hi ? "संस्करण शीर्षक (हिंदी)" : "Edition Title (Hindi)"}</span>
                <input
                  type="text"
                  value={epaperTitleHi}
                  onChange={(e) => setEpaperTitleHi(e.target.value)}
                  maxLength={180}
                />
              </label>
            </div>

            <label className="admin-field">
              <span>{hi ? "संस्करण दिनांक" : "Edition Date"}</span>
              <input
                type="date"
                value={epaperDate}
                onChange={(e) => setEpaperDate(e.target.value)}
                required
              />
            </label>

            {epaperSourceType === "upload" ? (
              <label className="admin-field">
                <span>{hi ? "PDF फ़ाइल चुनें (अधिकतम 15 MB)" : "Choose PDF File (Max 15 MB)"}</span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleFileChange}
                  className="admin-file-input"
                />
                {selectedPdfFile && (
                  <small className="admin-muted">
                    {selectedPdfFile.name} ({Math.round(selectedPdfFile.size / 1024)} KB)
                  </small>
                )}
              </label>
            ) : (
              <label className="admin-field">
                <span>
                  {hi
                    ? "PDF लिंक (Google Drive या सीधा .pdf लिंक)"
                    : "PDF Link (Google Drive share URL or direct HTTPS .pdf link)"}
                </span>
                <input
                  type="url"
                  value={epaperLinkUrl}
                  onChange={(e) => setEpaperLinkUrl(e.target.value)}
                  maxLength={1500}
                  placeholder="https://drive.google.com/file/d/... or https://.../epaper.pdf"
                  required
                />
              </label>
            )}

            <button type="submit" className="primary-btn" disabled={savingEpaper}>
              {savingEpaper
                ? hi
                  ? "ई-पेपर अपडेट हो रहा है..."
                  : "Publishing E-Paper..."
                : hi
                ? "ई-पेपर लाइव करें"
                : "Publish Today's E-Paper"}
            </button>
          </form>

          <div className="admin-card">
            <div className="admin-card-head">
              <h2>{hi ? "वर्तमान लाइव ई-पेपर" : "Current Live E-Paper"}</h2>
            </div>

            {latestEpaper ? (
              <div className="admin-epaper-preview">
                <div className="admin-list-meta">
                  <span className="story-meta-accent">{latestEpaper.editionDate}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {latestEpaper.sourceType === "upload"
                      ? hi
                        ? "अपलोडेड फ़ाइल"
                        : "Uploaded PDF"
                      : hi
                      ? "बाहरी लिंक"
                      : "External Link"}
                  </span>
                </div>
                <h3>{hi ? latestEpaper.titleHi : latestEpaper.titleEn}</h3>
                {latestEpaper.fileName && <p className="admin-muted">{latestEpaper.fileName}</p>}
                <p className="admin-muted">
                  {hi ? "अंतिम अपडेट:" : "Updated:"}{" "}
                  {formatFirestoreDate(latestEpaper.updatedAt, hi)}
                </p>
                <div className="admin-item-actions">
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={onOpenEpaperPreview}
                  >
                    {hi ? "ई-पेपर देखें" : "Preview E-Paper"}
                  </button>
                  <button
                    type="button"
                    className="save-btn danger"
                    onClick={() => void handleRemoveEpaper()}
                  >
                    {hi ? "हटाएं" : "Remove Edition"}
                  </button>
                </div>
              </div>
            ) : (
              <p className="admin-muted">
                {hi
                  ? "अभी कोई ई-पेपर PDF प्रकाशित नहीं है।"
                  : "No daily newspaper PDF is currently published."}
              </p>
            )}
          </div>
        </div>
      )}

      {activeTab === "subscribers" && (
        <div className="admin-card">
          <div className="admin-card-head">
            <div>
              <h2>{hi ? "न्यूज़लेटर सब्सक्राइबर सूची" : "Newsletter Subscribers"}</h2>
              <p className="admin-muted">
                {hi
                  ? `कुल ${subscribers.length} पाठक दैनिक खबरों के लिए पंजीकृत हैं।`
                  : `${subscribers.length} total readers subscribed for daily headlines.`}
              </p>
            </div>
            <div className="admin-item-actions">
              <button
                type="button"
                className="weather-refresh-btn"
                onClick={() => void loadSubscribers()}
              >
                ↻ {hi ? "रिफ्रेश" : "Refresh"}
              </button>
              <button
                type="button"
                className="primary-btn"
                onClick={handleExportSubscribersCsv}
                disabled={filteredSubscribers.length === 0}
              >
                {hi ? "CSV डाउनलोड करें" : "Export CSV"}
              </button>
            </div>
          </div>

          <div className="admin-subscriber-toolbar">
            <input
              type="search"
              value={subscriberSearch}
              onChange={(e) => setSubscriberSearch(e.target.value)}
              placeholder={hi ? "ईमेल से खोजें..." : "Filter subscribers by email..."}
              className="admin-filter-input"
            />
          </div>

          {loadingSubscribers ? (
            <p className="admin-muted">
              {hi ? "सब्सक्राइबर लोड हो रहे हैं..." : "Loading subscribers..."}
            </p>
          ) : filteredSubscribers.length === 0 ? (
            <p className="admin-muted">
              {hi ? "कोई सब्सक्राइबर नहीं मिला।" : "No newsletter subscribers found."}
            </p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>{hi ? "ईमेल पता" : "Email"}</th>
                    <th>{hi ? "पसंदीदा भाषा" : "Edition"}</th>
                    <th>{hi ? "सदस्यता तिथि" : "Subscribed"}</th>
                    <th>{hi ? "कार्रवाई" : "Action"}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSubscribers.map((sub) => (
                    <tr key={sub.subscriberId}>
                      <td>{sub.email}</td>
                      <td>
                        {sub.preferredLanguage === "hi"
                          ? "हिंदी"
                          : sub.preferredLanguage === "both"
                          ? hi
                            ? "दोनों"
                            : "Both"
                          : "English"}
                      </td>
                      <td>{formatFirestoreDate(sub.subscribedAt, hi)}</td>
                      <td>
                        <button
                          type="button"
                          className="save-btn danger"
                          onClick={() => void handleDeleteSubscriber(sub.subscriberId)}
                        >
                          {hi ? "हटाएं" : "Remove"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === "live" && (
        <div className="admin-grid">
          <form className="admin-card" onSubmit={(e) => void handleSaveLiveSettings(e)}>
            <div className="admin-card-head">
              <h2>{hi ? "YouTube लाइव स्ट्रीम नियंत्रण" : "YouTube Live Stream Control"}</h2>
            </div>
            <p className="admin-muted">
              {hi
                ? "ऑटो-डिटेक्ट मोड में जैसे ही आप @metrixgaming-br पर YouTube लाइव शुरू करेंगे, स्ट्रीम आपकी वेबसाइट पर स्वतः चल जाएगी। आप चाहें तो यहाँ किसी खास लाइव लिंक को मैन्युअल रूप से भी पिन कर सकते हैं।"
                : "In Auto-Detect mode, whenever you start a live stream on @metrixgaming-br, your website automatically detects and embeds it live. You can also paste any specific live URL here to show immediately."}
            </p>

            <div className="admin-source-switch">
              <button
                type="button"
                className={liveMode === "auto" ? "category active" : "category"}
                onClick={() => setLiveMode("auto")}
              >
                {hi ? "ऑटो-डिटेक्ट (@metrixgaming-br)" : "Auto-Detect (@metrixgaming-br)"}
              </button>
              <button
                type="button"
                className={liveMode === "manual" ? "category active" : "category"}
                onClick={() => setLiveMode("manual")}
              >
                {hi ? "मैन्युअल YouTube लिंक पिन करें" : "Manual Live Video URL"}
              </button>
              <button
                type="button"
                className={liveMode === "off" ? "category active" : "category"}
                onClick={() => setLiveMode("off")}
              >
                {hi ? "होमपेज बैनर छुपाएं" : "Hide Homepage Strip"}
              </button>
            </div>

            <label className="admin-field">
              <span>{hi ? "YouTube लाइव लिंक या वीडियो ID (मैन्युअल मोड के लिए)" : "YouTube Live URL or Video ID (for Manual mode)"}</span>
              <input
                type="text"
                value={customYoutubeUrl}
                onChange={(e) => setCustomYoutubeUrl(e.target.value)}
                maxLength={500}
                placeholder="https://www.youtube.com/watch?v=... or https://youtube.com/live/..."
              />
            </label>

            <label className="admin-field">
              <span>{hi ? "कस्टम लाइव शीर्षक (वैकल्पिक)" : "Custom Broadcast Title (Optional)"}</span>
              <input
                type="text"
                value={liveStreamTitle}
                onChange={(e) => setLiveStreamTitle(e.target.value)}
                maxLength={180}
                placeholder={hi ? "लाइव समाचार / स्ट्रीम..." : "Live Broadcast on Kal Tak"}
              />
            </label>

            <button type="submit" className="primary-btn" disabled={savingLiveSetting}>
              {savingLiveSetting
                ? hi
                  ? "सहेजा जा रहा है..."
                  : "Saving..."
                : hi
                ? "लाइव सेटिंग सहेजें"
                : "Save Live Stream Settings"}
            </button>
          </form>

          <div className="admin-card">
            <div className="admin-card-head">
              <h2>{hi ? "जुड़ा हुआ YouTube चैनल" : "Connected YouTube Channel"}</h2>
            </div>
            <div className="admin-epaper-preview">
              <div className="admin-list-meta">
                <span className="story-meta-accent">@metrixgaming-br</span>
                <span aria-hidden="true">·</span>
                <span>{liveMode.toUpperCase()}</span>
              </div>
              <h3>MetrixGaming</h3>
              <p className="admin-muted">
                Channel ID: UC609W4TeLiKtv8oLsratzXw
              </p>
              <a
                href="https://youtube.com/@metrixgaming-br?si=3l_pdnwMedI03u1e"
                target="_blank"
                rel="noopener noreferrer"
                className="primary-btn"
              >
                {hi ? "YouTube चैनल खोलें ↗" : "Open YouTube Channel ↗"}
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
