import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { StoryCard } from "../components/StoryCard";
import { VoteAndBookmarkActions } from "../components/VoteAndBookmarkActions";
import { useAuth } from "../context/AuthContext";
import type { DirectoryAuthor, PostSummary, ThemeItem } from "../types";
import {
  estimateReadingTime,
  formatShortDate,
  getMonogram,
  getStoryExcerpt,
  getTopicToneKey,
} from "../utils/editorial";

const SORT_OPTIONS = [
  { value: "recommended", label: "Recommended" },
  { value: "newest", label: "Newest" },
  { value: "popular", label: "Popular" },
  { value: "top", label: "Top" },
] as const;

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

  const activeTopicSlug = routeTopicSlug || searchParams.get("topic") || "";
  const query = searchParams.get("q") || "";
  const pageParam = parseInt(searchParams.get("page") || "1", 10);
  const currentPage = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;

  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [topics, setTopics] = useState<ThemeItem[]>([]);
  const [authors, setAuthors] = useState<DirectoryAuthor[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getPosts({
        sort: activeSort,
        topic: activeTopicSlug,
        q: query,
        page: currentPage,
        limit: 10,
      })
      .then((res) => {
        if (!active) return;
        setPosts(res.posts);
        setTopics(res.topics);
        setAuthors(res.featuredAuthors || []);
        setTotalCount(res.totalCount);
        setTotalPages(res.totalPages);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Unable to load writings right now."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeSort, activeTopicSlug, query, currentPage]);

  const activeTopicEntry = topics.find((t) => t.slug === activeTopicSlug);
  const activeTopicLabel = activeTopicEntry
    ? activeTopicEntry.label
    : activeTopicSlug
      ? activeTopicSlug
          .split("-")
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(" ")
      : "";

  function updateExploreParams(next: {
    sort?: string;
    topic?: string;
    page?: number;
  }) {
    const params = new URLSearchParams();
    const nextSort = next.sort !== undefined ? next.sort : activeSort;
    const nextTopic = next.topic !== undefined ? next.topic : activeTopicSlug;
    const nextPage = next.page !== undefined ? next.page : 1;

    if (nextSort && nextSort !== "recommended") params.set("sort", nextSort);
    if (nextTopic) params.set("topic", nextTopic);
    if (query) params.set("q", query);
    if (nextPage > 1) params.set("page", String(nextPage));
    setSearchParams(params);
  }

  function handleStoryUpdated(storyId: string, patch: Partial<PostSummary>) {
    setPosts((prev) =>
      prev.map((item) => (item._id === storyId ? { ...item, ...patch } : item))
    );
  }

  const showLeadFeature = currentPage === 1 && posts.length > 0 && !query;
  const leadStory = showLeadFeature ? posts[0] : null;
  const gridStories = showLeadFeature ? posts.slice(1) : posts;
  const gridLayout =
    gridStories.length === 2 || gridStories.length === 4 ? "two-up" : "three-up";

  const bannerTitle = activeTopicLabel
    ? activeTopicLabel
    : activeSort === "popular"
      ? "Most Appreciated"
      : activeSort === "top"
        ? "Highest Rated"
        : activeSort === "newest"
          ? "Newest Reflections"
          : "Explore";

  return (
    <main className="editorial-main" id="main-content">
      <header className="ep-page-banner">
        <div className="page-container">
          <div className="ep-page-banner__inner">
            <div className="ep-page-banner__copy">
              <span className="ep-section-head__eyebrow">
                Everyday Philosophy
              </span>
              <h1 className="ep-page-banner__title">{bannerTitle}</h1>
              <p className="ep-page-banner__lead">
                {activeTopicEntry?.description ||
                  "Thoughts on life, written by people living it. Personal reflections, observations, and questions without easy answers."}
              </p>
            </div>

            <div className="reading-room-controls">
              <div className="folio-tabs" role="tablist" aria-label="Order writings">
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    role="tab"
                    aria-selected={activeSort === opt.value}
                    className={`folio-tabs__link ${
                      activeSort === opt.value ? "is-active" : ""
                    }`}
                    style={{ background: "transparent", border: 0, cursor: "pointer" }}
                    onClick={() => updateExploreParams({ sort: opt.value, page: 1 })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <Link
                className="btn-editorial btn-editorial-primary"
                to={
                  user
                    ? "/blog/add-new"
                    : "/user/signup?next=%2Fblog%2Fadd-new"
                }
              >
                Write
              </Link>
            </div>
          </div>

          {topics.length > 0 && (
            <nav className="ep-theme-rail" aria-label="Filter by theme">
              <button
                type="button"
                className={`ep-theme-rail__link ${
                  !activeTopicSlug ? "is-active" : ""
                }`}
                style={{ background: "transparent", border: 0, cursor: "pointer" }}
                onClick={() => updateExploreParams({ topic: "", page: 1 })}
              >
                All Writings
              </button>
              {topics.slice(0, 10).map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  data-topic-tone={getTopicToneKey(item.slug)}
                  className={`ep-theme-rail__link ${
                    activeTopicSlug === item.slug ? "is-active" : ""
                  }`}
                  style={{ background: "transparent", border: 0, cursor: "pointer" }}
                  onClick={() => updateExploreParams({ topic: item.slug, page: 1 })}
                >
                  <span>{item.label}</span>
                  <span className="ep-theme-rail__count">{item.count}</span>
                </button>
              ))}
            </nav>
          )}
        </div>
      </header>

      <section className="ep-section" aria-label="Published writings">
        <div className="page-container">
          {error && (
            <div className="editorial-alert editorial-alert--danger" role="alert">
              {error}
            </div>
          )}

          {loading ? (
            <div className="ep-loading-state">Loading reflections…</div>
          ) : posts.length === 0 ? (
            <section className="empty-state">
              <h2 className="empty-state__title">
                {activeTopicLabel
                  ? `No writings in “${activeTopicLabel}” yet`
                  : "No writings published yet"}
              </h2>
              <p className="empty-state__description">
                Be the first to share a reflection or observation on Everyday
                Philosophy.
              </p>
              <div className="empty-state__actions">
                <Link
                  className="btn-editorial btn-editorial-primary"
                  to={user ? "/blog/add-new" : "/user/signup?next=%2Fblog%2Fadd-new"}
                >
                  Start Writing
                </Link>
                {activeTopicLabel && (
                  <button
                    type="button"
                    className="btn-editorial btn-editorial-secondary"
                    onClick={() => updateExploreParams({ topic: "", page: 1 })}
                  >
                    View All Writings
                  </button>
                )}
              </div>
            </section>
          ) : (
            <>
              {leadStory && (
                <article
                  className="secondary-feature"
                  data-story-card={leadStory._id}
                >
                  <div className="secondary-feature__content">
                    <div className="story-meta">
                      {leadStory.topic && leadStory.topicSlug && (
                        <>
                          <Link
                            className="story-topic-link"
                            data-topic-tone={getTopicToneKey(leadStory.topicSlug)}
                            to={`/explore?topic=${encodeURIComponent(
                              leadStory.topicSlug
                            )}`}
                          >
                            {leadStory.topic}
                          </Link>
                          <span className="story-meta__sep" aria-hidden="true">
                            &middot;
                          </span>
                        </>
                      )}
                      {formatShortDate(leadStory.createdAt) && (
                        <time
                          dateTime={new Date(leadStory.createdAt).toISOString()}
                        >
                          {formatShortDate(leadStory.createdAt)}
                        </time>
                      )}
                      {estimateReadingTime(leadStory.body) && (
                        <>
                          <span className="story-meta__sep" aria-hidden="true">
                            &middot;
                          </span>
                          <span>{estimateReadingTime(leadStory.body)}</span>
                        </>
                      )}
                    </div>

                    <h2 className="secondary-feature__title">
                      <Link to={`/blog/${leadStory._id}`}>
                        {leadStory.title}
                      </Link>
                    </h2>

                    {getStoryExcerpt(leadStory, 210) && (
                      <p className="secondary-feature__excerpt">
                        {getStoryExcerpt(leadStory, 210)}
                      </p>
                    )}

                    <div className="secondary-feature__footer">
                      <div className="author-byline">
                        <img
                          className="author-byline__avatar"
                          src={
                            leadStory.createdBy?.profileImageURL ||
                            "/images/default.png"
                          }
                          alt={
                            leadStory.createdBy?.fullName ||
                            "Everyday Philosophy"
                          }
                          width={30}
                          height={30}
                          referrerPolicy="no-referrer"
                        />
                        {leadStory.createdBy?._id ? (
                          <Link
                            className="author-byline__name author-byline__link"
                            to={`/user/profile/${leadStory.createdBy._id}`}
                          >
                            {leadStory.createdBy.fullName}
                          </Link>
                        ) : (
                          <span className="author-byline__name">
                            Everyday Philosophy
                          </span>
                        )}
                      </div>

                      <VoteAndBookmarkActions
                        story={leadStory}
                        variant="card"
                        onStoryUpdated={(patch) =>
                          handleStoryUpdated(leadStory._id, patch)
                        }
                      />
                    </div>
                  </div>

                  <Link
                    className="secondary-feature__media-link"
                    to={`/blog/${leadStory._id}`}
                    aria-label={`Read ${leadStory.title}`}
                  >
                    <div className="ep-plate">
                      <div
                        className={`story-media-frame secondary-feature__frame ${
                          leadStory.coverImageURL ? "" : "is-fallback"
                        }`}
                      >
                        {leadStory.coverImageURL && (
                          <img
                            className="story-media-frame__img"
                            src={leadStory.coverImageURL}
                            alt={leadStory.coverImageAlt || leadStory.title}
                            referrerPolicy="no-referrer"
                          />
                        )}
                        <div
                          className="story-media-frame__fallback"
                          aria-hidden="true"
                        >
                          <span className="story-media-frame__monogram">
                            {getMonogram(leadStory.title)}
                          </span>
                          <span className="story-media-frame__caption">
                            Everyday Philosophy
                          </span>
                        </div>
                      </div>
                    </div>
                  </Link>
                </article>
              )}

              {gridStories.length > 0 && (
                <div className="reading-grid" data-grid-layout={gridLayout}>
                  {gridStories.map((story) => (
                    <StoryCard
                      key={story._id}
                      story={story}
                      showAuthor
                      onStoryUpdated={handleStoryUpdated}
                    />
                  ))}
                </div>
              )}

              {totalPages > 1 && (
                <nav className="ep-pagination" aria-label="Pagination">
                  <span className="ep-pagination__info">
                    Page {currentPage} of {totalPages} &middot; {totalCount}{" "}
                    {totalCount === 1 ? "writing" : "writings"}
                  </span>
                  <div className="ep-pagination__actions">
                    <button
                      type="button"
                      className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                      disabled={currentPage <= 1}
                      onClick={() =>
                        updateExploreParams({ page: currentPage - 1 })
                      }
                    >
                      &larr; Previous
                    </button>
                    <button
                      type="button"
                      className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                      disabled={currentPage >= totalPages}
                      onClick={() =>
                        updateExploreParams({ page: currentPage + 1 })
                      }
                    >
                      Next &rarr;
                    </button>
                  </div>
                </nav>
              )}
            </>
          )}
        </div>
      </section>

      {authors.length >= 2 && (
        <section className="ep-section" aria-labelledby="writers-heading">
          <div className="page-container">
            <div className="ep-section-head">
              <div className="ep-section-head__group">
                <span className="ep-section-head__eyebrow">
                  Community Voices
                </span>
                <h2 className="ep-section-head__title" id="writers-heading">
                  Writers shaping this journal
                </h2>
              </div>
            </div>

            <div className="writers-directory">
              {authors.map((author) => (
                <Link
                  className="writer-row"
                  key={author._id}
                  to={`/user/profile/${author._id}`}
                >
                  <img
                    className="writer-row__avatar"
                    src={author.profileImageURL}
                    alt={author.fullName}
                    width={48}
                    height={48}
                    referrerPolicy="no-referrer"
                  />
                  <div className="writer-row__info">
                    <span className="writer-row__role">
                      {author.isEditorialAccount
                        ? "Editorial Desk"
                        : "Community Writer"}
                    </span>
                    <span className="writer-row__name">{author.fullName}</span>
                    <span className="writer-row__meta">
                      {author.storyCount}{" "}
                      {author.storyCount === 1 ? "essay" : "essays"}
                    </span>
                  </div>
                  <span className="writer-row__arrow" aria-hidden="true">
                    &rarr;
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
