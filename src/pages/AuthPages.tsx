import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { BrandLogo } from "../components/BrandLogo";
import {
  GoogleSignInButton,
  getGoogleErrorMessage,
} from "../components/GoogleSignInButton";
import { PasswordInput } from "../components/PasswordInput";
import { useAuth } from "../context/AuthContext";
import { sanitizeNextPath } from "../utils/editorial";

function AuthBackdropArt() {
  return (
    <div className="ep-auth-backdrop" aria-hidden="true">
      <svg
        className="ep-auth-backdrop__svg ep-auth-backdrop__svg--light"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        focusable="false"
      >
        <defs>
          <radialGradient id="ep-auth-l-warm" cx="82%" cy="18%" r="48%">
            <stop offset="0%" stopColor="#cf4a26" stopOpacity="0.14" />
            <stop offset="50%" stopColor="#e8c39b" stopOpacity="0.09" />
            <stop offset="100%" stopColor="#faf6ed" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="ep-auth-l-sage" cx="14%" cy="84%" r="52%">
            <stop offset="0%" stopColor="#264234" stopOpacity="0.14" />
            <stop offset="55%" stopColor="#587465" stopOpacity="0.07" />
            <stop offset="100%" stopColor="#faf6ed" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="ep-auth-l-ribbon-1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#dfd5c1" stopOpacity="0.72" />
            <stop offset="45%" stopColor="#f3ede0" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#c9beaa" stopOpacity="0.34" />
          </linearGradient>
          <linearGradient id="ep-auth-l-ribbon-2" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#264234" stopOpacity="0.12" />
            <stop offset="60%" stopColor="#466353" stopOpacity="0.05" />
            <stop offset="100%" stopColor="#faf6ed" stopOpacity="0" />
          </linearGradient>
        </defs>

        <rect width="1440" height="900" fill="url(#ep-auth-l-warm)" />
        <rect width="1440" height="900" fill="url(#ep-auth-l-sage)" />

        <path
          d="M 880 -40 C 980 260 1160 520 1500 680 L 1500 -40 Z"
          fill="url(#ep-auth-l-ribbon-1)"
        />
        <path
          d="M 940 -40 C 1020 230 1200 470 1500 610"
          stroke="#264234"
          strokeOpacity="0.09"
          strokeWidth="1.25"
        />

        <path
          d="M -60 440 C 120 560 280 720 390 940 L -60 940 Z"
          fill="url(#ep-auth-l-ribbon-2)"
        />
        <path
          d="M -60 490 C 110 610 250 755 345 940"
          stroke="#264234"
          strokeOpacity="0.1"
          strokeWidth="1.2"
        />
      </svg>

      <svg
        className="ep-auth-backdrop__svg ep-auth-backdrop__svg--dark"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        focusable="false"
      >
        <defs>
          <radialGradient id="ep-auth-d-glow" cx="76%" cy="22%" r="54%">
            <stop offset="0%" stopColor="#355846" stopOpacity="0.24" />
            <stop offset="52%" stopColor="#1c2a22" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#0c100e" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="ep-auth-d-sweep-top" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3d4942" stopOpacity="0.5" />
            <stop offset="32%" stopColor="#8f9a92" stopOpacity="0.28" />
            <stop offset="58%" stopColor="#26332c" stopOpacity="0.46" />
            <stop offset="100%" stopColor="#0f1512" stopOpacity="0.82" />
          </linearGradient>
          <linearGradient id="ep-auth-d-sweep-bottom" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#9aa39a" stopOpacity="0.34" />
            <stop offset="28%" stopColor="#3a453e" stopOpacity="0.42" />
            <stop offset="68%" stopColor="#161f1a" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#0c100e" stopOpacity="0.92" />
          </linearGradient>
          <linearGradient id="ep-auth-d-edge" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e8e2d2" stopOpacity="0" />
            <stop offset="45%" stopColor="#e8e2d2" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#e8e2d2" stopOpacity="0" />
          </linearGradient>
        </defs>

        <rect width="1440" height="900" fill="url(#ep-auth-d-glow)" />

        <path
          d="M 885 -40 C 990 250 1165 505 1510 660 L 1510 -40 Z"
          fill="url(#ep-auth-d-sweep-top)"
        />
        <path
          d="M 885 -40 C 990 250 1165 505 1510 660"
          stroke="url(#ep-auth-d-edge)"
          strokeWidth="1.2"
        />

        <path
          d="M -60 455 C 125 570 285 735 395 940 L -60 940 Z"
          fill="url(#ep-auth-d-sweep-bottom)"
        />
        <path
          d="M -60 455 C 125 570 285 735 395 940"
          stroke="url(#ep-auth-d-edge)"
          strokeWidth="1.15"
        />
      </svg>
    </div>
  );
}

