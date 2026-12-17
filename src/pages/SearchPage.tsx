import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { FeedEntryCard } from "../components/FeedEntryCard";
import type { PostSummary, ThemeItem } from "../types";
import {
  CANONICAL_THEMES,
  getTopicToneKey,
  resolveCanonicalThemeSlug,
} from "../utils/editorial";

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeQuery = (searchParams.get("q") || "").trim();
  const rawTopicSlug = (searchParams.get("topic") || "").trim();
  const activeTopicSlug = rawTopicSlug
    ? resolveCanonicalThemeSlug(rawTopicSlug)
    : "";
  const pageParam = parseInt(searchParams.get("page") || "1", 10);
  const currentPage = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;

  const [inputValue, setInputValue] = useState(activeQuery);
  const [topics, setTopics] = useState<ThemeItem[]>([]);
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setInputValue(activeQuery);
  }, [activeQuery]);

  useEffect(() => {
    let active = true;
    api
      .getThemes()
      .then((res) => {
        if (active) setTopics(res.themes);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const hasSearched = Boolean(activeQuery || activeTopicSlug);

  useEffect(() => {
    if (!hasSearched) {
      setPosts([]);
      setTotalCount(0);
      setTotalPages(1);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    api
      .getPosts({
        q: activeQuery,
        topic: activeTopicSlug,
        sort: "newest",
        page: currentPage,
        limit: 10,
      })
      .then((res) => {
        if (!active) return;
        setPosts(res.posts);
        if (res.topics.length > 0) setTopics(res.topics);
        setTotalCount(res.totalCount);
        setTotalPages(res.totalPages);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : "Search failed right now."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [hasSearched, activeQuery, activeTopicSlug, currentPage]);

  function updateSearch(next: { q?: string; topic?: string; page?: number }) {
    const params = new URLSearchParams();
    const qVal = next.q !== undefined ? next.q.trim() : activeQuery;
    const topicVal = next.topic !== undefined ? next.topic : activeTopicSlug;
    const pageVal = next.page !== undefined ? next.page : 1;

    if (qVal) params.set("q", qVal);
    if (topicVal) params.set("topic", topicVal);
    if (pageVal > 1) params.set("page", String(pageVal));
    setSearchParams(params);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    updateSearch({ q: inputValue, page: 1 });
  }

  function handleStoryUpdated(storyId: string, patch: Partial<PostSummary>) {
    setPosts((prev) =>
      prev.map((item) => (item._id === storyId ? { ...item, ...patch } : item))
    );
  }

  const themeCountMap = new Map(topics.map((t) => [t.slug, t.count]));
  const activeTopicEntry = CANONICAL_THEMES.find(
    (t) => t.slug === activeTopicSlug
  );
  const selectedTopicLabel = activeTopicEntry ? activeTopicEntry.label : "";

  return (
    <main className="editorial-main" id="main-content">
      <section className="search-hero" aria-labelledby="search-page-heading">
        <div className="page-container">
          <div className="search-hero__inner">
            <p className="profile-banner__kicker">Story Archive</p>
            <h1 className="profile-banner__title" id="search-page-heading">
              Search Writings
            </h1>
            <p className="search-hero__lead">
              Explore published essays by headline, keyword, theme, or author
              name.
            </p>

            <form
              className="search-page-form"
              onSubmit={handleSubmit}
              role="search"
              aria-label="Search writings"
            >
              <label htmlFor="search-page-input" className="sr-only">
                Search writings by title, content, topic, or author
              </label>
              <input
                type="search"
                id="search-page-input"
                name="q"
                className="editorial-input search-page-form__input"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Search titles, themes, or authors..."
                maxLength={100}
                autoComplete="off"
              />
              <button type="submit" className="btn-editorial btn-editorial-primary">
                Search
              </button>
            </form>

            <div className="search-topic-filters" aria-label="Filter by theme">
              <span className="search-topic-filters__label">
                Filter by theme:
              </span>
              <div className="topic-filter-bar">
                <button
                  type="button"
                  className={`topic-filter-chip ${
                    !activeTopicSlug ? "is-active" : ""
                  }`}
                  style={{ cursor: "pointer" }}
                  onClick={() => updateSearch({ topic: "", page: 1 })}
                >
                  All themes
                </button>
                {CANONICAL_THEMES.map((item) => (
                  <button
                    type="button"
                    key={item.slug}
                    data-topic-tone={getTopicToneKey(item.slug)}
                    className={`topic-filter-chip ${
                      activeTopicSlug === item.slug ? "is-active" : ""
                    }`}
                    style={{ cursor: "pointer" }}
                    onClick={() => updateSearch({ topic: item.slug, page: 1 })}
                  >
                    <span>{item.label}</span>
                    <span className="topic-filter-chip__count">
                      {themeCountMap.get(item.slug) || 0}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="search-hero__links">
              <Link className="editorial-link--muted" to="/explore?sort=newest">
                Explore Newest
              </Link>
              <span className="story-meta__sep" aria-hidden="true">
                &middot;
              </span>
              <Link className="editorial-link--muted" to="/explore?sort=popular">
                Popular Writings
              </Link>
              <span className="story-meta__sep" aria-hidden="true">
                &middot;
              </span>
              <Link className="editorial-link--muted" to="/topics">
                All Themes
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="home-section" aria-labelledby="search-results-heading">
        <div className="page-container page-container--prose">
          {error && (
            <div className="editorial-alert editorial-alert--danger" role="alert">
              {error}
            </div>
          )}

          {!hasSearched ? (
            <div className="empty-state">
              <h2 className="empty-state__title" id="search-results-heading">
                Enter a keyword or pick a theme
              </h2>
              <p className="empty-state__description">
                Search across titles, reflections, themes, or writer names in
                the Everyday Philosophy archive.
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
                  to="/topics"
                >
                  Browse Themes
                </Link>
              </div>
            </div>
          ) : loading ? (
            <div className="ep-loading-state">Searching archive…</div>
          ) : posts.length > 0 ? (
            <>
              <div className="home-section__header">
                <div className="editorial-section-heading">
                  <p className="editorial-section-kicker">Archive Results</p>
                  <h2 className="home-section__title" id="search-results-heading">
                    {activeQuery && selectedTopicLabel
                      ? `Results for “${activeQuery}” in ${selectedTopicLabel}`
                      : activeQuery
                        ? `Results for “${activeQuery}”`
                        : `Writings in ${selectedTopicLabel}`}
                  </h2>
                  {activeTopicSlug && (
                    <p className="search-active-filter">
                      <button
                        type="button"
                        className="editorial-link--muted"
                        style={{
                          background: "transparent",
                          border: 0,
                          padding: 0,
                          cursor: "pointer",
                        }}
                        onClick={() => updateSearch({ topic: "", page: 1 })}
                      >
                        Clear theme filter
                      </button>
                      <span className="story-meta__sep" aria-hidden="true">
                        &middot;
                      </span>
                      <Link
                        className="editorial-link--muted"
                        to={`/explore?topic=${encodeURIComponent(activeTopicSlug)}`}
                      >
                        Open in Explore &rarr;
                      </Link>
                    </p>
                  )}
                </div>
                <p className="home-section__meta">
                  {totalCount} {totalCount === 1 ? "writing found" : "writings found"}
                  {totalPages > 1 ? ` · Page ${currentPage} of ${totalPages}` : ""}
                </p>
              </div>

              <div className="ep-feed-list">
                {posts.map((story) => (
                  <FeedEntryCard
                    key={story._id}
                    story={story}
                    showAuthor
                    onStoryUpdated={handleStoryUpdated}
                  />
                ))}
              </div>

              {totalPages > 1 && (
                <nav className="ep-pagination" aria-label="Search pagination">
                  <span className="ep-pagination__info">
                    Page {currentPage} of {totalPages}
                  </span>
                  <div className="ep-pagination__actions">
                    <button
                      type="button"
                      className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                      disabled={currentPage <= 1}
                      onClick={() => updateSearch({ page: currentPage - 1 })}
                    >
                      &larr; Previous
                    </button>
                    <button
                      type="button"
                      className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                      disabled={currentPage >= totalPages}
                      onClick={() => updateSearch({ page: currentPage + 1 })}
                    >
                      Next &rarr;
                    </button>
                  </div>
                </nav>
              )}
            </>
          ) : (
            <div className="empty-state">
              <h2 className="empty-state__title" id="search-results-heading">
                {activeQuery && selectedTopicLabel
                  ? `No writings matched “${activeQuery}” in ${selectedTopicLabel}`
                  : activeQuery
                    ? `No writings matched “${activeQuery}”`
                    : `No writings found in ${selectedTopicLabel}`}
              </h2>
              <p className="empty-state__description">
                Try checking your spelling, clearing the theme filter, or
                exploring the full archive.
              </p>
              <div className="empty-state__actions">
                {activeTopicSlug && activeQuery ? (
                  <button
                    type="button"
                    className="btn-editorial btn-editorial-primary"
                    onClick={() => updateSearch({ topic: "", page: 1 })}
                  >
                    Search All Themes
                  </button>
                ) : (
                  <Link
                    className="btn-editorial btn-editorial-primary"
                    to="/explore"
                  >
                    Explore Writings
                  </Link>
                )}
                <Link
                  className="btn-editorial btn-editorial-secondary"
                  to="/topics"
                >
                  Browse Themes
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
