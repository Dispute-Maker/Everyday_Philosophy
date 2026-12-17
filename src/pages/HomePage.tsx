import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { CharacterHero } from "../components/CharacterHero";
import { FeedEntryCard } from "../components/FeedEntryCard";
import { useAuth } from "../context/AuthContext";
import type { PostSummary, ThemeItem } from "../types";
import {
  CANONICAL_THEMES,
  getThemeArtwork,
  getTopicToneKey,
} from "../utils/editorial";

export function HomePage() {
  const { user } = useAuth();
  const [featuredPosts, setFeaturedPosts] = useState<PostSummary[]>([]);
  const [themes, setThemes] = useState<ThemeItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getPosts({ sort: "recommended", limit: 3 })
      .then((res) => {
        if (!active) return;
        const chosen =
          Array.isArray(res.featuredPosts) && res.featuredPosts.length > 0
            ? res.featuredPosts.slice(0, 3)
            : res.posts.slice(0, 3);
        setFeaturedPosts(chosen);
        setThemes(res.topics || []);
      })
      .catch(() => {
        if (!active) return;
        setFeaturedPosts([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function handleStoryUpdated(storyId: string, patch: Partial<PostSummary>) {
    setFeaturedPosts((prev) =>
      prev.map((item) => (item._id === storyId ? { ...item, ...patch } : item))
    );
  }

  const themeCountMap = new Map(themes.map((t) => [t.slug, t.count]));
  const writeHref = user
    ? "/blog/add-new"
    : "/user/signup?next=%2Fblog%2Fadd-new";

  return (
    <main id="main-content">
      {/* Preserved Approved Interactive Homepage Hero */}
      <CharacterHero />

      <div className="ep-home-discover">
        <section
          className="ep-home-section"
          aria-labelledby="home-featured-heading"
        >
          <div className="page-container">
            <div className="ep-section-head">
              <div className="ep-section-head__group">
                <span className="ep-section-head__eyebrow">
                  Featured Writings
                </span>
                <h2 className="ep-section-head__title" id="home-featured-heading">
                  Recent &amp; Recommended Reflections
                </h2>
              </div>
              <Link className="read-more-link" to="/explore">
                Open Explore feed
                <span className="read-more-link__arrow" aria-hidden="true">
                  &rarr;
                </span>
              </Link>
            </div>

            {loading ? (
              <div className="ep-loading-state">
                Gathering featured reflections…
              </div>
            ) : featuredPosts.length > 0 ? (
              <div className="ep-feed-list">
                {featuredPosts.map((story) => (
                  <FeedEntryCard
                    key={story._id}
                    story={story}
                    showAuthor
                    excerptLimit={235}
                    onStoryUpdated={handleStoryUpdated}
                  />
                ))}
              </div>
            ) : (
              <section className="empty-state">
                <h3 className="empty-state__title">No published essays yet</h3>
                <p className="empty-state__description">
                  Be the first writer to share a reflection with the community.
                </p>
                <div className="empty-state__actions">
                  <Link
                    className="btn-editorial btn-editorial-primary"
                    to={writeHref}
                  >
                    Start Writing
                  </Link>
                </div>
              </section>
            )}
          </div>
        </section>

        <section
          className="ep-home-section"
          aria-labelledby="home-themes-heading"
        >
          <div className="page-container">
            <div className="ep-section-head">
              <div className="ep-section-head__group">
                <span className="ep-section-head__eyebrow">
                  Six Core Themes
                </span>
                <h2 className="ep-section-head__title" id="home-themes-heading">
                  Questions People Sit With
                </h2>
              </div>
              <Link className="read-more-link" to="/topics">
                Theme overview
                <span className="read-more-link__arrow" aria-hidden="true">
                  &rarr;
                </span>
              </Link>
            </div>

            <div className="ep-home-themes-grid">
              {CANONICAL_THEMES.map((theme) => {
                const count = themeCountMap.get(theme.slug) || 0;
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
          </div>
        </section>
      </div>
    </main>
  );
}