function AuthBrandMark() {
  return (
    <Link to="/" className="ep-auth-mark" aria-label="Everyday Philosophy — Home">
      <BrandLogo size={22} />
    </Link>
  );
}

export function SignInPage() {
  const { user, signin } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const safeNext = sanitizeNextPath(searchParams.get("next"), "/explore");
  const errorParam = searchParams.get("error");
  const isCollisionParam =
    errorParam === "google_account_exists" ||
    searchParams.get("link") === "google";
  const showAuthNotice = searchParams.get("reason") === "auth";
  const showCreatedNotice = searchParams.get("created") === "1";
  const oauthErrorMessage = isCollisionParam
    ? null
    : getGoogleErrorMessage(errorParam);
  const signupHref =
    safeNext && safeNext !== "/explore"
      ? `/user/signup?next=${encodeURIComponent(safeNext)}`
      : "/user/signup";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(oauthErrorMessage);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [linkEmail, setLinkEmail] = useState<string | null>(null);
  const [linkNext, setLinkNext] = useState<string>(safeNext);
  const passwordInputRef = useRef<HTMLDivElement | null>(null);

  const isBusy = submitting || googleLoading;
  const isPendingLink = Boolean(linkEmail);

  async function refreshLinkStatus() {
    try {
      const status = await api.getGoogleLinkStatus();
      if (status.pending && status.email) {
        setLinkEmail(status.email);
        setEmail(status.email);
        setLinkNext(sanitizeNextPath(status.next || safeNext, "/explore"));
        setError(null);
        window.setTimeout(() => {
          const input = passwordInputRef.current?.querySelector("input");
          if (input instanceof HTMLInputElement) {
            input.focus();
          }
        }, 40);
      } else {
        setLinkEmail(null);
        if (status.expired) {
          setError(
            "Your Google sign-in session expired. Please try Continue with Google again or sign in with your password."
          );
        } else if (isCollisionParam) {
          setError(
            "An account with this email already exists. Enter your password to sign in."
          );
        }
      }
    } catch {
      if (isCollisionParam) {
        setError(
          "An account with this email already exists. Enter your password to sign in."
        );
      }
    }
  }

  useEffect(() => {
    if (oauthErrorMessage) {
      setError(oauthErrorMessage);
    }
  }, [oauthErrorMessage]);

  useEffect(() => {
    if (isCollisionParam) {
      void refreshLinkStatus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCollisionParam]);

  useEffect(() => {
    if (user) {
      navigate(linkNext || safeNext, { replace: true });
    }
  }, [user, navigate, linkNext, safeNext]);

  async function handleCancelPendingLink() {
    setLinkEmail(null);
    setEmail("");
    setPassword("");
    setError(null);
    try {
      await api.cancelGoogleLink();
    } catch {
      // Cookie expires automatically after 10 minutes.
    }
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("error");
    nextParams.delete("link");
    setSearchParams(nextParams, { replace: true });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isBusy) return;
    setError(null);
    setSubmitting(true);
    try {
      const result = await signin(email.trim(), password);
      const target = sanitizeNextPath(
        result.next || (result.linked ? linkNext : safeNext),
        "/explore"
      );
      navigate(target, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Incorrect email or password."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handlePopupLinkRequired(targetNext: string) {
    setLinkNext(sanitizeNextPath(targetNext || safeNext, "/explore"));
    void refreshLinkStatus();
  }

  return (
    <main className="ep-auth-main" id="main-content">
      <section className="ep-auth-shell" aria-labelledby="signin-heading">
        <AuthBackdropArt />

        <div className="ep-auth-panel">
          <header className="ep-auth-header">
            <AuthBrandMark />
            <h1 className="ep-auth-title" id="signin-heading">
              Sign in
            </h1>
            <p className="ep-auth-subtitle">Continue reading and writing.</p>
          </header>

          {error && (
            <div className="ep-auth-alert ep-auth-alert--danger" role="alert">
              {error}
            </div>
          )}

          {!error && isPendingLink && (
            <div className="ep-auth-alert ep-auth-alert--info" role="status">
              <p className="ep-auth-alert__text">
                An account for <strong>{linkEmail}</strong> already exists.
                Enter your password to sign in and link Google. Email password
                reset is unavailable for password-only accounts.
              </p>
              <button
                type="button"
                className="ep-auth-alert__action"
                onClick={() => void handleCancelPendingLink()}
                disabled={isBusy}
              >
                Use a different account
              </button>
            </div>
          )}

          {!error && !isPendingLink && showCreatedNotice && (
            <div className="ep-auth-alert ep-auth-alert--success" role="status">
              Account created. Sign in to continue.
            </div>
          )}

          {!error && !isPendingLink && !showCreatedNotice && showAuthNotice && (
            <div className="ep-auth-alert ep-auth-alert--info" role="status">
              Sign in or <Link to={signupHref}>create an account</Link> to
              continue.
            </div>
          )}

          <GoogleSignInButton
            nextPath={safeNext}
            disabled={submitting}
            onLoadingChange={setGoogleLoading}
            onError={setError}
            onAuthenticated={(target) => navigate(target, { replace: true })}
            onLinkRequired={handlePopupLinkRequired}
          />

          <div className="ep-auth-divider" role="separator" aria-label="or">
            <span>or</span>
          </div>

          <form className="ep-auth-form" onSubmit={handleSubmit}>
            <div className="ep-auth-field">
              <label htmlFor="email" className="ep-auth-label">
                Email
              </label>
              <input
                type="email"
                id="email"
                name="email"
                className="ep-auth-input"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                readOnly={isPendingLink}
                required
              />
            </div>

            <div className="ep-auth-field" ref={passwordInputRef}>
              <label htmlFor="password" className="ep-auth-label">
                Password
              </label>
              <PasswordInput
                id="password"
                name="password"
                className="ep-auth-input"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </div>

            <button type="submit" className="ep-auth-submit" disabled={isBusy}>
              {submitting
                ? isPendingLink
                  ? "Signing in & linking…"
                  : "Signing in…"
                : isPendingLink
                  ? "Sign in & link Google"
                  : "Sign in"}
            </button>
          </form>

          <p className="ep-auth-footer">
            <span>New here?</span> <Link to={signupHref}>Create an account</Link>
          </p>
        </div>
      </section>
    </main>
  );
}

export function SignUpPage() {
  const { user, signup } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const safeNext = sanitizeNextPath(searchParams.get("next"), "/explore");
  const oauthErrorMessage = getGoogleErrorMessage(searchParams.get("error"));
  const signinHref =
    safeNext && safeNext !== "/explore"
      ? `/user/signin?next=${encodeURIComponent(safeNext)}`
      : "/user/signin";

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(oauthErrorMessage);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const isBusy = submitting || googleLoading;

  useEffect(() => {
    if (oauthErrorMessage) {
      setError(oauthErrorMessage);
    }
  }, [oauthErrorMessage]);

  useEffect(() => {
    if (user) {
      navigate(safeNext, { replace: true });
    }
  }, [user, navigate, safeNext]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isBusy) return;
    setError(null);

    if (fullName.trim().length < 2) {
      setError("Please enter a name of at least 2 characters.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }

    setSubmitting(true);
    try {
      await signup(fullName.trim(), email.trim(), password);
      navigate(safeNext, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to create account right now."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="ep-auth-main" id="main-content">
      <section className="ep-auth-shell" aria-labelledby="signup-heading">
        <AuthBackdropArt />

        <div className="ep-auth-panel">
          <header className="ep-auth-header">
            <AuthBrandMark />
            <h1 className="ep-auth-title" id="signup-heading">
              Create an account
            </h1>
            <p className="ep-auth-subtitle">Join Everyday Philosophy.</p>
          </header>

          {error && (
            <div className="ep-auth-alert ep-auth-alert--danger" role="alert">
              {error}
            </div>
          )}

          <GoogleSignInButton
            nextPath={safeNext}
            disabled={submitting}
            onLoadingChange={setGoogleLoading}
            onError={setError}
            onAuthenticated={(target) => navigate(target, { replace: true })}
            onLinkRequired={(target) => {
              const params = new URLSearchParams({
                error: "google_account_exists",
                link: "google",
              });
              const dest = sanitizeNextPath(target || safeNext, "/explore");
              if (dest && dest !== "/explore") {
                params.set("next", dest);
              }
              navigate(`/user/signin?${params.toString()}`, { replace: true });
            }}
          />

          <div className="ep-auth-divider" role="separator" aria-label="or">
            <span>or</span>
          </div>

          <form className="ep-auth-form" onSubmit={handleSubmit}>
            <div className="ep-auth-field">
              <label htmlFor="fullName" className="ep-auth-label">
                Name
              </label>
              <input
                type="text"
                id="fullName"
                name="fullName"
                className="ep-auth-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your name"
                autoComplete="name"
                required
              />
            </div>

            <div className="ep-auth-field">
              <label htmlFor="email" className="ep-auth-label">
                Email
              </label>
              <input
                type="email"
                id="email"
                name="email"
                className="ep-auth-input"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                required
              />
            </div>

            <div className="ep-auth-field">
              <label htmlFor="password" className="ep-auth-label">
                Password
              </label>
              <PasswordInput
                id="password"
                name="password"
                className="ep-auth-input"
                placeholder="Create a password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                required
              />
            </div>

            <button type="submit" className="ep-auth-submit" disabled={isBusy}>
              {submitting ? "Creating account…" : "Create account"}
            </button>
          </form>

          <p className="ep-auth-footer">
            <span>Already have an account?</span> <Link to={signinHref}>Sign in</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
