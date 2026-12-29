import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import {
  GoogleSignInButton,
  getGoogleErrorMessage,
} from "../components/GoogleSignInButton";
import { PasswordInput } from "../components/PasswordInput";
import { useAuth } from "../context/AuthContext";
import { sanitizeNextPath } from "../utils/editorial";

function AuthBackdropArt() {
  return (
    <div className="auth-signin-art" aria-hidden="true">
      <svg
        className="auth-signin-art__svg"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        focusable="false"
      >
        <defs>
          <radialGradient id="ep-signin-sun" cx="78%" cy="22%" r="42%">
            <stop offset="0%" stopColor="#cf4a26" stopOpacity="0.22" />
            <stop offset="48%" stopColor="#e8a76d" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#fdf1ce" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="ep-signin-sage-glow" cx="18%" cy="76%" r="48%">
            <stop offset="0%" stopColor="#264234" stopOpacity="0.2" />
            <stop offset="55%" stopColor="#6a8874" stopOpacity="0.09" />
            <stop offset="100%" stopColor="#faf6ed" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="ep-signin-hill-far" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#355846" stopOpacity="0.26" />
            <stop offset="55%" stopColor="#264234" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#1f3427" stopOpacity="0.42" />
          </linearGradient>
          <linearGradient id="ep-signin-hill-near" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#182a20" stopOpacity="0.88" />
            <stop offset="50%" stopColor="#223b2d" stopOpacity="0.78" />
            <stop offset="100%" stopColor="#1b3024" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id="ep-signin-horizon-arc" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#264234" stopOpacity="0" />
            <stop offset="30%" stopColor="#cf4a26" stopOpacity="0.28" />
            <stop offset="70%" stopColor="#264234" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#264234" stopOpacity="0" />
          </linearGradient>
        </defs>

        <rect width="1440" height="900" fill="url(#ep-signin-sun)" />
        <rect width="1440" height="900" fill="url(#ep-signin-sage-glow)" />

        <path
          d="M -60 640 C 310 510 660 720 1500 540"
          stroke="url(#ep-signin-horizon-arc)"
          strokeWidth="1.6"
        />
        <path
          d="M 110 210 C 390 120 680 280 960 150 C 1150 62 1320 110 1480 185"
          stroke="#264234"
          strokeOpacity="0.09"
          strokeWidth="1.25"
        />

        <g opacity="0.28">
          <circle cx="1150" cy="215" r="34" fill="#f5e3ba" stroke="#264234" strokeWidth="1.35" />
          <ellipse
            cx="1150"
            cy="215"
            rx="74"
            ry="18"
            transform="rotate(-18 1150 215)"
            stroke="#cf4a26"
            strokeWidth="1.35"
          />
        </g>

        <path
          d="M 0 900 L 0 715 C 230 655 440 735 720 755 C 1010 775 1230 665 1440 695 L 1440 900 Z"
          fill="url(#ep-signin-hill-far)"
        />
        <path
          d="M 0 900 L 0 790 C 210 742 415 805 695 835 C 965 864 1220 760 1440 788 L 1440 900 Z"
          fill="url(#ep-signin-hill-near)"
        />
      </svg>
    </div>
  );
}

function AuthEmblem() {
  return (
    <svg
      className="auth-card__emblem"
      width="30"
      height="24"
      viewBox="0 0 30 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M2.5 5.5C6.5 3.6 11.2 4.1 15 7.1C18.8 4.1 23.5 3.6 27.5 5.5V20C23.5 18.1 18.8 18.6 15 21.3C11.2 18.6 6.5 18.1 2.5 20V5.5Z"
        fill="#faf2d9"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
      <path
        d="M15 7.1V21.3"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
      <path
        d="M19.5 4.8V12.5L21.5 11.1L23.5 12.5V4.4"
        fill="#cf4a26"
      />
    </svg>
  );
}

