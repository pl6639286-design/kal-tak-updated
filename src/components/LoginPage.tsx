import { useState } from "react";
import { auth, googleProvider, signInWithPopup, signOut, type User } from "../firebase";
import { isVerifiedOwner } from "../types/editorial";

type Language = "en" | "hi";

type LoginPageProps = {
  language: Language;
  user: User | null;
  authReady: boolean;
  savedCount: number;
  promptReason?: string | null;
  onBackToHome: () => void;
  onOpenAdmin?: () => void;
};

export default function LoginPage({
  language,
  user,
  authReady,
  savedCount,
  promptReason,
  onBackToHome,
  onOpenAdmin,
}: LoginPageProps) {
  const hi = language === "hi";
  const ownerVerified = isVerifiedOwner(user);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showNewTabHelp, setShowNewTabHelp] = useState(false);

  const handleGoogleLogin = async () => {
    setBusy(true);
    setErrorMessage(null);
    setShowNewTabHelp(false);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const authErr = err as { code?: string; message?: string };
      const code = authErr?.code || "";
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        setErrorMessage(
          hi
            ? "लॉगिन विंडो बंद कर दी गई। कृपया दोबारा प्रयास करें।"
            : "Sign-in window was closed. Please try again."
        );
      } else if (code === "auth/popup-blocked") {
        setShowNewTabHelp(true);
        setErrorMessage(
          hi
            ? "ब्राउज़र ने लॉगिन पॉपअप ब्लॉक कर दिया है। पॉपअप की अनुमति दें या नीचे नए टैब में खोलें।"
            : "Popup was blocked by your browser. Allow popups or open Kal Tak in a new tab below to sign in."
        );
      } else if (code === "auth/unauthorized-domain") {
        const host = typeof window !== "undefined" ? window.location.hostname : "";
        setErrorMessage(
          hi
            ? `यह डोमेन (${host}) Firebase लॉगिन के लिए अधिकृत नहीं है। Firebase Console → Authentication → Settings → Authorized domains में "${host}" जोड़ें। (${code})`
            : `This domain (${host}) is not authorized in Firebase Auth. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains. (${code})`
        );
      } else if (
        code === "auth/internal-error" ||
        code === "auth/web-storage-unsupported" ||
        code === "auth/operation-not-supported-in-this-environment"
      ) {
        setShowNewTabHelp(true);
        setErrorMessage(
          hi
            ? `एम्बेडेड प्रीव्यू में ब्राउज़र ने लॉगिन सत्र रोक दिया (${code})। कृपया नीचे दिए बटन से वेबसाइट को नए टैब में खोलकर लॉगिन करें।`
            : `Browser blocked sign-in inside the embedded frame (${code}). Please open Kal Tak in a new browser tab below and sign in.`
        );
      } else if (code === "auth/network-request-failed") {
        setErrorMessage(
          hi
            ? "नेटवर्क त्रुटि: Google लॉगिन सर्वर से संपर्क नहीं हो सका। इंटरनेट या ऐड-ब्लॉकर जांचें।"
            : "Network error reaching Google Sign-In. Please check your connection or disable ad/script blockers."
        );
      } else if (code === "auth/operation-not-allowed") {
        setErrorMessage(
          hi
            ? "Firebase में Google लॉगिन सक्षम नहीं है (auth/operation-not-allowed)।"
            : "Google Sign-In is not enabled in Firebase Authentication (auth/operation-not-allowed)."
        );
      } else {
        setShowNewTabHelp(true);
        const detail = code ? ` (${code})` : "";
        setErrorMessage(
          hi
            ? `लॉगिन करने में समस्या आई${detail}। कृपया पुनः प्रयास करें या नए टैब में खोलें।`
            : `Unable to sign in right now${detail}. Please try again or open in a new tab.`
        );
      }
      console.error("Google Sign-In error:", err);
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    setErrorMessage(null);
    try {
      await signOut(auth);
    } catch (err) {
      console.error("Sign-Out error:", err);
      setErrorMessage(hi ? "लॉगआउट करने में त्रुटि हुई।" : "Failed to sign out.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="login-page container">
      <div className="login-top-bar">
        <button type="button" className="back-link-btn" onClick={onBackToHome}>
          ← {hi ? "खबरों पर वापस जाएं" : "Back to Kal Tak News"}
        </button>
      </div>

      <div className="login-grid">
        <div className="login-brand-panel">
          <div className="hero-circle">KT</div>
          <span className="eyebrow">KAL TAK READER ACCOUNT</span>
          <h1>
            {hi
              ? "आपकी खबरें, आपकी पसंद के साथ।"
              : "Your personalized Kal Tak newsroom."}
          </h1>
          <p>
            {hi
              ? "अपने Google खाते से साइन इन करें, पसंदीदा खबरें सहेजें और हिंदी या अंग्रेजी में कहीं से भी पढ़ें।"
              : "Sign in with your Google account to save stories for later and keep your Hindi or English reading preferences synced."}
          </p>
          <ul className="login-perks">
            <li>✓ {hi ? "ताजा खबरें बुकमार्क करें" : "Save & bookmark top stories"}</li>
            <li>✓ {hi ? "भाषा की प्राथमिकता सुरक्षित रखें" : "Sync Hindi / English preference"}</li>
            <li>✓ {hi ? "सुरक्षित Google लॉगिन" : "One-click verified Google Sign-In"}</li>
          </ul>
        </div>

        <div className="login-card">
          {!authReady ? (
            <div className="login-loading">
              {hi ? "खाता स्थिति जांची जा रही है..." : "Checking account status..."}
            </div>
          ) : user ? (
            <div className="account-panel">
              <span className="eyebrow">{hi ? "लॉगिन सफल" : "SIGNED IN"}</span>
              <div className="account-identity">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || "Reader"}
                    className="account-avatar"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="account-avatar-fallback">
                    {(user.displayName || user.email || "K").charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <h2>{user.displayName || (hi ? "कल तक पाठक" : "Kal Tak Reader")}</h2>
                  <p>{user.email}</p>
                </div>
              </div>

              <div className="account-stats">
                <div className="account-stat-box">
                  <strong>{savedCount}</strong>
                  <span>{hi ? "सहेजी गई खबरें" : "Saved Articles"}</span>
                </div>
                <div className="account-stat-box">
                  <strong>{hi ? "हिंदी" : "English"}</strong>
                  <span>{hi ? "पसंदीदा भाषा" : "Preferred Language"}</span>
                </div>
              </div>

              {errorMessage && <div className="login-error">{errorMessage}</div>}

              <div className="account-actions">
                <button type="button" className="primary-btn" onClick={onBackToHome}>
                  {hi ? "ताजा खबरें पढ़ें" : "Browse Latest News"} →
                </button>
                {ownerVerified && onOpenAdmin && (
                  <button type="button" className="admin-header-btn" onClick={onOpenAdmin}>
                    {hi ? "एडमिन पैनल खोलें" : "Open Admin Panel"}
                  </button>
                )}
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={handleLogout}
                  disabled={busy}
                >
                  {busy
                    ? hi
                      ? "लॉगआउट हो रहा है..."
                      : "Signing out..."
                    : hi
                    ? "साइन आउट करें"
                    : "Sign Out"}
                </button>
              </div>
            </div>
          ) : (
            <div className="login-form-panel">
              <span className="eyebrow">{hi ? "पाठक लॉगिन" : "READER SIGN IN"}</span>
              <h2>{hi ? "Kal Tak में लॉगिन करें" : "Sign in to Kal Tak"}</h2>
              <p className="login-subtitle">
                {promptReason ||
                  (hi
                    ? "अपनी खबरें सहेजने और रीडिंग प्रोफ़ाइल के लिए लॉगिन करें।"
                    : "Sign in to save articles and personalize your Kal Tak experience.")}
              </p>

              {errorMessage && (
                <div className="login-error">
                  <p>{errorMessage}</p>
                  {showNewTabHelp && typeof window !== "undefined" && (
                    <a
                      href={window.location.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="login-newtab-link"
                    >
                      {hi ? "नए टैब में खोलकर लॉगिन करें ↗" : "Open Kal Tak in New Tab to Sign In ↗"}
                    </a>
                  )}
                </div>
              )}

              <button
                type="button"
                className="google-login-btn"
                onClick={handleGoogleLogin}
                disabled={busy}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>
                  {busy
                    ? hi
                      ? "साइन इन हो रहा है..."
                      : "Signing in..."
                    : hi
                    ? "Google से लॉगिन करें"
                    : "Continue with Google"}
                </span>
              </button>

              <p className="login-security-note">
                {hi
                  ? "सहायता या संपर्क के लिए ईमेल करें: "
                  : "Need help? Contact "}
                <a href="mailto:pl6639286@gmail.com">pl6639286@gmail.com</a>
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
