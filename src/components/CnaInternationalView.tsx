import { useMemo, useState } from "react";
import type { CnaFeedItem, Language } from "../types/editorial";

type CnaInternationalViewProps = {
  language: Language;
  items: CnaFeedItem[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onOpenStory: (item: CnaFeedItem) => void;
  onBackToHome: () => void;
  isArticleSaved: (id: string) => boolean;
  onToggleSave: (item: CnaFeedItem) => void;
};

const CNA_SECTIONS = ["All", "Asia", "World", "Business", "Singapore", "Sport", "Lifestyle"];

function formatTime(isoDate: string, hi: boolean): string {
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return hi ? "अभी" : "Just now";
  const diffMin = Math.max(1, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 60) return hi ? `${diffMin} मिनट पहले` : `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return hi ? `${diffHr} घंटे पहले` : `${diffHr} hr ago`;
  return new Intl.DateTimeFormat(hi ? "hi-IN" : "en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(ts));
}

export default function CnaInternationalView({
  language,
  items,
  loading,
  error,
  onRefresh,
  onOpenStory,
  onBackToHome,
  isArticleSaved,
  onToggleSave,
}: CnaInternationalViewProps) {
  const hi = language === "hi";
  const [section, setSection] = useState<string>("All");
  const [search, setSearch] = useState<string>("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesSec =
        section === "All" || item.section.toLowerCase() === section.toLowerCase();
      const matchesSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return matchesSec && matchesSearch;
    });
  }, [items, section, search]);

  const leadStory = filtered[0] || null;
  const topStories = filtered.slice(1, 5);
  const gridStories = filtered.length > 5 ? filtered.slice(5) : filtered.slice(1);

  return (
    <section className="container cna-page">
      <div className="cna-masthead">
        <div>
          <span className="eyebrow">
            {hi ? "मिरर्ड इंटरनेशनल डेस्क" : "CHANNEL NEWSASIA · INTERNATIONAL EDITION"}
          </span>
          <h1>CNA International</h1>
          <p className="admin-owner-line">
            {hi
              ? "एशिया, सिंगापुर और विश्व की ताज़ा खबरें अब सीधे कल तक पर पढ़ें — किसी भी खबर को खोलकर पूरी रिपोर्ट यहीं देखें।"
              : "Live Asia, Singapore, Business, and World coverage integrated directly inside Kal Tak. Click any story to read the full report right here."}
          </p>
        </div>
        <div className="live-strip-actions">
          <button type="button" className="weather-refresh-btn" onClick={onRefresh}>
            ↻ {hi ? "ताज़ा करें" : "Refresh CNA Feed"}
          </button>
          <a
            href="https://www.channelnewsasia.com/international"
            target="_blank"
            rel="noopener noreferrer"
            className="secondary-btn"
          >
            channelnewsasia.com ↗
          </a>
          <button type="button" className="back-link-btn" onClick={onBackToHome}>
            ← {hi ? "होमपेज" : "Back to Home"}
          </button>
        </div>
      </div>

      <div className="cna-toolbar">
        <div className="categories" style={{ margin: 0 }}>
          {CNA_SECTIONS.map((sec) => (
            <button
              key={sec}
              type="button"
              className={section === sec ? "category active" : "category"}
              onClick={() => setSection(sec)}
            >
              {sec}
            </button>
          ))}
        </div>
        <label className="search-box">
          <span>⌕</span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={hi ? "CNA खबरें खोजें..." : "Search CNA stories..."}
          />
        </label>
      </div>

      {loading ? (
        <div className="hero-loading-skeleton">
          {hi ? "CNA International की ताज़ा खबरें लोड हो रही हैं..." : "Loading CNA International headlines..."}
        </div>
      ) : error && items.length === 0 ? (
        <div className="empty-state">
          <p>{error}</p>
          <button type="button" className="primary-btn" onClick={onRefresh} style={{ marginTop: 14 }}>
            {hi ? "पुनः प्रयास करें" : "Retry"}
          </button>
        </div>
      ) : !leadStory ? (
        <div className="empty-state">
          {hi ? "इस श्रेणी में कोई खबर नहीं मिली।" : "No CNA International stories matched your filter."}
        </div>
      ) : (
        <>
          <div className="lead-story-grid" style={{ marginBottom: 34 }}>
            <article className="lead-story-card">
              {leadStory.image && (
                <div
                  className="lead-story-media"
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenStory(leadStory)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") onOpenStory(leadStory);
                  }}
                >
                  <img src={leadStory.image} alt={leadStory.title} referrerPolicy="no-referrer" />
                </div>
              )}
              <div className="lead-story-body">
                <div className="story-meta-line">
                  <span className="story-meta-accent">{leadStory.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>CNA International</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatTime(leadStory.publishedAt, hi)}</span>
                </div>
                <h1 onClick={() => onOpenStory(leadStory)}>{leadStory.title}</h1>
                <p>{leadStory.description}</p>
                <div className="card-actions">
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={() => onOpenStory(leadStory)}
                  >
                    {hi ? "पूरी खबर यहीं खोलें" : "Open Full News"} →
                  </button>
                  <button
                    type="button"
                    className={isArticleSaved(leadStory.id) ? "save-btn saved" : "save-btn"}
                    onClick={() => onToggleSave(leadStory)}
                  >
                    {isArticleSaved(leadStory.id)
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

            <aside className="digest-sidebar">
              <div className="digest-header">
                <span className="eyebrow">TOP INTERNATIONAL</span>
                <h2>{hi ? "प्रमुख सुर्खियां" : "Asia & World Digest"}</h2>
              </div>
              <div className="digest-list">
                {topStories.map((item, idx) => (
                  <button
                    type="button"
                    key={item.id}
                    className="digest-item"
                    onClick={() => onOpenStory(item)}
                  >
                    <span className="digest-num">0{idx + 1}.</span>
                    <span className="digest-text">
                      <strong>{item.title}</strong>
                      <small>
                        {item.category} · {formatTime(item.publishedAt, hi)}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
            </aside>
          </div>

          <div className="news-grid">
            {gridStories.map((item) => {
              const saved = isArticleSaved(item.id);
              return (
                <article className="news-card" key={item.id}>
                  {item.image && (
                    <div
                      className="news-image"
                      role="button"
                      tabIndex={0}
                      onClick={() => onOpenStory(item)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") onOpenStory(item);
                      }}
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
                      <span>CNA</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTime(item.publishedAt, hi)}</span>
                    </div>
                    <h3 onClick={() => onOpenStory(item)}>{item.title}</h3>
                    <p>{item.description}</p>
                    <div className="card-actions">
                      <button
                        type="button"
                        className="read-more"
                        onClick={() => onOpenStory(item)}
                      >
                        {hi ? "खबर खोलें" : "Open News"} →
                      </button>
                      <button
                        type="button"
                        className={saved ? "save-btn saved" : "save-btn"}
                        onClick={() => onToggleSave(item)}
                      >
                        {saved ? (hi ? "★ सहेजी गई" : "★ Saved") : hi ? "☆ सहेजें" : "☆ Save"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
