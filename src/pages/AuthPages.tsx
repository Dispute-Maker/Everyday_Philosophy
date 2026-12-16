import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { sanitizeNextPath } from "../utils/editorial";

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
      <section className="auth-section" aria-labelledby="signin-heading">
        <div className="page-container">
          <div className="auth-card">
            <header className="auth-card__header">
              <p className="auth-card__kicker">Everyday Philosophy</p>
              <h1 className="auth-card__title" id="signin-heading">
                Sign in to Everyday Philosophy
              </h1>
              <p className="auth-card__subtitle">
                Thoughts on life, written by people living it.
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
                Account created. Sign in to write, vote, comment, and save
                writings.
              </div>
            )}

            {!error && !showCreatedNotice && showAuthNotice && (
              <div className="editorial-alert auth-notice" role="status">
                Sign in or <Link to={signupHref}>create an account</Link> to
                write a post, vote, bookmark, or join the conversation.
              </div>
            )}

            <form onSubmit={handleSubmit}>
              <div className="editorial-form-group">
                <label htmlFor="email" className="editorial-label">
                  Email address
                </label>
                <input
                  type="email"
                  id="email"
                  name="email"
                  className="editorial-input"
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
                <input
                  type="password"
                  id="password"
                  name="password"
                  className="editorial-input"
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
                {submitting ? "Signing in…" : "Sign In"}
              </button>
            </form>

            <div className="auth-card__footer">
              <p>
                New to Everyday Philosophy?{" "}
                <Link to={signupHref}>Create an account</Link>
              </p>
            </div>
          </div>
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
      setError("Please enter a name or pen name of at least 2 characters.");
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
      <section className="auth-section" aria-labelledby="signup-heading">
        <div className="page-container">
          <div className="auth-card">
            <header className="auth-card__header">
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

            <form onSubmit={handleSubmit}>
              <div className="editorial-form-group">
                <label htmlFor="fullName" className="editorial-label">
                  Name or Pen Name
                </label>
                <input
                  type="text"
                  id="fullName"
                  name="fullName"
                  className="editorial-input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your real name or a pen name"
                  autoComplete="name"
                  required
                />
                <p className="editorial-help">
                  Write under your own name or a pen name&mdash;you can change it
                  anytime.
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
                <input
                  type="password"
                  id="password"
                  name="password"
                  className="editorial-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                />
                <p className="editorial-help">Use at least 8 characters.</p>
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
              <p>
                Already have an account? <Link to={signinHref}>Sign in</Link>
              </p>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
