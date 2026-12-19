import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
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
  const { user, signin } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const safeNext = sanitizeNextPath(searchParams.get("next"), "/explore");
  const showAuthNotice = searchParams.get("reason") === "auth";
  const showCreatedNotice = searchParams.get("created") === "1";
  const signupHref =
    safeNext && safeNext !== "/explore"
      ? `/user/signup?next=${encodeURIComponent(safeNext)}`
      : "/user/signup";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      navigate(safeNext, { replace: true });
    }
  }, [user, navigate, safeNext]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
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
                Sign in
              </h1>
              <p className="auth-card__subtitle">
                Continue reading and writing.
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

            {!error && showCreatedNotice && (
              <div
                className="editorial-alert editorial-alert--success auth-notice"
                role="status"
              >
                Account created. Sign in to continue.
              </div>
            )}

            {!error && !showCreatedNotice && showAuthNotice && (
              <div className="editorial-alert auth-notice" role="status">
                Sign in or <Link to={signupHref}>create an account</Link> to
                continue.
              </div>
            )}

            <form className="auth-form" onSubmit={handleSubmit}>
              <div className="editorial-form-group">
                <label htmlFor="email" className="editorial-label">
                  Email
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
              </div>

              <div className="editorial-form-group">
                <div className="ep-auth-label-row">
                  <label htmlFor="password" className="editorial-label">
                    Password
                  </label>
                  <Link
                    to="/user/forgot-password"
                    className="ep-auth-forgot-link"
                  >
                    Forgot password?
                  </Link>
                </div>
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
                disabled={submitting}
              >
                {submitting ? "Signing in…" : "Sign in"}
              </button>
            </form>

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
  const signinHref =
    safeNext && safeNext !== "/explore"
      ? `/user/signin?next=${encodeURIComponent(safeNext)}`
      : "/user/signin";

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      navigate(safeNext, { replace: true });
    }
  }, [user, navigate, safeNext]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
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
                disabled={submitting}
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

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const res = await api.requestPasswordReset(email.trim());
      setSuccess(
        res.message ||
          "If an account exists for that email address, we've sent a password reset link."
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to process password reset right now."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="editorial-main" id="main-content">
      <section
        className="auth-section auth-section--signin"
        aria-labelledby="forgot-heading"
      >
        <div className="page-container">
          <div className="auth-card auth-card--signin">
            <header className="auth-card__header">
              <AuthEmblem />
              <h1 className="auth-card__title" id="forgot-heading">
                Reset password
              </h1>
              <p className="auth-card__subtitle">
                Enter your email to receive a password reset link.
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

            {success && (
              <div
                className="editorial-alert editorial-alert--success auth-notice"
                role="status"
              >
                {success}
              </div>
            )}

            <form className="auth-form" onSubmit={handleSubmit}>
              <div className="editorial-form-group">
                <label htmlFor="reset-email" className="editorial-label">
                  Email
                </label>
                <input
                  type="email"
                  id="reset-email"
                  name="email"
                  className="editorial-input"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>

              <button
                type="submit"
                className="btn-editorial btn-editorial-primary btn-editorial-lg auth-card__submit"
                disabled={submitting}
              >
                {submitting ? "Sending link…" : "Send reset link"}
              </button>
            </form>

            <div className="auth-card__footer">
              <span>Remembered it?</span>
              <Link to="/user/signin">Back to sign in</Link>
            </div>
          </div>
        </div>

        <AuthBackdropArt />
      </section>
    </main>
  );
}

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get("token") || "").trim();

  const [checking, setChecking] = useState(Boolean(token));
  const [tokenValid, setTokenValid] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) {
      setChecking(false);
      setTokenValid(false);
      return;
    }
    let active = true;
    setChecking(true);
    api
      .validatePasswordResetToken(token)
      .then((res) => {
        if (active) setTokenValid(Boolean(res.valid));
      })
      .catch(() => {
        if (active) setTokenValid(false);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError(null);

    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.resetPassword(token, newPassword);
      setSuccess(
        res.message || "Your password has been updated. You can now sign in."
      );
      setNewPassword("");
      setConfirmPassword("");
      setTokenValid(false);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to reset password right now."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="editorial-main" id="main-content">
      <section
        className="auth-section auth-section--signin"
        aria-labelledby="reset-heading"
      >
        <div className="page-container">
          <div className="auth-card auth-card--signin">
            <header className="auth-card__header">
              <AuthEmblem />
              <h1 className="auth-card__title" id="reset-heading">
                Choose a new password
              </h1>
              <p className="auth-card__subtitle">
                Your reset link works once and expires after 30 minutes.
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

            {success ? (
              <>
                <div
                  className="editorial-alert editorial-alert--success auth-notice"
                  role="status"
                >
                  {success}
                </div>
                <Link
                  to="/user/signin"
                  className="btn-editorial btn-editorial-primary btn-editorial-lg auth-card__submit"
                >
                  Sign in
                </Link>
              </>
            ) : checking ? (
              <p className="auth-card__subtitle" role="status">
                Checking reset link…
              </p>
            ) : !tokenValid ? (
              <>
                <div
                  className="editorial-alert editorial-alert--danger auth-notice"
                  role="alert"
                >
                  This password reset link is invalid or has expired. Please
                  request a new one.
                </div>
                <Link
                  to="/user/forgot-password"
                  className="btn-editorial btn-editorial-primary btn-editorial-lg auth-card__submit"
                >
                  Request a new link
                </Link>
              </>
            ) : (
              <form className="auth-form" onSubmit={handleSubmit}>
                <div className="editorial-form-group">
                  <label htmlFor="reset-new-password" className="editorial-label">
                    New Password
                  </label>
                  <PasswordInput
                    id="reset-new-password"
                    name="newPassword"
                    className="editorial-input"
                    placeholder="At least 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    required
                  />
                </div>

                <div className="editorial-form-group">
                  <label
                    htmlFor="reset-confirm-password"
                    className="editorial-label"
                  >
                    Confirm Password
                  </label>
                  <PasswordInput
                    id="reset-confirm-password"
                    name="confirmPassword"
                    className="editorial-input"
                    placeholder="Re-enter your new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    required
                  />
                </div>

                <button
                  type="submit"
                  className="btn-editorial btn-editorial-primary btn-editorial-lg auth-card__submit"
                  disabled={submitting}
                >
                  {submitting ? "Updating password…" : "Update password"}
                </button>
              </form>
            )}

            <div className="auth-card__footer">
              <span>Back to account?</span>
              <Link to="/user/signin">Sign in</Link>
            </div>
          </div>
        </div>

        <AuthBackdropArt />
      </section>
    </main>
  );
}
