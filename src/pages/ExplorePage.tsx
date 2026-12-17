import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Search, X } from "lucide-react";
import { api, ApiError } from "../api/client";
import { FeedEntryCard } from "../components/FeedEntryCard";
import { useAuth } from "../context/AuthContext";
import type { PostSummary, ThemeItem } from "../types";
import {
  CANONICAL_THEMES,
  getPostAuthorDisplayName,
  getTopicToneKey,
  resolveCanonicalThemeSlug,
} from "../utils/editorial";

const SORT_OPTIONS = [
  { value: "recommended", label: "Recommended" },
  { value: "newest", label: "Newest" },
  { value: "popular", label: "Popular" },
  { value: "top", label: "Top" },
] as const;

const EXPLORE_BATCH_SIZE = 6;

export function ExplorePage() {
  const { user } = useAuth();
  const { slug: routeTopicSlug } = useParams<{ slug?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawSort = searchParams.get("sort") || "recommended";
  const activeSort =
    rawSort === "newest" ||
    rawSort === "popular" ||
    rawSort === "top" ||
    rawSort === "recommended"
      ? rawSort
      : rawSort === "latest"
        ? "newest"
        : "recommended";

  const rawTopicParam = routeTopicSlug || searchParams.get("topic") || "";
  const activeTopicSlug = rawTopicParam
    ? resolveCanonicalThemeSlug(rawTopicParam)
    : "";
  const urlQuery = searchParams.get("q") || "";

  const [searchInput, setSearchInput] = useState(urlQuery);
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [topics, setTopics] = useState<ThemeItem[]>([]);
  const [popularThemes, setPopularThemes] = useState<ThemeItem[]>([]);
  const [featuredPosts, setFeaturedPosts] = useState<PostSummary[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const feedGenerationRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSearchInput(urlQuery);
  }, [urlQuery]);

  // Debounced live search syncing to URL params
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === urlQuery.trim()) return;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams();
      if (activeSort !== "recommended") params.set("sort", activeSort);
      if (activeTopicSlug) params.set("topic", activeTopicSlug);
      if (trimmed) params.set("q", trimmed);
      setSearchParams(params);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchInput, urlQuery, activeSort, activeTopicSlug, setSearchParams]);

  // Load initial batch whenever sort, topic, or search query changes
  useEffect(() => {
    const generation = ++feedGenerationRef.current;
    loadingMoreRef.current = false;
    setLoading(true);
    setLoadingMore(false);
    setError(null);
    setLoadMoreError(null);
    setCurrentPage(1);
    setHasMore(false);

    api
      .getPosts({
        sort: activeSort,
        topic: activeTopicSlug,
        q: urlQuery,
        page: 1,
        limit: EXPLORE_BATCH_SIZE,
      })
      .then((res) => {
        if (feedGenerationRef.current !== generation) return;
        setPosts(res.posts);
        setTopics(res.topics || []);
        setPopularThemes(
          res.popularThemes && res.popularThemes.length > 0
            ? res.popularThemes
            : [...(res.topics || [])].sort((a, b) => b.count - a.count)
        );
        setFeaturedPosts(res.featuredPosts || []);
        setTotalCount(res.totalCount);
        setCurrentPage(res.page || 1);
        setHasMore(
          typeof res.hasNext === "boolean"
            ? res.hasNext
            : (res.page || 1) < (res.totalPages || 1)
        );
      })
      .catch((err) => {
        if (feedGenerationRef.current !== generation) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Unable to load writings right now."
        );
      })
      .finally(() => {
        if (feedGenerationRef.current === generation) {
          setLoading(false);
        }
      });
  }, [activeSort, activeTopicSlug, urlQuery]);

  const loadNextBatch = useCallback(() => {
    if (loading || loadingMoreRef.current || !hasMore) return;
    const generation = feedGenerationRef.current;
    const nextPage = currentPage + 1;

    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(null);

    api
      .getPosts({
        sort: activeSort,
        topic: activeTopicSlug,
        q: urlQuery,
        page: nextPage,
        limit: EXPLORE_BATCH_SIZE,
      })
      .then((res) => {
        if (feedGenerationRef.current !== generation) return;
        setPosts((prev) => {
          const seenIds = new Set(prev.map((item) => item._id));
          const fresh = res.posts.filter((item) => !seenIds.has(item._id));
          return fresh.length > 0 ? [...prev, ...fresh] : prev;
        });
        setTotalCount(res.totalCount);
        setCurrentPage(res.page || nextPage);
        setHasMore(
          typeof res.hasNext === "boolean"
            ? res.hasNext
            : (res.page || nextPage) < (res.totalPages || 1)
        );
      })
      .catch((err) => {
        if (feedGenerationRef.current !== generation) return;
        setLoadMoreError(
          err instanceof ApiError
            ? err.message
            : "Could not load more writings."
        );
      })
      .finally(() => {
        if (feedGenerationRef.current === generation) {
          loadingMoreRef.current = false;
          setLoadingMore(false);
        }
      });
  }, [activeSort, activeTopicSlug, urlQuery, currentPage, hasMore, loading]);

  // Reddit-inspired endless scroll trigger via IntersectionObserver
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || loading || !hasMore || loadMoreError) return;

    if (typeof IntersectionObserver === "undefined") {
      const handleScroll = () => {
        const rect = sentinel.getBoundingClientRect();
        if (rect.top <= window.innerHeight + 320) {
          loadNextBatch();
        }
      };
      window.addEventListener("scroll", handleScroll, { passive: true });
      handleScroll();
      return () => window.removeEventListener("scroll", handleScroll);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            loadNextBatch();
            break;
          }
        }
      },
      { rootMargin: "360px 0px", threshold: 0.01 }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loading, hasMore, loadMoreError, loadNextBatch]);

  const themeCountMap = new Map(topics.map((t) => [t.slug, t.count]));
  const totalAllThemes = CANONICAL_THEMES.reduce(
    (sum, item) => sum + (themeCountMap.get(item.slug) || 0),
    0
  );

  const activeTheme = activeTopicSlug
    ? CANONICAL_THEMES.find((t) => t.slug === activeTopicSlug) || null
    : null;

  function updateExploreParams(next: {
    sort?: string;
    topic?: string;
    q?: string;
  }) {
    const params = new URLSearchParams();
    const nextSort = next.sort !== undefined ? next.sort : activeSort;
    const nextTopic = next.topic !== undefined ? next.topic : activeTopicSlug;
    const nextQ = next.q !== undefined ? next.q : urlQuery;

    if (nextSort && nextSort !== "recommended") params.set("sort", nextSort);
    if (nextTopic) params.set("topic", nextTopic);
    if (nextQ.trim()) params.set("q", nextQ.trim());
    setSearchParams(params);
  }

  function handleStoryUpdated(storyId: string, patch: Partial<PostSummary>) {
    setPosts((prev) =>
      prev.map((item) => (item._id === storyId ? { ...item, ...patch } : item))
    );
    setFeaturedPosts((prev) =>
      prev.map((item) => (item._id === storyId ? { ...item, ...patch } : item))
    );
  }

  const hasActiveFilter = Boolean(activeTopicSlug || urlQuery.trim());
  const writeHref = user
    ? "/blog/add-new"
    : "/user/signup?next=%2Fblog%2Fadd-new";

  return (
    <main className="editorial-main" id="main-content">
      <section className="ep-explore-section" aria-label="Explore reflections">
        <div className="page-container">
          <div className="ep-explore-shell">
            {/* Left Sticky Theme Navigation */}
            <aside className="ep-explore-left" aria-label="Browse by theme">
              <div className="ep-explore-card">
                <h2 className="ep-explore-card__title">Themes</h2>
                <nav className="ep-explore-theme-list">
                  <button
                    type="button"
                    className={`ep-explore-theme-btn ${
                      !activeTopicSlug ? "is-active" : ""
                    }`}
                    onClick={() => updateExploreParams({ topic: "" })}
                  >
                    <span>All Writings</span>
                    <span className="ep-explore-theme-count">
                      {totalAllThemes}
                    </span>
                  </button>
                  {CANONICAL_THEMES.map((theme) => {
                    const count = themeCountMap.get(theme.slug) || 0;
                    const isActive = activeTopicSlug === theme.slug;
                    return (
                      <button
                        key={theme.slug}
                        type="button"
                        data-topic-tone={getTopicToneKey(theme.slug)}
                        className={`ep-explore-theme-btn ${
                          isActive ? "is-active" : ""
                        }`}
                        onClick={() =>
                          updateExploreParams({ topic: theme.slug })
                        }
                      >
                        <span>{theme.label}</span>
                        <span className="ep-explore-theme-count">{count}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>
            </aside>

            {/* Center Vertical Feed */}
            <div className="ep-explore-center">
              <header className="ep-explore-header">
                <div className="ep-explore-header__top">
                  <div>
                    <span className="ep-section-head__eyebrow">
                      Everyday Philosophy
                    </span>
                    <h1 className="ep-explore-header__title">
                      {activeTheme ? activeTheme.label : "Explore Writings"}
                    </h1>
                  </div>
                  <Link
                    className="btn-editorial btn-editorial-primary"
                    to={writeHref}
                  >
                    Write
                  </Link>
                </div>
                <p className="ep-explore-header__lead">
                  {activeTheme
                    ? activeTheme.description
                    : "Thoughts on life, written by people living it. Browse essays, vote on what resonates, and join the conversation."}
                </p>
              </header>

              {/* Mobile Horizontal Theme Switcher */}
              <div className="ep-mobile-theme-bar" aria-label="Filter by theme">
                <div className="ep-mobile-theme-chips">
                  <button
                    type="button"
                    className={`topic-filter-chip ${
                      !activeTopicSlug ? "is-active" : ""
                    }`}
                    onClick={() => updateExploreParams({ topic: "" })}
                  >
                    <span>All</span>
                    <span className="topic-filter-chip__count">
                      {totalAllThemes}
                    </span>
                  </button>
                  {CANONICAL_THEMES.map((theme) => (
                    <button
                      key={theme.slug}
                      type="button"
                      data-topic-tone={getTopicToneKey(theme.slug)}
                      className={`topic-filter-chip ${
                        activeTopicSlug === theme.slug ? "is-active" : ""
                      }`}
                      onClick={() =>
                        updateExploreParams({ topic: theme.slug })
                      }
                    >
                      <span>{theme.label}</span>
                      <span className="topic-filter-chip__count">
                        {themeCountMap.get(theme.slug) || 0}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Search & Sort Controls */}
              <div className="ep-explore-controls">
                <div className="ep-explore-search">
                  <div className="ep-explore-search__wrap">
                    <Search
                      className="ep-explore-search__icon"
                      size={16}
                      aria-hidden="true"
                    />
                    <label htmlFor="explore-live-search" className="sr-only">
                      Search writings by title, keyword, or author
                    </label>
                    <input
                      id="explore-live-search"
                      type="search"
                      className="ep-explore-search__input"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder="Search reflections, questions, or authors…"
                      autoComplete="off"
                    />
                    {searchInput && (
                      <button
                        type="button"
                        className="ep-explore-search__clear"
                        aria-label="Clear search"
                        onClick={() => {
                          setSearchInput("");
                          updateExploreParams({ q: "" });
                        }}
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="ep-explore-sort-bar">
                  <div
                    className="ep-sort-tabs"
                    role="tablist"
                    aria-label="Sort writings"
                  >
                    {SORT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        role="tab"
                        aria-selected={activeSort === opt.value}
                        className={`ep-sort-tab ${
                          activeSort === opt.value ? "is-active" : ""
                        }`}
                        onClick={() =>
                          updateExploreParams({ sort: opt.value })
                        }
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <span className="ep-explore-theme-count">
                    {totalCount} {totalCount === 1 ? "writing" : "writings"}
                  </span>
                </div>

                {hasActiveFilter && (
                  <div className="ep-active-filter-row">
                    <span>
                      Showing{" "}
                      {activeTheme ? (
                        <strong>{activeTheme.label}</strong>
                      ) : (
                        "all themes"
                      )}
                      {urlQuery.trim() ? (
                        <>
                          {" "}
                          matching <strong>&ldquo;{urlQuery.trim()}&rdquo;</strong>
                        </>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      className="ep-reset-filter-btn"
                      onClick={() => {
                        setSearchInput("");
                        updateExploreParams({ topic: "", q: "" });
                      }}
                    >
                      Clear filters
                    </button>
                  </div>
                )}
              </div>

              {error && (
                <div
                  className="editorial-alert editorial-alert--danger"
                  role="alert"
                >
                  {error}
                </div>
              )}

              {loading ? (
                <div className="ep-loading-state">Loading reflections…</div>
              ) : posts.length === 0 ? (
                <section className="empty-state">
                  <h2 className="empty-state__title">
                    {urlQuery.trim()
                      ? `No writings matched “${urlQuery.trim()}”`
                      : activeTheme
                        ? `No writings in ${activeTheme.label} yet`
                        : "No writings published yet"}
                  </h2>
                  <p className="empty-state__description">
                    {hasActiveFilter
                      ? "Try clearing your filters or search terms, or write the first reflection on this topic."
                      : "Be the first writer to share a reflection with the community."}
                  </p>
                  <div className="empty-state__actions">
                    {hasActiveFilter && (
                      <button
                        type="button"
                        className="btn-editorial btn-editorial-secondary"
                        onClick={() => {
                          setSearchInput("");
                          updateExploreParams({ topic: "", q: "" });
                        }}
                      >
                        View All Writings
                      </button>
                    )}
                    <Link
                      className="btn-editorial btn-editorial-primary"
                      to={writeHref}
                    >
                      Start Writing
                    </Link>
                  </div>
                </section>
              ) : (
                <>
                  <div className="ep-feed-list">
                    {posts.map((story) => (
                      <FeedEntryCard
                        key={story._id}
                        story={story}
                        showAuthor
                        headingLevel="h2"
                        onStoryUpdated={handleStoryUpdated}
                      />
                    ))}
                  </div>

                  {/* Reddit-style endless scroll sentinel & status */}
                  <div
                    ref={sentinelRef}
                    className="ep-feed-sentinel"
                    aria-live="polite"
                  >
                    {loadingMore ? (
                      <div className="ep-feed-loader">
                        <span
                          className="ep-feed-loader__spinner"
                          aria-hidden="true"
                        />
                        <span>Loading more reflections…</span>
                      </div>
                    ) : loadMoreError ? (
                      <div className="ep-feed-loader ep-feed-loader--error">
                        <span>{loadMoreError}</span>
                        <button
                          type="button"
                          className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                          onClick={loadNextBatch}
                        >
                          Try again
                        </button>
                      </div>
                    ) : !hasMore ? (
                      <p className="ep-feed-end">
                        You&rsquo;ve reached the end &middot; {posts.length}{" "}
                        {posts.length === 1 ? "writing" : "writings"} shown
                      </p>
                    ) : null}
                  </div>
                </>
              )}
            </div>

            {/* Right Sticky Discovery Sidebar */}
            <aside className="ep-explore-right" aria-label="Highlights">
              {popularThemes.length > 0 && (
                <div className="ep-explore-card">
                  <h2 className="ep-explore-card__title">Popular Themes</h2>
                  <div className="ep-sidebar-list">
                    {popularThemes.slice(0, 4).map((theme) => (
                      <button
                        key={theme.slug}
                        type="button"
                        className="ep-sidebar-item"
                        onClick={() =>
                          updateExploreParams({ topic: theme.slug })
                        }
                        style={{
                          background: "transparent",
                          border: 0,
                          borderBottom: "1px solid var(--color-border)",
                          textAlign: "left",
                          cursor: "pointer",
                          width: "100%",
                          paddingInline: 0,
                        }}
                      >
                        <span className="ep-sidebar-item__title">
                          {theme.label}
                        </span>
                        <span className="ep-sidebar-item__meta">
                          {theme.count} {theme.count === 1 ? "essay" : "essays"}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {featuredPosts.length > 0 && (
                <div className="ep-explore-card">
                  <h2 className="ep-explore-card__title">Featured Writings</h2>
                  <div className="ep-sidebar-list">
                    {featuredPosts.slice(0, 3).map((item) => (
                      <Link
                        key={item._id}
                        className="ep-sidebar-item"
                        to={`/blog/${item._id}`}
                      >
                        <span className="ep-sidebar-item__title">
                          {item.title}
                        </span>
                        <span className="ep-sidebar-item__meta">
                          {getPostAuthorDisplayName(item)} &middot;{" "}
                          {item.score >= 0 ? `+${item.score}` : item.score}{" "}
                          score &middot; {item.commentCount}{" "}
                          {item.commentCount === 1 ? "comment" : "comments"}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              <div className="ep-explore-card">
                <h2 className="ep-explore-card__title">
                  About Everyday Philosophy
                </h2>
                <p className="ep-explore-header__lead">
                  An editorial space where writing comes first. Share honest
                  reflections under your real name or a pen name.
                </p>
                <div style={{ marginTop: "0.85rem" }}>
                  <Link
                    className="btn-editorial btn-editorial-primary btn-editorial-sm"
                    to={writeHref}
                  >
                    Write an Essay
                  </Link>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </section>
    </main>
  );
}
