import { Link } from "react-router-dom";
import type { PostSummary } from "../types";
import {
  estimateReadingTime,
  formatShortDate,
  getMonogram,
  getStoryExcerpt,
  getTopicToneKey,
} from "../utils/editorial";
import { VoteAndBookmarkActions } from "./VoteAndBookmarkActions";

interface StoryCardProps {
  story: PostSummary;
  showAuthor?: boolean;
  variant?: "default" | "lead";
  onStoryUpdated?: (storyId: string, patch: Partial<PostSummary>) => void;
  onUnbookmarked?: (storyId: string) => void;
}

export function StoryCard({
  story,
  showAuthor = true,
  variant = "default",
  onStoryUpdated,
  onUnbookmarked,
}: StoryCardProps) {
  const isLeadCard = variant === "lead";
  const postDate = formatShortDate(story.createdAt);
  const postReadTime = estimateReadingTime(story.body);
  const postExcerpt = getStoryExcerpt(story, isLeadCard ? 175 : 132);
  const hasCover = Boolean(story.coverImageURL?.trim());
  const authorId = story.createdBy?._id ? String(story.createdBy._id) : null;
  const authorName = story.createdBy?.fullName || "Everyday Philosophy Writer";
  const authorAvatar =
    story.createdBy?.profileImageURL || "/images/default.png";
  const isEditorial = Boolean(
    story.isEditorial || story.createdBy?.isEditorialAccount
  );

  return (
    <article
      className={`article-card ${isLeadCard ? "article-card--lead" : ""}`}
      data-story-card={story._id}
    >
      <Link
        className="article-card__media-link"
        to={`/blog/${story._id}`}
        aria-label={`Read ${story.title}`}
      >
        <div
          className={`story-media-frame ${hasCover ? "" : "is-fallback"}`}
        >
          {hasCover && (
            <img
              className="story-media-frame__img"
              src={story.coverImageURL}
              alt={story.coverImageAlt || story.title}
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          )}
          <div className="story-media-frame__fallback" aria-hidden="true">
            <span className="story-media-frame__monogram">
              {getMonogram(story.title)}
            </span>
            <span className="story-media-frame__caption">
              Everyday Philosophy
            </span>
          </div>
        </div>
      </Link>

      <div className="article-card__body">
        {(story.topic || postDate || postReadTime) && (
          <div className="story-meta">
            {story.topic && story.topicSlug && (
              <>
                <Link
                  className="story-topic-link"
                  data-topic-tone={getTopicToneKey(story.topicSlug)}
                  to={`/explore?topic=${encodeURIComponent(story.topicSlug)}`}
                >
                  {story.topic}
                </Link>
                {(postDate || postReadTime) && (
                  <span className="story-meta__sep" aria-hidden="true">
                    &middot;
                  </span>
                )}
              </>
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

        <h3 className="article-card__title">
          <Link to={`/blog/${story._id}`}>{story.title}</Link>
        </h3>

        {postExcerpt && <p className="article-card__excerpt">{postExcerpt}</p>}

        <div className="article-card__footer">
          {showAuthor ? (
            <div className="author-byline">
              <img
                className="author-byline__avatar"
                src={authorAvatar}
                alt={authorName}
                width={28}
                height={28}
                referrerPolicy="no-referrer"
              />
              {authorId ? (
                <Link
                  className="author-byline__name author-byline__link"
                  to={`/user/profile/${authorId}`}
                >
                  {authorName}
                </Link>
              ) : (
                <span className="author-byline__name">{authorName}</span>
              )}
              {isEditorial && (
                <>
                  <span className="story-meta__sep" aria-hidden="true">
                    &middot;
                  </span>
                  <span className="editorial-attribution">Editorial</span>
                </>
              )}
            </div>
          ) : (
            <Link className="read-more-link" to={`/blog/${story._id}`}>
              Read
              <span className="read-more-link__arrow" aria-hidden="true">
                &rarr;
              </span>
            </Link>
          )}

          <VoteAndBookmarkActions
            story={story}
            variant="card"
            onStoryUpdated={(patch) => onStoryUpdated?.(story._id, patch)}
            onUnbookmarked={onUnbookmarked}
          />
        </div>
      </div>
    </article>
  );
}
