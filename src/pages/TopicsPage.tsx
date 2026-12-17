import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { ThemeItem } from "../types";
import {
  CANONICAL_THEMES,
  getThemeArtwork,
  getTopicToneKey,
} from "../utils/editorial";

export function TopicsPage() {
  const { user } = useAuth();
  const [themes, setThemes] = useState<ThemeItem[]>([]);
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
            <p className="profile-banner__kicker">Six Core Themes</p>
            <h1 className="profile-banner__title" id="topics-page-heading">
              Explore Philosophical Themes
            </h1>
            <p className="search-hero__lead">
              Everyday Philosophy is organized around six enduring areas of
              human inquiry. Pick a theme to read essays, reflections, and
              community discussions.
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
                Write a Reflection
              </Link>
              <Link className="btn-editorial btn-editorial-secondary" to="/explore">
                Explore All Writings
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section
        className="home-section"
        aria-labelledby="canonical-themes-heading"
      >
        <div className="page-container">
          <div className="home-section__header">
            <div className="editorial-section-heading">
              <p className="editorial-section-kicker">Core Areas</p>
              <h2 className="home-section__title" id="canonical-themes-heading">
                Themes of Everyday Life
              </h2>
            </div>
            <p className="home-section__meta">
              {CANONICAL_THEMES.length} themes &middot; {totalPosts} published{" "}
              {totalPosts === 1 ? "essay" : "essays"}
            </p>
          </div>

          {error && (
            <div className="editorial-alert editorial-alert--danger" role="alert">
              {error}
            </div>
          )}

          {loading ? (
            <div className="ep-loading-state">Loading themes…</div>
          ) : (
            <div className="ep-home-themes-grid">
              {CANONICAL_THEMES.map((theme) => {
                const count = countMap.get(theme.slug) || 0;
                const artwork = getThemeArtwork(theme.slug, theme.label);
                return (
                  <Link
                    key={theme.slug}
                    className="ep-theme-card"
                    data-topic-tone={getTopicToneKey(theme.slug)}
                    to={`/explore?topic=${encodeURIComponent(theme.slug)}`}
                  >
                    <div className="ep-theme-card__media">
                      <img
                        className="ep-theme-card__img"
                        src={artwork.src}
                        alt={artwork.alt}
                        style={
                          artwork.objectPosition
                            ? { objectPosition: artwork.objectPosition }
                            : undefined
                        }
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                    <div className="ep-theme-card__body">
                      <h3 className="ep-theme-card__title">{theme.label}</h3>
                      <p className="ep-theme-card__desc">{theme.description}</p>
                      <span className="ep-theme-card__meta">
                        {count} {count === 1 ? "essay" : "essays"} &rarr;
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