export function SignInPage() {
  const { user, signin, setUser } = useAuth();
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
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showCollisionCard, setShowCollisionCard] = useState(isCollisionParam);
  const [linkEmail, setLinkEmail] = useState<string | null>(null);
  const [linkNext, setLinkNext] = useState<string>(safeNext);
  const [linkStep, setLinkStep] = useState<"prompt" | "verify">("prompt");
  const [checkingLink, setCheckingLink] = useState(isCollisionParam);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const passwordSectionRef = useRef<HTMLDivElement | null>(null);

  const isBusy = submitting || googleLoading;
  const hasActiveLinkSession = Boolean(linkEmail);

  async function refreshLinkStatus() {
    setCheckingLink(true);
    try {
      const status = await api.getGoogleLinkStatus();
      if (status.pending && status.email) {
        setLinkEmail(status.email);
        setLinkNext(sanitizeNextPath(status.next || safeNext, "/explore"));
        setShowCollisionCard(true);
        setError(null);
        setStatusMessage(null);
      } else {
        setLinkEmail(null);
        if (status.expired) {
          setShowCollisionCard(false);
          setLinkStep("prompt");
          setError(
            "Your Google account-linking session has expired. Please try Continue with Google again or sign in with your password."
          );
        } else if (isCollisionParam) {
          setShowCollisionCard(true);
        }
      }
    } catch {
      if (isCollisionParam) {
        setShowCollisionCard(true);
      }
    } finally {
      setCheckingLink(false);
    }
  }

  useEffect(() => {
    if (oauthErrorMessage) {
      setError(oauthErrorMessage);
    }
  }, [oauthErrorMessage]);

  useEffect(() => {
    if (isCollisionParam) {
      setShowCollisionCard(true);
      setLinkStep("prompt");
      void refreshLinkStatus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCollisionParam]);

  useEffect(() => {
    if (user) {
      navigate(linkNext || safeNext, { replace: true });
    }
  }, [user, navigate, linkNext, safeNext]);

  function focusPasswordInput() {
    window.setTimeout(() => {
      const input = passwordSectionRef.current?.querySelector("input");
      if (input instanceof HTMLInputElement) {
        input.focus();
      }
    }, 30);
  }

  function handleContinueToExistingAccount() {
    setError(null);
    setStatusMessage(null);
    if (hasActiveLinkSession) {
      setLinkStep("verify");
      focusPasswordInput();
      return;
    }
    // Fallback when linking cookie expired or URL was opened directly:
    // guide the user straight into the regular email/password sign-in form.
    setLinkStep("prompt");
    window.setTimeout(() => {
      emailInputRef.current?.focus();
    }, 30);
  }

  async function handleCancelLinking() {
    setError(null);
    setStatusMessage(null);
    setPassword("");
    setLinkStep("prompt");
    setShowCollisionCard(false);
    setLinkEmail(null);
    try {
      await api.cancelGoogleLink();
    } catch {
      // Safe to ignore; cookie will expire shortly if request fails.
    }
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("error");
    nextParams.delete("link");
    setSearchParams(nextParams, { replace: true });
  }

  async function handleLinkSubmit(event: FormEvent) {
    event.preventDefault();
    if (isBusy) return;
    if (!password) {
      setError("Please enter the password for your existing account.");
      focusPasswordInput();
      return;
    }

    setError(null);
    setStatusMessage(null);
    setSubmitting(true);
    try {
      const result = await api.linkGoogleAccount(password);
      setUser(result.user);
      navigate(sanitizeNextPath(result.next || linkNext || safeNext, "/explore"), {
        replace: true,
      });
    } catch (err) {
      if (err instanceof ApiError && err.code === "LINK_STATE_EXPIRED") {
        setLinkEmail(null);
        setShowCollisionCard(false);
        setLinkStep("prompt");
        setPassword("");
        setError(err.message);
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete("error");
        nextParams.delete("link");
        setSearchParams(nextParams, { replace: true });
        return;
      }
      if (
        err instanceof ApiError &&
        (err.code === "DUPLICATE_GOOGLE_ID" ||
          err.code === "GOOGLE_ACCOUNT_MISMATCH")
      ) {
        setLinkEmail(null);
        setShowCollisionCard(false);
        setLinkStep("prompt");
        setPassword("");
        setError(err.message);
        return;
      }
      setError(
        err instanceof ApiError
          ? err.message
          : "Incorrect password. Please try again."
      );
      focusPasswordInput();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isBusy) return;
    setError(null);
    setStatusMessage(null);
    setSubmitting(true);
    try {
      await signin(email.trim(), password);
      navigate(safeNext, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Incorrect email or password."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handlePopupLinkRequired(targetNext: string) {
    setLinkNext(sanitizeNextPath(targetNext || safeNext, "/explore"));
    setShowCollisionCard(true);
    setLinkStep("prompt");
    setError(null);
    setStatusMessage(null);
    void refreshLinkStatus();
  }

  const isVerifyLinkView = showCollisionCard && hasActiveLinkSession && linkStep === "verify";
  const isPromptLinkView = showCollisionCard && hasActiveLinkSession && linkStep === "prompt";

  return (
    <main className="editorial-main" id="main-content">
      <section
        className="auth-section auth-section--signin"
        aria-labelledby="signin-heading"
      >
        <div className="page-container">
          <div className="auth-card auth-card--signin">
            <header className="auth-card__header">
              <AuthEmblem />
              <h1 className="auth-card__title" id="signin-heading">
                {isVerifyLinkView
                  ? "Verify your password"
                  : isPromptLinkView
                    ? "Account already exists"
                    : "Sign in"}
              </h1>
              <p className="auth-card__subtitle">
                {isVerifyLinkView
                  ? "Confirm your existing password to link Google sign-in."
                  : isPromptLinkView
                    ? "We found an existing account for this email address."
                    : "Continue reading and writing."}
              </p>
            </header>

            {error && (
              <div
                className="editorial-alert editorial-alert--danger auth-notice"
                role="alert"
              >
                {error}
              </div>
            )}

            {!error && statusMessage && (
              <div
                className="editorial-alert editorial-alert--success auth-notice"
                role="status"
              >
                {statusMessage}
              </div>
            )}

            {!error && !statusMessage && showCreatedNotice && !showCollisionCard && (
              <div
                className="editorial-alert editorial-alert--success auth-notice"
                role="status"
              >
                Account created. Sign in to continue.
              </div>
            )}

            {!error &&
              !statusMessage &&
              !showCreatedNotice &&
              showAuthNotice &&
              !showCollisionCard && (
                <div className="editorial-alert auth-notice" role="status">
                  Sign in or <Link to={signupHref}>create an account</Link> to
                  continue.
                </div>
              )}

            {showCollisionCard && !isVerifyLinkView && (
              <div className="ep-link-card" role="region" aria-label="Account already exists">
                <p className="ep-link-card__title">Account already exists</p>
                {linkEmail ? (
                  <p className="ep-link-card__desc">
                    An account for <strong className="ep-link-card__email">{linkEmail}</strong> is
                    already registered with a password. Sign in with your password to link Google
                    and keep all of your writings, bookmarks, and profile settings.
                  </p>
                ) : (
                  <p className="ep-link-card__desc">
                    An account with this email is already registered with a password. Sign in
                    below with your email and password
                    {!checkingLink
                      ? ", or try Continue with Google again to link it."
                      : "."}
                  </p>
                )}
                <button
                  type="button"
                  className="btn-editorial btn-editorial-primary btn-editorial-lg ep-link-card__cta"
                  onClick={handleContinueToExistingAccount}
                  disabled={checkingLink}
                >
                  {checkingLink ? "Checking session…" : "Sign in to existing account"}
                </button>
                {hasActiveLinkSession && (
                  <button
                    type="button"
                    className="ep-link-card__cancel"
                    onClick={() => void handleCancelLinking()}
                  >
                    Use a different account
                  </button>
                )}
              </div>
            )}

            {isVerifyLinkView ? (
              <form className="auth-form" onSubmit={handleLinkSubmit}>
                <div className="editorial-form-group">
                  <span className="editorial-label">Account email</span>
                  <div className="ep-link-email-readonly" aria-label="Email address to link">
                    {linkEmail}
                  </div>
                </div>

                <div className="editorial-form-group" ref={passwordSectionRef}>
                  <label htmlFor="link-password" className="editorial-label">
                    Password
                  </label>
                  <PasswordInput
                    id="link-password"
                    name="password"
                    className="editorial-input"
                    placeholder="Enter your existing password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                  />
                </div>

                <button
                  type="submit"
                  className="btn-editorial btn-editorial-primary btn-editorial-lg auth-card__submit"
                  disabled={isBusy}
                >
                  {submitting ? "Linking Google…" : "Sign in & Link Google"}
                </button>

                <button
                  type="button"
                  className="ep-link-card__cancel ep-link-card__cancel--form"
                  onClick={() => void handleCancelLinking()}
                  disabled={isBusy}
                >
                  Cancel linking
                </button>
              </form>
            ) : !isPromptLinkView ? (
              <>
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

                <form className="auth-form" onSubmit={handleSubmit}>
                  <div className="editorial-form-group">
                    <label htmlFor="email" className="editorial-label">
                      Email
                    </label>
                    <input
                      ref={emailInputRef}
                      type="email"
                      id="email"
                      name="email"
                      className="editorial-input"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                      required
                    />
                  </div>

                  <div className="editorial-form-group">
                    <label htmlFor="password" className="editorial-label">
                      Password
                    </label>
                    <PasswordInput
                      id="password"
                      name="password"
                      className="editorial-input"
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                    />
                  </div>

                  <button
                    type="submit"
                    className="btn-editorial btn-editorial-primary btn-editorial-lg auth-card__submit"
                    disabled={isBusy}
                  >
                    {submitting ? "Signing in…" : "Sign in"}
                  </button>
                </form>
              </>
            ) : null}

            <div className="auth-card__footer">
              <span>New here?</span>
              <Link to={signupHref}>Create an account</Link>
            </div>
          </div>
        </div>

        <AuthBackdropArt />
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
    <main className="editorial-main" id="main-content">
      <section
        className="auth-section auth-section--signin"
        aria-labelledby="signup-heading"
      >
        <div className="page-container">
          <div className="auth-card auth-card--signin auth-card--signup">
            <header className="auth-card__header">
              <AuthEmblem />
              <p className="auth-card__kicker">Join the Reading Room</p>
              <h1 className="auth-card__title" id="signup-heading">
                Create your account
              </h1>
              <p className="auth-card__subtitle">
                Read community reflections, keep drafts, and publish your own
                thoughts on life.
              </p>
            </header>

            {error && (
              <div
                className="editorial-alert editorial-alert--danger auth-notice"
                role="alert"
              >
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

            <form className="auth-form" onSubmit={handleSubmit}>
              <div className="editorial-form-group">
                <label htmlFor="fullName" className="editorial-label">
                  Display Name
                </label>
                <input
                  type="text"
                  id="fullName"
                  name="fullName"
                  className="editorial-input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your name"
                  autoComplete="name"
                  required
                />
                <p className="editorial-help">
                  Shown on your profile, essays, and comments&mdash;you can
                  update it anytime.
                </p>
              </div>

              <div className="editorial-form-group">
                <label htmlFor="email" className="editorial-label">
                  Email address
                </label>
                <input
                  type="email"
                  id="email"
                  name="email"
                  className="editorial-input"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
                <p className="editorial-help">
                  We&rsquo;ll never share or publicly display your email.
                </p>
              </div>

              <div className="editorial-form-group">
                <label htmlFor="password" className="editorial-label">
                  Password
                </label>
                <PasswordInput
                  id="password"
                  name="password"
                  className="editorial-input"
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                />
              </div>

              <button
                type="submit"
                className="btn-editorial btn-editorial-primary btn-editorial-lg auth-card__submit"
                disabled={isBusy}
              >
                {submitting ? "Creating account…" : "Create Account"}
              </button>
            </form>

            <div className="auth-card__footer">
              <span>Already have an account?</span>
              <Link to={signinHref}>Sign in</Link>
            </div>
          </div>
        </div>

        <AuthBackdropArt />
      </section>
    </main>
  );
}
