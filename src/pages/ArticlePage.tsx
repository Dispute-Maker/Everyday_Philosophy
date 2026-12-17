import { Fragment, useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Flag, Share2 } from "lucide-react";
import { api, ApiError } from "../api/client";
import { CommentThread } from "../components/CommentThread";
import { FeedEntryCard } from "../components/FeedEntryCard";
import { ReportModal } from "../components/Modals";
import { VoteAndBookmarkActions } from "../components/VoteAndBookmarkActions";
import { useAuth } from "../context/AuthContext";
import type { CommentItem, PostSummary } from "../types";
import {
  copyOrSharePost,
  estimateReadingTime,
  formatLongDate,
  getPostAuthorDisplayName,
  getTopicToneKey,
  parseProseBlocks,
} from "../utils/editorial";

export function ArticlePage() {
  const { id = "" } = useParams<{ id: string }>();
  const { user } = useAuth();

  const [post, setPost] = useState<PostSummary | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentCount, setCommentCount] = useState(0);
  const [relatedPosts, setRelatedPosts] = useState<PostSummary[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const [reportTarget, setReportTarget] = useState<{
    targetType: "post" | "comment";
    targetId: string;
    label: string;
  } | null>(null);

  const loadArticle = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getPost(id);
      setPost(data.post);
      setComments(data.comments);
      setCommentCount(data.commentCount);
      setRelatedPosts(data.relatedPosts);
      setIsOwner(data.isOwner);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Writing could not be loaded."
      );
      setPost(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadArticle();
    window.scrollTo({ top: 0 });
  }, [loadArticle]);

  const refreshComments = useCallback(async () => {
    if (!id) return;
    const data = await api.getPost(id);
    setComments(data.comments);
    setCommentCount(data.commentCount);
  }, [id]);

  useEffect(() => {
    function handleScroll() {
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) {
        setProgress(0);
        return;
      }
      const ratio = Math.min(1, Math.max(0, window.scrollY / docHeight));
      setProgress(Math.round(ratio * 100));
    }
    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, [post?._id]);

  async function handleShareArticle(targetPost: PostSummary) {
    const outcome = await copyOrSharePost(
      `/blog/${targetPost._id}`,
      targetPost.title
    );
    if (outcome === "copied") {
      setShareFeedback("Link copied");
      window.setTimeout(() => setShareFeedback(null), 2200);
    } else if (outcome === "shared") {
      setShareFeedback("Shared");
      window.setTimeout(() => setShareFeedback(null), 2200);
    }
  }

  if (loading) {
    return (
      <main className="article-main">
        <div className="page-container ep-loading-state">
          Opening reflection…
        </div>
      </main>
    );
  }

  if (error || !post) {
    return (
      <main className="article-main">
        <div className="page-container" style={{ paddingBlock: "4rem" }}>
          <section className="empty-state">
            <h1 className="empty-state__title">Writing Not Found</h1>
            <p className="empty-state__description">
              {error ||
                "This reflection may have been moved, made private, or deleted."}
            </p>
            <div className="empty-state__actions">
              <Link className="btn-editorial btn-editorial-primary" to="/explore">
                Back to Explore
              </Link>
            </div>
          </section>
        </div>
      </main>
    );
  }

  const publishedDate = formatLongDate(post.createdAt);
  const readingTime = estimateReadingTime(post.body);
  const proseBlocks = parseProseBlocks(post.body);
  const coverAvailable = Boolean(post.coverImageURL?.trim());
  const authorId = post.createdBy?._id ? String(post.createdBy._id) : null;
  const authorName = getPostAuthorDisplayName(post);
  const authorAvatar = post.createdBy?.profileImageURL || "/images/default.png";
  const authorBio = post.createdBy?.bio?.trim() || "";
  const isDraft = Boolean(post.isDraft);
  const isEditorial = Boolean(
    post.isEditorial || post.createdBy?.isEditorialAccount
  );

  function updateLocalPost(patch: Partial<PostSummary>) {
    setPost((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  function updateRelatedPost(storyId: string, patch: Partial<PostSummary>) {
    setRelatedPosts((prev) =>
      prev.map((item) => (item._id === storyId ? { ...item, ...patch } : item))
    );
  }

  return (
    <>
      <div
        className="reading-progress"
        role="progressbar"
        aria-label="Reading progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
      >
        <div
          className="reading-progress__bar"
          style={{ width: `${progress}%` }}
        />
      </div>

      <main className="article-main" id="main-content">
        <div className="page-container page-container--prose">
          {isDraft && (
            <div className="draft-banner" role="status">
              <span>
                <strong>Private draft</strong> &mdash; Only visible to you until
                published.
              </span>
              <Link
                className="btn-editorial btn-editorial-primary btn-editorial-sm"
                to={`/blog/${post._id}/edit`}
              >
                Continue Editing
              </Link>
            </div>
          )}

          <div className="article-back-bar">
            <Link
              className="article-back-link"
              to={isDraft ? "/user/dashboard?tab=drafts" : "/explore"}
            >
              <span className="article-back-link__arrow" aria-hidden="true">
                &larr;
              </span>
              {isDraft ? "Back to My Writings" : "Back to Explore"}
            </Link>
            {post.topic && post.topicSlug && !isDraft && (
              <>
                <span className="story-meta__sep" aria-hidden="true">
                  &middot;
                </span>
                <Link
                  className="editorial-link--muted"
                  to={`/explore?topic=${encodeURIComponent(post.topicSlug)}`}
                >
                  More in {post.topic}
                </Link>
              </>
            )}
          </div>
        </div>

        <article aria-labelledby="article-title">
          <header className="article-header">
            <div className="page-container page-container--prose">
              {post.topic && post.topicSlug && (
                <p className="article-topic-kicker">
                  <Link
                    className="story-topic-link"
                    data-topic-tone={getTopicToneKey(post.topicSlug)}
                    to={`/explore?topic=${encodeURIComponent(post.topicSlug)}`}
                  >
                    {post.topic}
                  </Link>
                </p>
              )}

              <h1 className="article-header__title" id="article-title">
                {post.title}
              </h1>

              <div className="article-header__byline">
                <div className="article-author">
                  <img
                    className="article-author__avatar"
                    src={authorAvatar}
                    alt={authorName}
                    width={44}
                    height={44}
                    referrerPolicy="no-referrer"
                  />
                  <div className="article-author__info">
                    {authorId ? (
                      <Link
                        className="article-author__name author-byline__link"
                        to={`/user/profile/${authorId}`}
                      >
                        {authorName}
                      </Link>
                    ) : (
                      <span className="article-author__name">{authorName}</span>
                    )}

                    {(publishedDate || readingTime || isEditorial) && (
                      <div className="article-author__meta">
                        {isEditorial && (
                          <>
                            <span className="editorial-attribution">
                              Editorial Desk
                            </span>
                            {(publishedDate || readingTime) && (
                              <span
                                className="story-meta__sep"
                                aria-hidden="true"
                              >
                                &middot;
                              </span>
                            )}
                          </>
                        )}
                        {publishedDate && (
                          <time
                            dateTime={new Date(post.createdAt).toISOString()}
                          >
                            {publishedDate}
                          </time>
                        )}
                        {publishedDate && readingTime && (
                          <span className="story-meta__sep" aria-hidden="true">
                            &middot;
                          </span>
                        )}
                        {readingTime && <span>{readingTime}</span>}
                      </div>
                    )}
                  </div>
                </div>

                <div className="article-header__actions">
                  {isOwner && (
                    <Link
                      className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                      to={`/blog/${post._id}/edit`}
                    >
                      Edit
                    </Link>
                  )}

                  {!isDraft && (
                    <>
                      <VoteAndBookmarkActions
                        story={post}
                        variant="article"
                        onStoryUpdated={updateLocalPost}
                      />
                      <a className="editorial-link--muted" href="#comments">
                        {commentCount}{" "}
                        {commentCount === 1 ? "comment" : "comments"}
                      </a>
                      <button
                        type="button"
                        className="ep-comment-action"
                        onClick={() => void handleShareArticle(post)}
                      >
                        <Share2 size={14} aria-hidden="true" />
                        <span>Share</span>
                      </button>
                      {shareFeedback && (
                        <span className="ep-share-feedback" role="status">
                          {shareFeedback}
                        </span>
                      )}
                      {user && !isOwner && (
                        <button
                          type="button"
                          className="ep-comment-action"
                          title="Report writing"
                          onClick={() =>
                            setReportTarget({
                              targetType: "post",
                              targetId: post._id,
                              label: post.title,
                            })
                          }
                        >
                          <Flag size={14} />
                          <span>Report</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </header>

          {coverAvailable && (
            <div className="article-cover">
              <figure className="article-cover__figure">
                <div className="story-media-frame article-cover__frame">
                  <img
                    className="story-media-frame__img"
                    src={post.coverImageURL}
                    alt={post.coverImageAlt || post.title}
                    loading="eager"
                    decoding="async"
                    referrerPolicy="no-referrer"
                  />
                </div>
                {post.coverImageAlt && (
                  <figcaption className="ep-article-figure-caption">
                    {post.coverImageAlt}
                  </figcaption>
                )}
              </figure>
            </div>
          )}

          <div className="page-container page-container--prose">
            <div className="article-prose">
              {proseBlocks.length > 0 ? (
                proseBlocks.map((block, idx) => {
                  if (block.type === "heading") {
                    return (
                      <h2 className="article-prose__heading" key={idx}>
                        {block.text}
                      </h2>
                    );
                  }
                  if (block.type === "quote") {
                    return (
                      <blockquote
                        className="article-prose__pullquote"
                        key={idx}
                      >
                        {block.text}
                      </blockquote>
                    );
                  }
                  if (block.type === "divider") {
                    return <hr className="article-prose__divider" key={idx} />;
                  }
                  return (
                    <p
                      className={block.isLead ? "article-prose__lead" : ""}
                      key={idx}
                    >
                      {(block.lines || []).map((line, lineIdx) => (
                        <Fragment key={lineIdx}>
                          {line}
                          {lineIdx < (block.lines?.length || 0) - 1 && <br />}
                        </Fragment>
                      ))}
                    </p>
                  );
                })
              ) : post.body ? (
                <p>{post.body}</p>
              ) : null}
            </div>

            {!isDraft && (
              <div
                className="article-engagement-bar"
                aria-label="Writing actions"
              >
                <VoteAndBookmarkActions
                  story={post}
                  variant="article"
                  onStoryUpdated={updateLocalPost}
                />
                <div className="ep-feed-entry__actions">
                  <a className="editorial-link--muted" href="#comments">
                    {commentCount} {commentCount === 1 ? "comment" : "comments"}
                  </a>
                  <button
                    type="button"
                    className="ep-feed-action-link"
                    onClick={() => void handleShareArticle(post)}
                  >
                    <Share2 size={15} aria-hidden="true" />
                    <span>Share</span>
                  </button>
                  {shareFeedback && (
                    <span className="ep-share-feedback" role="status">
                      {shareFeedback}
                    </span>
                  )}
                </div>
              </div>
            )}

            <footer className="article-endnote">
              <div className="article-author">
                <img
                  className="article-author__avatar"
                  src={authorAvatar}
                  alt={authorName}
                  width={44}
                  height={44}
                  referrerPolicy="no-referrer"
                />
                <div className="article-author__info">
                  <span className="article-endnote__label">
                    {isEditorial ? "Published by" : "Written by"}
                  </span>
                  {authorId ? (
                    <Link
                      className="article-author__name author-byline__link"
                      to={`/user/profile/${authorId}`}
                    >
                      {authorName}
                    </Link>
                  ) : (
                    <span className="article-author__name">{authorName}</span>
                  )}
                  {authorBio && (
                    <p className="author-bio author-bio--compact">{authorBio}</p>
                  )}
                </div>
              </div>

              <Link className="article-back-link" to="/explore">
                <span className="article-back-link__arrow" aria-hidden="true">
                  &larr;
                </span>
                More writings
              </Link>
            </footer>
          </div>
        </article>

        {!isDraft && (
          <>
            <CommentThread
              postId={post._id}
              comments={comments}
              totalCount={commentCount}
              onRefreshComments={refreshComments}
              onReportComment={(comment) =>
                setReportTarget({
                  targetType: "comment",
                  targetId: comment._id,
                  label: `Comment by ${comment.createdBy?.fullName || "reader"}`,
                })
              }
            />

            {relatedPosts.length > 0 && (
              <section
                className="related-stories"
                aria-labelledby="related-stories-heading"
              >
                <div className="page-container page-container--prose">
                  <div className="home-section__header">
                    <div className="editorial-section-heading">
                      <p className="editorial-section-kicker">
                        Continue Reading
                      </p>
                      <h2
                        className="home-section__title"
                        id="related-stories-heading"
                      >
                        More in {post.topic || "Everyday Philosophy"}
                      </h2>
                    </div>
                    <Link
                      className="read-more-link"
                      to={
                        post.topicSlug
                          ? `/explore?topic=${encodeURIComponent(post.topicSlug)}`
                          : "/explore"
                      }
                    >
                      {post.topic
                        ? `Explore ${post.topic}`
                        : "Explore all writings"}
                      <span
                        className="read-more-link__arrow"
                        aria-hidden="true"
                      >
                        &rarr;
                      </span>
                    </Link>
                  </div>

                  <div className="ep-feed-list">
                    {relatedPosts.map((related) => (
                      <FeedEntryCard
                        key={related._id}
                        story={related}
                        showAuthor
                        excerptLimit={170}
                        onStoryUpdated={updateRelatedPost}
                      />
                    ))}
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </main>

      <ReportModal
        open={Boolean(reportTarget)}
        targetType={reportTarget?.targetType || "post"}
        targetId={reportTarget?.targetId || ""}
        targetLabel={reportTarget?.label}
        onClose={() => setReportTarget(null)}
      />
    </>
  );
}
