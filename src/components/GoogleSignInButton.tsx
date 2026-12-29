import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";

interface GoogleSignInButtonProps {
  nextPath: string;
  disabled?: boolean;
  onLoadingChange?: (loading: boolean) => void;
  onError: (message: string | null) => void;
  onAuthenticated?: (nextPath: string) => void;
  onLinkRequired?: (nextPath: string) => void;
}

const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  google_cancelled: "Google sign-in was cancelled.",
  google_account_exists:
    "An account with this email already exists. Enter your password below to sign in and link Google.",
  google_account_mismatch:
    "This email is already linked to a different Google account.",
  google_unverified_email:
    "Your Google account email must be verified before signing in.",
  google_not_configured:
    "Google sign-in is not configured yet. Please sign in with your email and password.",
  google_state_invalid:
    "Your Google sign-in session expired. Please try again.",
  google_failed: "Unable to sign in with Google. Please try again.",
};

export function getGoogleErrorMessage(code: string | null): string | null {
  if (!code) return null;
  return GOOGLE_ERROR_MESSAGES[code] || null;
}

function GoogleLogoIcon() {
  return (
    <svg
      className="ep-google-btn__icon"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function isEmbeddedIframe(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function GoogleSignInButton({
  nextPath,
  disabled = false,
  onLoadingChange,
  onError,
  onAuthenticated,
  onLinkRequired,
}: GoogleSignInButtonProps) {
  const { refreshUser } = useAuth();
  const [loading, setLoading] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const handledRef = useRef(false);

  const setBusy = (next: boolean) => {
    setLoading(next);
    onLoadingChange?.(next);
  };

  const clearPollTimer = () => {
    if (pollTimerRef.current !== null && typeof window !== "undefined") {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const data = event.data as
        | {
            type?: string;
            next?: string;
            error?: string;
            message?: string;
          }
        | null
        | undefined;
      if (!data || typeof data.type !== "string") return;

      if (data.type === "OAUTH_AUTH_SUCCESS") {
        handledRef.current = true;
        clearPollTimer();
        popupRef.current = null;
        void (async () => {
          try {
            const signedInUser = await refreshUser();
            if (signedInUser) {
              onError(null);
              onAuthenticated?.(data.next || nextPath);
            } else {
              onError(
                "Signed in with Google, but your session could not be loaded. Please try again."
              );
            }
          } finally {
            setBusy(false);
          }
        })();
        return;
      }

      if (data.type === "OAUTH_AUTH_ERROR") {
        handledRef.current = true;
        clearPollTimer();
        popupRef.current = null;
        setBusy(false);
        if (data.error === "google_account_exists" && onLinkRequired) {
          onError(null);
          onLinkRequired(data.next || nextPath);
          return;
        }
        const mapped = getGoogleErrorMessage(data.error || null);
        onError(
          mapped ||
            data.message ||
            "Unable to sign in with Google. Please try again."
        );
      }
    };

    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
      clearPollTimer();
    };
  }, [nextPath, onAuthenticated, onError, onLinkRequired, refreshUser]);

  async function handleClick() {
    if (disabled || loading) return;
    onError(null);
    setBusy(true);
    handledRef.current = false;

    const encodedNext = encodeURIComponent(nextPath || "/explore");

    // Standard top-level browser redirect (Vercel production & normal tabs).
    if (!isEmbeddedIframe()) {
      window.location.assign(`/api/auth/google?next=${encodedNext}`);
      return;
    }

    // Embedded preview iframe fallback: open Google directly in a popup window.
    try {
      const response = await fetch(
        `/api/auth/google?format=json&mode=popup&next=${encodedNext}`,
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
          headers: {
            Accept: "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
        }
      );
      const payload = (await response.json().catch(() => null)) as {
        url?: string;
        error?: string;
      } | null;

      if (!response.ok || !payload?.url) {
        setBusy(false);
        onError(
          payload?.error ||
            "Google sign-in is unavailable right now. Please use email and password."
        );
        return;
      }

      const width = 520;
      const height = 640;
      const left = Math.max(0, window.screenX + (window.outerWidth - width) / 2);
      const top = Math.max(
        0,
        window.screenY + (window.outerHeight - height) / 2
      );
      const popup = window.open(
        payload.url,
        "ep_google_oauth",
        `width=${width},height=${height},left=${Math.round(left)},top=${Math.round(top)},resizable=yes,scrollbars=yes`
      );

      if (!popup) {
        setBusy(false);
        onError(
          "Your browser blocked the Google sign-in window. Please allow popups and try again."
        );
        return;
      }

      popupRef.current = popup;
      clearPollTimer();
      pollTimerRef.current = window.setInterval(() => {
        if (!popupRef.current || popupRef.current.closed) {
          clearPollTimer();
          popupRef.current = null;
          if (!handledRef.current) {
            void (async () => {
              const signedInUser = await refreshUser();
              setBusy(false);
              if (signedInUser) {
                onAuthenticated?.(nextPath);
              }
            })();
          }
        }
      }, 500);
    } catch {
      setBusy(false);
      onError("Unable to start Google sign-in. Please try again.");
    }
  }

  return (
    <button
      type="button"
      className="ep-google-btn"
      onClick={() => void handleClick()}
      disabled={disabled || loading}
      aria-busy={loading}
    >
      {loading ? (
        <span className="ep-google-btn__spinner" aria-hidden="true" />
      ) : (
        <GoogleLogoIcon />
      )}
      <span>{loading ? "Connecting to Google…" : "Continue with Google"}</span>
    </button>
  );
}
