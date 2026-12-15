import { getEmbeddablePdfUrl, safeUrlOrRelativePdf, type EPaperEditionDoc, type Language } from "../types/editorial";

type EPaperModalProps = {
  language: Language;
  epaper: EPaperEditionDoc;
  onClose: () => void;
};

export default function EPaperModal({ language, epaper, onClose }: EPaperModalProps) {
  const hi = language === "hi";
  const safeHref = safeUrlOrRelativePdf(epaper.pdfUrl);
  const embedSrc = getEmbeddablePdfUrl(epaper.pdfUrl);
  const title = (hi ? epaper.titleHi : epaper.titleEn) || epaper.titleEn || epaper.titleHi;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="epaper-modal" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="close-btn"
          onClick={onClose}
          aria-label={hi ? "ई-पेपर बंद करें" : "Close E-Paper viewer"}
        >
          ×
        </button>

        <div className="epaper-modal-header">
          <div>
            <span className="eyebrow">{hi ? "दैनिक समाचार पत्र (PDF)" : "DAILY NEWSPAPER E-PAPER"}</span>
            <h2>{title}</h2>
            <p className="epaper-meta-line">
              {epaper.editionDate}
              {epaper.fileName ? ` · ${epaper.fileName}` : ""}
            </p>
          </div>
          {safeHref && (
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="primary-btn"
            >
              {hi ? "PDF खोलें / डाउनलोड करें ↗" : "Open / Download PDF ↗"}
            </a>
          )}
        </div>

        {embedSrc ? (
          <div className="epaper-frame-wrap">
            <iframe
              src={embedSrc}
              title={title}
              className="epaper-iframe"
            />
          </div>
        ) : (
          <div className="empty-state">
            {hi ? "PDF लिंक मान्य नहीं है।" : "The E-Paper PDF URL is unavailable."}
          </div>
        )}
      </div>
    </div>
  );
}
