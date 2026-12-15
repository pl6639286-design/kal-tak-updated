import { useState } from "react";
import {
  extractYoutubeVideoId,
  type Language,
  type SiteLiveSettingDoc,
  type YouTubeLiveStatus,
} from "../types/editorial";

type YouTubeLiveSectionProps = {
  language: Language;
  liveStatus: YouTubeLiveStatus | null;
  liveSetting: SiteLiveSettingDoc | null;
  fullPage?: boolean;
  onRefresh: () => void;
  onOpenLiveTvPage?: () => void;
  onBackToHome?: () => void;
};

export default function YouTubeLiveSection({
  language,
  liveStatus,
  liveSetting,
  fullPage = false,
  onRefresh,
  onOpenLiveTvPage,
  onBackToHome,
}: YouTubeLiveSectionProps) {
  const hi = language === "hi";
  const [selectedReplayId, setSelectedReplayId] = useState<string>("");
  const [collapsed, setCollapsed] = useState(false);

  const manualVideoId =
    liveSetting?.mode === "manual" && liveSetting.customYoutubeUrl
      ? extractYoutubeVideoId(liveSetting.customYoutubeUrl)
      : "";

  const isModeOff = liveSetting?.mode === "off";
  const isLiveNow =
    !isModeOff && (Boolean(manualVideoId) || Boolean(liveStatus?.isLive && liveStatus?.liveVideoId));

  const activeLiveVideoId = manualVideoId || (liveStatus?.isLive ? liveStatus.liveVideoId : "");
  const activeStreamTitle =
    (manualVideoId && liveSetting?.streamTitle) ||
    liveStatus?.liveTitle ||
    (hi ? "कल तक / MetrixGaming लाइव स्ट्रीम" : "MetrixGaming Live Broadcast");

  const recentVideos = liveStatus?.recentVideos || [];
  const channelUrl =
    liveStatus?.channelUrl || "https://youtube.com/@metrixgaming-br?si=3l_pdnwMedI03u1e";

  const activeEmbedVideoId =
    activeLiveVideoId || selectedReplayId || recentVideos[0]?.videoId || "";
  const activeEmbedTitle =
    activeLiveVideoId
      ? activeStreamTitle
      : recentVideos.find((v) => v.videoId === activeEmbedVideoId)?.title ||
        (hi ? "नवीनतम यूट्यूब स्ट्रीम" : "Latest Channel Broadcast");

  if (!fullPage) {
    if (isModeOff) return null;

    if (!isLiveNow) {
      return (
        <section className="container live-strip-wrap">
          <div className="live-offline-strip">
            <div className="live-strip-left">
              <span className="live-status-tag offline">
                {hi ? "यूट्यूब लाइव टीवी" : "YOUTUBE LIVE TV"}
              </span>
              <span className="live-strip-text">
                {hi
                  ? "लाइव स्ट्रीम चालू होते ही यहाँ स्वतः चलने लगेगी (@metrixgaming-br)।"
                  : "Live stream from @metrixgaming-br appears here automatically whenever you go live."}
              </span>
            </div>
            <div className="live-strip-actions">
              {onOpenLiveTvPage && (
                <button
                  type="button"
                  className="epaper-pill-btn"
                  onClick={onOpenLiveTvPage}
                >
                  ▶ {hi ? "लाइव टीवी और वीडियो देखें" : "Open Live TV & Streams"}
                </button>
              )}
              <button
                type="button"
                className="weather-refresh-btn"
                onClick={onRefresh}
                title={hi ? "लाइव स्थिति जांचें" : "Check live status"}
              >
                ↻ {hi ? "जांचें" : "Check Live"}
              </button>
            </div>
          </div>
        </section>
      );
    }

    return (
      <section className="container live-theater-wrap" aria-label="YouTube Live Stream">
        <div className="live-theater-card">
          <div className="live-theater-head">
            <div className="live-head-left">
              <span className="live-status-tag online">
                <span className="live-pulse-dot" aria-hidden="true" />
                {hi ? "अभी लाइव" : "LIVE NOW"}
              </span>
              <div>
                <h2>{activeStreamTitle}</h2>
                <p>
                  {liveStatus?.channelTitle || "MetrixGaming"} ({liveStatus?.channelHandle || "@metrixgaming-br"})
                </p>
              </div>
            </div>
            <div className="live-strip-actions">
              <button
                type="button"
                className="weather-refresh-btn"
                onClick={() => setCollapsed((prev) => !prev)}
              >
                {collapsed ? (hi ? "खोलें" : "Expand Player") : hi ? "छोटा करें" : "Minimize"}
              </button>
              <a
                href={`https://www.youtube.com/watch?v=${activeLiveVideoId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="epaper-pill-btn"
              >
                YouTube ↗
              </a>
            </div>
          </div>

          {!collapsed && activeLiveVideoId && (
            <div className="live-iframe-box">
              <iframe
                src={`https://www.youtube.com/embed/${activeLiveVideoId}?rel=0`}
                title={activeStreamTitle}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            </div>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="container live-page">
      <div className="admin-topbar">
        <div>
          <span className="eyebrow">
            {isLiveNow
              ? hi
                ? "लाइव प्रसारण जारी है"
                : "LIVE BROADCAST ON AIR"
              : hi
              ? "यूट्यूब लाइव टीवी और हाल की स्ट्रीम्स"
              : "YOUTUBE LIVE TV & BROADCASTS"}
          </span>
          <h1>{liveStatus?.channelTitle || "MetrixGaming"} Live</h1>
          <p className="admin-owner-line">
            {isLiveNow
              ? hi
                ? "आपकी लाइव स्ट्रीम अभी वेबसाइट पर चल रही है।"
                : "Live stream is currently active on Kal Tak."
              : hi
              ? "जब आप YouTube पर लाइव आएंगे तो स्ट्रीम यहाँ स्वतः चलने लगेगी। तब तक हाल के प्रसारण देखें।"
              : "Auto-switches to your live broadcast the moment you go live on YouTube. Watch recent streams below."}
          </p>
        </div>
        <div className="live-strip-actions">
          <button type="button" className="weather-refresh-btn" onClick={onRefresh}>
            ↻ {hi ? "लाइव स्थिति जांचें" : "Check Live Status"}
          </button>
          <a
            href={channelUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="primary-btn"
          >
            {hi ? "YouTube चैनल खोलें ↗" : "Open YouTube Channel ↗"}
          </a>
          {onBackToHome && (
            <button type="button" className="back-link-btn" onClick={onBackToHome}>
              ← {hi ? "होमपेज पर लौटें" : "Back to News"}
            </button>
          )}
        </div>
      </div>

      <div className="live-theater-card">
        <div className="live-theater-head">
          <div className="live-head-left">
            <span className={isLiveNow ? "live-status-tag online" : "live-status-tag offline"}>
              {isLiveNow && <span className="live-pulse-dot" aria-hidden="true" />}
              {isLiveNow ? (hi ? "अभी लाइव" : "LIVE NOW") : hi ? "हालिया प्रसारण" : "LATEST STREAM"}
            </span>
            <div>
              <h2>{activeEmbedTitle}</h2>
              <p>{liveStatus?.channelHandle || "@metrixgaming-br"}</p>
            </div>
          </div>
        </div>

        {activeEmbedVideoId ? (
          <div className="live-iframe-box">
            <iframe
              src={`https://www.youtube.com/embed/${activeEmbedVideoId}?rel=0`}
              title={activeEmbedTitle}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          </div>
        ) : (
          <div className="empty-state">
            {hi ? "अभी कोई वीडियो उपलब्ध नहीं है।" : "No stream video available right now."}
          </div>
        )}
      </div>

      {recentVideos.length > 0 && (
        <div className="live-recent-section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">{hi ? "पिछले लाइव व वीडियो" : "RECENT BROADCASTS"}</span>
              <h2>{hi ? "चैनल के ताज़ा स्ट्रीम" : "Recent Channel Streams"}</h2>
            </div>
          </div>
          <div className="news-grid">
            {recentVideos.map((vid) => {
              const isPlaying = vid.videoId === activeEmbedVideoId;
              return (
                <article className="news-card" key={vid.videoId}>
                  <div
                    className="news-image"
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedReplayId(vid.videoId)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") setSelectedReplayId(vid.videoId);
                    }}
                  >
                    <img src={vid.thumbnail} alt={vid.title} loading="lazy" />
                  </div>
                  <div className="news-content">
                    <div className="story-meta-line">
                      <span className="story-meta-accent">
                        {isPlaying ? (hi ? "चल रहा है" : "Playing") : "YouTube"}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {new Intl.DateTimeFormat(hi ? "hi-IN" : "en-IN", {
                          day: "numeric",
                          month: "short",
                          timeZone: "Asia/Kolkata",
                        }).format(new Date(vid.publishedAt))}
                      </span>
                    </div>
                    <h3 onClick={() => setSelectedReplayId(vid.videoId)}>{vid.title}</h3>
                    <div className="card-actions">
                      <button
                        type="button"
                        className="read-more"
                        onClick={() => {
                          setSelectedReplayId(vid.videoId);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                      >
                        {isPlaying
                          ? hi
                            ? "अभी प्ले हो रहा है"
                            : "Now Playing"
                          : hi
                          ? "यहीं देखें ▶"
                          : "Watch Here ▶"}
                      </button>
                      <a
                        href={`https://www.youtube.com/watch?v=${vid.videoId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="save-btn"
                      >
                        YouTube ↗
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
