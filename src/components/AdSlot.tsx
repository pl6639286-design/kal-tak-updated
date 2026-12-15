import { useEffect, useRef } from "react";

type Language = "en" | "hi";
type AdPlacement = "top" | "infeed" | "footer";

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

const CLIENT_ID_PATTERN = /^ca-pub-\d{10,20}$/;
const DEFAULT_ADSENSE_CLIENT_ID = "ca-pub-9896820430349644";

type AdSlotProps = {
  placement: AdPlacement;
  language: Language;
  className?: string;
};

export default function AdSlot({ placement, language, className = "" }: AdSlotProps) {
  const hi = language === "hi";
  const pushedRef = useRef(false);

  const rawClientId = (import.meta.env.VITE_ADSENSE_CLIENT_ID as string | undefined)?.trim() || "";
  const clientId = CLIENT_ID_PATTERN.test(rawClientId) ? rawClientId : DEFAULT_ADSENSE_CLIENT_ID;

  const slotMap: Record<AdPlacement, string> = {
    top: ((import.meta.env.VITE_ADSENSE_SLOT_TOP as string | undefined) || "").trim(),
    infeed: ((import.meta.env.VITE_ADSENSE_SLOT_INFEED as string | undefined) || "").trim(),
    footer: ((import.meta.env.VITE_ADSENSE_SLOT_FOOTER as string | undefined) || "").trim(),
  };
  const slotId = slotMap[placement];
  const canRenderLiveAd = Boolean(clientId && /^\d{6,20}$/.test(slotId));

  useEffect(() => {
    if (!clientId) return;

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]'
    );
    if (!existingScript) {
      const script = document.createElement("script");
      script.async = true;
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
      script.crossOrigin = "anonymous";
      script.dataset.kaltakAdsense = "true";
      document.head.appendChild(script);
    }

    if (canRenderLiveAd && !pushedRef.current) {
      try {
        window.adsbygoogle = window.adsbygoogle || [];
        window.adsbygoogle.push({});
        pushedRef.current = true;
      } catch (err) {
        console.warn("AdSense push skipped:", err);
      }
    }
  }, [clientId, canRenderLiveAd]);

  if (canRenderLiveAd) {
    return (
      <div
        className={`ad-slot ad-slot-live ${className}`.trim()}
        aria-label={hi ? "विज्ञापन" : "Advertisement"}
      >
        <span className="ad-label">{hi ? "विज्ञापन" : "Advertisement"}</span>
        <ins
          className="adsbygoogle"
          style={{ display: "block", width: "100%" }}
          data-ad-client={clientId}
          data-ad-slot={slotId}
          data-ad-format={placement === "infeed" ? "fluid" : "auto"}
          data-full-width-responsive="true"
        />
      </div>
    );
  }

  return (
    <aside
      className={`ad-slot ${className}`.trim()}
      aria-label={hi ? "Google विज्ञापन स्थान" : "Google AdSense placement"}
    >
      <span className="ad-label">GOOGLE ADSENSE · {hi ? "विज्ञापन" : "ADVERTISEMENT"}</span>
      <small>
        {placement === "top"
          ? hi
            ? "लीडरबोर्ड विज्ञापन बैनर (728×90 / रिस्पॉन्सिव)"
            : "Leaderboard Ad Unit (728×90 / Responsive)"
          : placement === "infeed"
          ? hi
            ? "इन-फ़ीड नेटिव विज्ञापन यूनिट"
            : "In-Feed Native Ad Unit"
          : hi
          ? "फुटर डिस्प्ले विज्ञापन यूनिट"
          : "Footer Display Ad Unit"}
      </small>
    </aside>
  );
}
