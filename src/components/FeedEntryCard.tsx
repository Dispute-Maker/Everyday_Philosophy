import { useState } from "react";
import { Link } from "react-router-dom";
import type { PostSummary } from "../types";
import {
  copyOrSharePost,
  estimateReadingTime,
  formatShortDate,
  getPostAuthorDisplayName,
  getStoryExcerpt,
  getTopicToneKey,
} from "../utils/editorial";
import { SmoothCommentIcon, SmoothShareIcon } from "./SmoothIcons";
import { VoteAndBookmarkActions } from "./VoteAndBookmarkActions";

interface FeedEntryCardProps {
  story: PostSummary;
  showAuthor?: boolean;
  excerptLimit?: number;
  headingLevel?: "h2" | "h3";
  onStoryUpdated?: (storyId: string, patch: Partial<PostSummary>) => void;
  onUnbookmarked?: (storyId: string) => void;
}

export function FeedEntryCard({
  story,
  showAuthor = true,
  excerptLimit = 220,
  headingLevel = "h3",
  onStoryUpdated,
  onUnbookmarked,
}: FeedEntryCardProps) {
  const [shareNote, setShareNote] = useState<string | null>(null);

  const postDate = formatShortDate(story.createdAt);
  const postReadTime = story.readTime || estimateReadingTime(story.body);
  const postExcerpt = getStoryExcerpt(story, excerptLimit);
  const hasCover = Boolean(story.coverImageURL?.trim());
  const authorId = story.createdBy?._id ? String(story.createdBy._id) : null;
  const authorName = getPostAuthorDisplayName(story);
  const authorAvatar =
    story.createdBy?.profileImageURL || "/images/default.png";
  const isEditorial = Boolean(
    story.isEditorial || story.createdBy?.isEditorialAccount
  );
  const commentCount =
    typeof story.commentCount === "number" ? story.commentCount : 0;

  async function handleShare() {
    const outcome = await copyOrSharePost(`/blog/${story._id}`, story.title);
    if (outcome === "copied") {
      setShareNote("Link copied");
      window.setTimeout(() => setShareNote(null), 2200);
    } else if (outcome === "shared") {
      setShareNote("Shared");
      window.setTimeout(() => setShareNote(null), 2200);
    }
  }

  const TitleTag = headingLevel;

  return (
    <article className="ep-feed-entry" data-story-card={story._id}>
      <header className="ep-feed-entry__header">
        {showAuthor ? (
          <div className="ep-feed-entry__author">
            <img
              className="ep-feed-entry__avatar"
              src={authorAvatar}
              alt={authorName}
              width={32}
              height={32}
              referrerPolicy="no-referrer"
              onError={(e) => {
                if (!e.currentTarget.src.endsWith("/images/default.png")) {
                  e.currentTarget.src = "/images/default.png";
                }
              }}
            />
            <div className="ep-feed-entry__author-info">
              <div className="ep-feed-entry__author-row">
                {authorId ? (
                  <Link
                    className="ep-feed-entry__author-name"
                    to={`/user/profile/${authorId}`}
                  >
                    {authorName}
                  </Link>
                ) : (
                  <span className="ep-feed-entry__author-name">
                    {authorName}
                  </span>
                )}
                {isEditorial && (
                  <span className="ep-feed-entry__badge">Editorial Desk</span>
                )}
              </div>
              {(postDate || postReadTime) && (
                <div className="ep-feed-entry__byline-meta">
                  {postDate && (
                    <time dateTime={new Date(story.createdAt).toISOString()}>
                      {postDate}
                    </time>
                  )}
                  {postDate && postReadTime && (
                    <span className="story-meta__sep" aria-hidden="true">
                      &middot;
                    </span>
                  )}
                  {postReadTime && <span>{postReadTime}</span>}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="ep-feed-entry__meta">
            {isEditorial && (
              <span className="ep-feed-entry__badge">Editorial Desk</span>
            )}
            {postDate && (
              <time dateTime={new Date(story.createdAt).toISOString()}>
                {postDate}
              </time>
            )}
            {postDate && postReadTime && (
              <span className="story-meta__sep" aria-hidden="true">
                &middot;
              </span>
            )}
            {postReadTime && <span>{postReadTime}</span>}
          </div>
        )}

        {story.topic && story.topicSlug && (
          <Link
            className="story-topic-link ep-feed-entry__topic"
            data-topic-tone={getTopicToneKey(story.topicSlug)}
            to={`/explore?topic=${encodeURIComponent(story.topicSlug)}`}
          >
            {story.topic}
          </Link>
        )}
      </header>

      <div
        className={`ep-feed-entry__body${
          hasCover ? " ep-feed-entry__body--with-media" : ""
        }`}
      >
        <TitleTag className="ep-feed-entry__title">
          <Link to={`/blog/${story._id}`}>{story.title}</Link>
        </TitleTag>

        {postExcerpt && (
          <p className="ep-feed-entry__excerpt">{postExcerpt}</p>
        )}

        {hasCover && (
          <Link
            className="ep-feed-entry__media"
            to={`/blog/${story._id}`}
            aria-label={`Read ${story.title}`}
          >
            <img
              className="ep-feed-entry__img"
              src={story.coverImageURL}
              alt={story.coverImageAlt || story.title}
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          </Link>
        )}
      </div>

      <footer className="ep-feed-entry__footer">
        <div className="ep-feed-entry__actions">
          <VoteAndBookmarkActions
            story={story}
            variant="card"
            onStoryUpdated={(patch) => onStoryUpdated?.(story._id, patch)}
            onUnbookmarked={onUnbookmarked}
          />

          <Link
            className="ep-feed-action-link"
            to={`/blog/${story._id}#comments`}
            aria-label={`${commentCount} ${commentCount === 1 ? "comment" : "comments"}`}
          >
            <SmoothCommentIcon size={16} />
            <span>{commentCount}</span>
          </Link>

          <button
            type="button"
            className="ep-feed-action-link"
            onClick={() => void handleShare()}
            aria-label={`Share link to ${story.title}`}
          >
            <SmoothShareIcon size={16} />
            <span>Share</span>
          </button>

          {shareNote && (
            <span className="ep-share-feedback" role="status">
              {shareNote}
            </span>
          )}
        </div>

        <Link className="read-more-link" to={`/blog/${story._id}`}>
          Read
          <span className="read-more-link__arrow" aria-hidden="true">
            &rarr;
          </span>
        </Link>
      </footer>
    </article>
  );
}
