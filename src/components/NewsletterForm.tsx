import { useEffect, useState, type FormEvent } from "react";
import { db, doc, serverTimestamp, setDoc } from "../firebase";
import type { Language } from "../types/editorial";

type NewsletterFormProps = {
  language: Language;
};

type PreferredEdition = "en" | "hi" | "both";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const digest = await window.crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export default function NewsletterForm({ language }: NewsletterFormProps) {
  const hi = language === "hi";
  const [email, setEmail] = useState("");
  const [preferredLanguage, setPreferredLanguage] = useState<PreferredEdition>(language);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "info" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setPreferredLanguage((prev) => (prev === "both" ? "both" : language));
  }, [language]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (
      normalizedEmail.length < 5 ||
      normalizedEmail.length > 254 ||
      !EMAIL_PATTERN.test(normalizedEmail)
    ) {
      setFeedback({
        type: "error",
        text: hi
          ? "कृपया एक मान्य ईमेल पता दर्ज करें।"
          : "Please enter a valid email address.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const subscriberId = await sha256Hex(normalizedEmail);
      await setDoc(doc(db, "newsletterSubscribers", subscriberId), {
        subscriberId,
        email: normalizedEmail,
        preferredLanguage,
        subscribedAt: serverTimestamp(),
      });

      setEmail("");
      setFeedback({
        type: "success",
        text: hi
          ? "धन्यवाद! आप दैनिक प्रमुख खबरों के न्यूज़लेटर से जुड़ गए हैं।"
          : "Subscribed! You will receive Kal Tak daily top headlines.",
      });
    } catch (err: any) {
      const code = typeof err?.code === "string" ? err.code : "";
      if (code === "permission-denied" || code === "already-exists") {
        setFeedback({
          type: "info",
          text: hi
            ? "यह ईमेल पहले से ही हमारे दैनिक न्यूज़लेटर के लिए पंजीकृत है।"
            : "This email is already subscribed to Kal Tak daily headlines.",
        });
      } else {
        setFeedback({
          type: "error",
          text: hi
            ? "सदस्यता सहेजी नहीं जा सकी। कृपया थोड़ी देर बाद पुनः प्रयास करें।"
            : "Could not complete subscription right now. Please try again.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="newsletter-box">
      <strong>{hi ? "दैनिक हेडलाइंस न्यूज़लेटर" : "Daily Headlines Newsletter"}</strong>
      <p>
        {hi
          ? "हर सुबह देश और दुनिया की बड़ी सुर्खियां सीधे अपने ईमेल पर पाएं।"
          : "Get top Indian and world headlines delivered to your inbox daily."}
      </p>
      <form className="newsletter-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
        <div className="newsletter-input-row">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={hi ? "आपका ईमेल पता..." : "Enter your email address..."}
            aria-label={hi ? "न्यूज़लेटर के लिए ईमेल पता" : "Email address for daily headlines"}
            maxLength={254}
            required
          />
          <button type="submit" className="newsletter-submit-btn" disabled={submitting}>
            {submitting
              ? hi
                ? "जुड़ रहा है..."
                : "Joining..."
              : hi
              ? "सदस्य बनें"
              : "Subscribe"}
          </button>
        </div>

        <div className="newsletter-lang-row">
          <span>{hi ? "संस्करण:" : "Edition:"}</span>
          {(["en", "hi", "both"] as PreferredEdition[]).map((opt) => (
            <button
              key={opt}
              type="button"
              className={preferredLanguage === opt ? "newsletter-lang-btn active" : "newsletter-lang-btn"}
              onClick={() => setPreferredLanguage(opt)}
            >
              {opt === "en" ? "English" : opt === "hi" ? "हिंदी" : hi ? "दोनों" : "Both"}
            </button>
          ))}
        </div>
      </form>

      {feedback && (
        <div className={`newsletter-feedback ${feedback.type}`} role="status">
          {feedback.text}
        </div>
      )}
    </div>
  );
}
