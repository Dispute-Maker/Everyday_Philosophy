import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { CharacterHero } from "../components/CharacterHero";
import { StoryCard } from "../components/StoryCard";
import { useAuth } from "../context/AuthContext";
import type { PostSummary, ThemeItem } from "../types";
import { getTopicToneKey } from "../utils/editorial";

export function HomePage() {
  const { user } = useAuth();
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [themes, setThemes] = useState<ThemeItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getPosts({ sort: "recommended", limit: 6 })
      .then((res) => {
        if (!active) return;
        setPosts(res.posts);
        setThemes(res.topics.filter((t) => t.isCanonical || t.count > 0).slice(0, 8));
      })
      .catch(() => {
        if (!active) return;
        setPosts([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function handleStoryUpdated(storyId: string, patch: Partial<PostSummary>) {
    setPosts((prev) =>
      prev.map((item) => (item._id === storyId ? { ...item, ...patch } : item))
    );
  }

  return (
    <main id="main-content">
      {/* Preserved Approved Interactive Homepage Hero */}
      <CharacterHero />

      {/* Editorial Discovery Below the Fold Using Real Database Records */}
      <div className="ep-home-discover">
        <section className="ep-home-section" aria-labelledby="home-featured-heading">
          <div className="page-container">
            <div className="ep-section-head">
              <div className="ep-section-head__group">
                <span className="ep-section-head__eyebrow">From the Journal</span>
                <h2 className="ep-section-head__title" id="home-featured-heading">
                  Recent &amp; Recommended Reflections
                </h2>
              </div>
              <Link className="read-more-link" to="/explore">
                Explore all writings
                <span className="read-more-link__arrow" aria-hidden="true">
                  &rarr;
                </span>
              </Link>
            </div>

            {loading ? (
              <div className="ep-loading-state">Gathering recent reflections…</div>
            ) : posts.length > 0 ? (
              <div
                className="reading-grid"
                data-grid-layout={
                  posts.length === 2 || posts.length === 4 ? "two-up" : "three-up"
                }
              >
                {posts.map((story) => (
                  <StoryCard
                    key={story._id}
                    story={story}
                    showAuthor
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
                    to={user ? "/blog/add-new" : "/user/signup?next=%2Fblog%2Fadd-new"}
                  >
                    Start Writing
                  </Link>
                </div>
              </section>
            )}
          </div>
        </section>

        {themes.length > 0 && (
          <section className="ep-home-section" aria-labelledby="home-themes-heading">
            <div className="page-container">
              <div className="ep-section-head">
                <div className="ep-section-head__group">
                  <span className="ep-section-head__eyebrow">Browse by Theme</span>
                  <h2 className="ep-section-head__title" id="home-themes-heading">
                    Questions People Sit With
                  </h2>
                </div>
                <Link className="read-more-link" to="/topics">
                  View all themes
                  <span className="read-more-link__arrow" aria-hidden="true">
                    &rarr;
                  </span>
                </Link>
              </div>

              <div className="ep-home-themes-grid">
                {themes.map((theme) => (
                  <Link
                    key={theme.slug}
                    className="ep-theme-card"
                    data-topic-tone={getTopicToneKey(theme.slug)}
                    to={`/explore?topic=${encodeURIComponent(theme.slug)}`}
                  >
                    <div>
                      <h3 className="ep-theme-card__title">{theme.label}</h3>
                      {theme.description && (
                        <p className="ep-theme-card__desc" style={{ marginTop: "0.45rem" }}>
                          {theme.description}
                        </p>
                      )}
                    </div>
                    <span className="ep-theme-card__meta">
                      {theme.count} {theme.count === 1 ? "essay" : "essays"} &rarr;
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        )}

        <section className="ep-home-section" aria-label="Write on Everyday Philosophy">
          <div className="page-container">
            <div className="empty-state" style={{ textAlign: "left", paddingBlock: "2.25rem" }}>
              <span className="ep-section-head__eyebrow">Your Notebook Is Open</span>
              <h2 className="empty-state__title" style={{ marginTop: "0.35rem" }}>
                Have a quiet observation worth putting into words?
              </h2>
              <p className="empty-state__description" style={{ marginInline: 0, maxWidth: "56ch" }}>
                Draft privately at your own pace, preview how your page reads, and
                publish to the community whenever you feel ready.
              </p>
              <div className="empty-state__actions" style={{ justifyContent: "flex-start" }}>
                <Link
                  className="btn-editorial btn-editorial-primary"
                  to={user ? "/blog/add-new" : "/user/signup?next=%2Fblog%2Fadd-new"}
                >
                  {user ? "Open Notebook" : "Create Account & Write"}
                </Link>
                <Link className="btn-editorial btn-editorial-secondary" to="/explore">
                  Browse the Journal
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
