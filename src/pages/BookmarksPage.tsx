import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { StoryCard } from "../components/StoryCard";
import type { PostSummary } from "../types";

export function BookmarksPage() {
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getMyBookmarks()
      .then((res) => {
        if (!active) return;
        setPosts(res.posts);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Unable to load your bookmarks."
        );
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

  function handleUnbookmarked(storyId: string) {
    setPosts((prev) => prev.filter((item) => item._id !== storyId));
  }

  const gridLayout =
    posts.length === 2 || posts.length === 4 ? "two-up" : "three-up";

  return (
    <main className="editorial-main" id="main-content">
      <section className="profile-banner" aria-labelledby="bookmarks-heading">
        <div className="page-container">
          <div className="profile-banner__layout">
            <div className="profile-banner__copy">
              <p className="profile-banner__kicker">Personal Reading List</p>
              <h1 className="profile-banner__title" id="bookmarks-heading">
                Saved Bookmarks
              </h1>
              <div className="profile-banner__meta">
                <span>
                  {posts.length}{" "}
                  {posts.length === 1 ? "saved story" : "saved stories"}
                </span>
              </div>
            </div>

            <div className="profile-banner__actions">
              <Link className="btn-editorial btn-editorial-primary" to="/explore">
                Explore
              </Link>
              <Link
                className="btn-editorial btn-editorial-secondary"
                to="/user/dashboard"
              >
                My Writings
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="home-section" aria-labelledby="bookmarks-list-heading">
        <div className="page-container">
          {error && (
            <div className="editorial-alert editorial-alert--danger" role="alert">
              {error}
            </div>
          )}

          <div className="home-section__header">
            <div className="editorial-section-heading">
              <p className="editorial-section-kicker">Saved Reading</p>
              <h2 className="home-section__title" id="bookmarks-list-heading">
                Your Saved Stories
              </h2>
            </div>
            <p className="home-section__meta">
              {posts.length} {posts.length === 1 ? "article" : "articles"}
            </p>
          </div>

          {loading ? (
            <div className="ep-loading-state">Opening your reading list…</div>
          ) : posts.length > 0 ? (
            <div className="reading-grid" data-grid-layout={gridLayout}>
              {posts.map((story) => (
                <StoryCard
                  key={story._id}
                  story={story}
                  showAuthor
                  onStoryUpdated={handleStoryUpdated}
                  onUnbookmarked={handleUnbookmarked}
                />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <h3 className="empty-state__title">Your reading list is empty</h3>
              <p className="empty-state__description">
                Save essays you want to revisit later by selecting the bookmark
                button on any piece or card.
              </p>
              <div className="empty-state__actions">
                <Link
                  className="btn-editorial btn-editorial-primary"
                  to="/explore"
                >
                  Explore Writings
                </Link>
                <Link
                  className="btn-editorial btn-editorial-secondary"
                  to="/search"
                >
                  Search Archive
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
