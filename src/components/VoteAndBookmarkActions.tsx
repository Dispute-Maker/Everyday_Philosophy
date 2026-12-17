import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  SmoothBookmarkIcon,
  SmoothDownvoteIcon,
  SmoothUpvoteIcon,
} from "./SmoothIcons";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { PostSummary } from "../types";

interface VoteAndBookmarkActionsProps {
  story: PostSummary;
  variant?: "card" | "article";
  onStoryUpdated?: (patch: Partial<PostSummary>) => void;
  onUnbookmarked?: (storyId: string) => void;
}

export function VoteAndBookmarkActions({
  story,
  variant = "card",
  onStoryUpdated,
  onUnbookmarked,
}: VoteAndBookmarkActionsProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isOwnPost = Boolean(
    user &&
      story.createdBy &&
      story.createdBy._id &&
      String(user._id) === String(story.createdBy._id)
  );

  async function handleVote(targetDirection: "up" | "down") {
    if (!user) {
      navigate(
        `/user/signin?next=${encodeURIComponent(`/blog/${story._id}`)}&reason=auth`
      );
      return;
    }
    if (isOwnPost || busy) return;

    const nextDirection =
      (targetDirection === "up" && story.userVote === 1) ||
      (targetDirection === "down" && story.userVote === -1)
        ? "none"
        : targetDirection;

    setBusy(true);
    setError(null);
    try {
      const summary = await api.votePost(story._id, nextDirection);
      onStoryUpdated?.({
        upvotes: summary.upvotes,
        downvotes: summary.downvotes,
        score: summary.score,
        userVote: summary.userVote,
        likeCount: summary.upvotes,
        isLiked: summary.userVote === 1,
      });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Unable to update vote."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleBookmark() {
    if (!user) {
      navigate(
        `/user/signin?next=${encodeURIComponent(`/blog/${story._id}`)}&reason=auth`
      );
      return;
    }
    if (busy) return;

    setBusy(true);
    setError(null);
    try {
      const res = story.isBookmarked
        ? await api.removeBookmark(story._id)
        : await api.addBookmark(story._id);
      onStoryUpdated?.({ isBookmarked: res.bookmarked });
      if (!res.bookmarked) {
        onUnbookmarked?.(story._id);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Unable to update bookmark."
      );
    } finally {
      setBusy(false);
    }
  }

  const signinHref = `/user/signin?next=${encodeURIComponent(
    `/blog/${story._id}`
  )}&reason=auth`;

  return (
    <div>
      <div
        className={`story-actions ${
          variant === "article"
            ? "story-actions--article"
            : "story-actions--card"
        }`}
      >
        <div
          className={`ep-vote-group ${
            variant === "article" ? "ep-vote-group--article" : ""
          }`}
          role="group"
          aria-label={`Voting for ${story.title}`}
        >
          <button
            type="button"
            className={`ep-vote-btn ${story.userVote === 1 ? "is-upvoted" : ""}`}
            aria-pressed={story.userVote === 1}
            aria-label={
              isOwnPost
                ? "Authors cannot vote on their own writing"
                : story.userVote === 1
                  ? "Remove upvote"
                  : "Upvote writing"
            }
            title={
              isOwnPost
                ? "You cannot vote on your own writing"
                : user
                  ? "Upvote"
                  : "Sign in to upvote"
            }
            disabled={busy || isOwnPost}
            onClick={() => handleVote("up")}
          >
            <SmoothUpvoteIcon
              size={variant === "article" ? 18 : 16}
              filled={story.userVote === 1}
            />
          </button>

          <span
            className="ep-vote-score"
            title={`${story.upvotes} up · ${story.downvotes} down`}
            aria-label={`Net score ${story.score}`}
          >
            {story.score}
          </span>

          <button
            type="button"
            className={`ep-vote-btn ${story.userVote === -1 ? "is-downvoted" : ""}`}
            aria-pressed={story.userVote === -1}
            aria-label={
              isOwnPost
                ? "Authors cannot vote on their own writing"
                : story.userVote === -1
                  ? "Remove downvote"
                  : "Downvote writing"
            }
            title={
              isOwnPost
                ? "You cannot vote on your own writing"
                : user
                  ? "Downvote"
                  : "Sign in to downvote"
            }
            disabled={busy || isOwnPost}
            onClick={() => handleVote("down")}
          >
            <SmoothDownvoteIcon
              size={variant === "article" ? 18 : 16}
              filled={story.userVote === -1}
            />
          </button>
        </div>

        {user ? (
          <button
            type="button"
            className={`story-action-btn story-action-btn--bookmark ${
              story.isBookmarked ? "is-active" : ""
            }`}
            aria-pressed={story.isBookmarked}
            aria-label={
              story.isBookmarked ? "Remove bookmark" : "Bookmark writing"
            }
            disabled={busy}
            onClick={handleBookmark}
          >
            <SmoothBookmarkIcon
              className="story-action-btn__icon"
              size={16}
              filled={Boolean(story.isBookmarked)}
            />
            {variant === "article" && (
              <span className="story-action-btn__label">
                {story.isBookmarked ? "Saved" : "Save"}
              </span>
            )}
          </button>
        ) : (
          <Link
            className="story-action-btn story-action-btn--bookmark"
            to={signinHref}
            aria-label="Sign in to save writing"
            title="Sign in to save"
          >
            <SmoothBookmarkIcon className="story-action-btn__icon" size={16} />
            {variant === "article" && (
              <span className="story-action-btn__label">Save</span>
            )}
          </Link>
        )}
      </div>

      {error && (
        <p className="ep-vote-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
