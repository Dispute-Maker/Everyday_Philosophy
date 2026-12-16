import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { ThemeItem } from "../types";
import { getTopicToneKey } from "../utils/editorial";

export function TopicsPage() {
  const { user } = useAuth();
  const [themes, setThemes] = useState<ThemeItem[]>([]);
  const [canonicalThemes, setCanonicalThemes] = useState<
    Array<{ slug: string; label: string; description: string }>
  >([]);
  const [totalPosts, setTotalPosts] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getThemes()
      .then((res) => {
        if (!active) return;
        setThemes(res.themes);
        setCanonicalThemes(res.canonicalThemes || []);
        setTotalPosts(res.totalPosts);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : "Unable to load themes."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const countMap = new Map(themes.map((t) => [t.slug, t.count]));

  return (
    <main className="editorial-main" id="main-content">
      <section className="search-hero" aria-labelledby="topics-page-heading">
        <div className="page-container">
          <div className="search-hero__inner">
            <p className="profile-banner__kicker">Open Discovery</p>
            <h1 className="profile-banner__title" id="topics-page-heading">
              Explore Themes &amp; Questions
            </h1>
            <p className="search-hero__lead">
              Everyday Philosophy begins with ordinary life and stays open to
              every subject. Browse broad areas of reflection or explore emerging
              tags added by community writers.
            </p>

            <div className="home-hero__actions">
              <Link
                className="btn-editorial btn-editorial-primary"
                to={
                  user
                    ? "/blog/add-new"
                    : "/user/signup?next=%2Fblog%2Fadd-new"
                }
              >
                Write a Story
              </Link>
              <Link className="btn-editorial btn-editorial-secondary" to="/search">
                Search Stories
              </Link>
            </div>
          </div>
        </div>
      </section>

      {canonicalThemes.length > 0 && (
        <section
          className="home-section"
          aria-labelledby="canonical-themes-heading"
        >
          <div className="page-container">
            <div className="home-section__header">
              <div className="editorial-section-heading">
                <p className="editorial-section-kicker">Core Areas</p>
                <h2
                  className="home-section__title"
                  id="canonical-themes-heading"
                >
                  Themes of Everyday Life
                </h2>
              </div>
              <p className="home-section__meta">
                {canonicalThemes.length} core themes &middot; {totalPosts}{" "}
                published {totalPosts === 1 ? "essay" : "essays"}
              </p>
            </div>

            <div className="ep-home-themes-grid">
              {canonicalThemes.map((theme) => {
                const count = countMap.get(theme.slug) || 0;
                return (
                  <Link
                    key={theme.slug}
                    className="ep-theme-card"
                    data-topic-tone={getTopicToneKey(theme.slug)}
                    to={`/topic/${encodeURIComponent(theme.slug)}`}
                  >
                    <div>
                      <h3 className="ep-theme-card__title">{theme.label}</h3>
                      <p className="ep-theme-card__desc">{theme.description}</p>
                    </div>
                    <span className="ep-theme-card__meta">
                      {count} {count === 1 ? "essay" : "essays"} &rarr;
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <section
        className="home-section"
        aria-labelledby="topics-directory-heading"
      >
        <div className="page-container">
          <div className="home-section__header">
            <div className="editorial-section-heading">
              <p className="editorial-section-kicker">Subject Index</p>
              <h2 className="home-section__title" id="topics-directory-heading">
                All Published Themes &amp; Tags
              </h2>
            </div>
            <p className="home-section__meta">
              {themes.length} {themes.length === 1 ? "topic" : "topics"}
            </p>
          </div>

          {error && (
            <div className="editorial-alert editorial-alert--danger" role="alert">
              {error}
            </div>
          )}

          {loading ? (
            <div className="ep-loading-state">Loading themes…</div>
          ) : themes.length > 0 ? (
            <div className="topic-index-grid topic-index-grid--directory">
              {themes.map((topic, idx) => (
                <Link
                  key={topic.slug}
                  className="topic-index-row"
                  data-topic-tone={getTopicToneKey(topic.slug)}
                  to={`/topic/${encodeURIComponent(topic.slug)}`}
                >
                  <span className="topic-index-row__left">
                    <span className="topic-index-row__num" aria-hidden="true">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="topic-index-row__name">{topic.label}</span>
                  </span>
                  <span className="topic-index-row__right">
                    <span>
                      {topic.count} {topic.count === 1 ? "story" : "stories"}
                    </span>
                    <span className="topic-index-row__arrow" aria-hidden="true">
                      &rarr;
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <h3 className="empty-state__title">No topics added yet</h3>
              <p className="empty-state__description">
                Themes appear automatically as writers publish reflections.
              </p>
              <div className="empty-state__actions">
                <Link
                  className="btn-editorial btn-editorial-primary"
                  to="/blog/add-new"
                >
                  Write
                </Link>
                <Link
                  className="btn-editorial btn-editorial-secondary"
                  to="/explore"
                >
                  Explore Writings
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
