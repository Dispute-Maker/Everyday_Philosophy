import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Flag, MessageSquareReply, Trash2 } from "lucide-react";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { CommentItem } from "../types";
import { formatLongDate } from "../utils/editorial";

interface CommentThreadProps {
  postId: string;
  comments: CommentItem[];
  totalCount: number;
  onRefreshComments: () => Promise<void>;
  onReportComment: (comment: CommentItem) => void;
}

export function CommentThread({
  postId,
  comments,
  totalCount,
  onRefreshComments,
  onReportComment,
}: CommentThreadProps) {
  const { user } = useAuth();
  const [newComment, setNewComment] = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeReplyTo, setActiveReplyTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [postingReply, setPostingReply] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleTopLevelSubmit(e: FormEvent) {
    e.preventDefault();
    const content = newComment.trim();
    if (!content || posting) return;

    setPosting(true);
    setError(null);
    try {
      await api.postComment(postId, content, null);
      setNewComment("");
      await onRefreshComments();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to post comment right now."
      );
    } finally {
      setPosting(false);
    }
  }

  async function handleReplySubmit(e: FormEvent, parentId: string) {
    e.preventDefault();
    const content = replyText.trim();
    if (!content || postingReply) return;

    setPostingReply(true);
    setReplyError(null);
    try {
      await api.postComment(postId, content, parentId);
      setReplyText("");
      setActiveReplyTo(null);
      await onRefreshComments();
    } catch (err) {
      setReplyError(
        err instanceof ApiError
          ? err.message
          : "Unable to post reply right now."
      );
    } finally {
      setPostingReply(false);
    }
  }

  async function handleDelete(commentId: string) {
    if (deletingId) return;
    setDeletingId(commentId);
    try {
      await api.deleteComment(commentId);
      await onRefreshComments();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to remove comment right now."
      );
    } finally {
      setDeletingId(null);
    }
  }

  function canDelete(comment: CommentItem) {
    if (!user) return false;
    if (user.role === "ADMIN") return true;
    return Boolean(
      comment.createdBy?._id &&
        String(comment.createdBy._id) === String(user._id)
    );
  }

  return (
    <section
      className="comments-section"
      id="comments"
      aria-labelledby="comments-heading"
    >
      <div className="page-container page-container--prose">
        <div className="comments-section__header">
          <h2 className="comments-section__title" id="comments-heading">
            Comments
          </h2>
          <p className="comments-section__count">
            {totalCount} {totalCount === 1 ? "response" : "responses"}
          </p>
        </div>

        {error && (
          <div
            className="editorial-alert editorial-alert--danger"
            role="alert"
            style={{ marginBottom: "1rem" }}
          >
            {error}
          </div>
        )}

        {user ? (
          <form className="comment-composer" onSubmit={handleTopLevelSubmit}>
            <label htmlFor="comment-content" className="editorial-label">
              Add a comment
            </label>
            <textarea
              id="comment-content"
              name="content"
              className="editorial-textarea comment-composer__textarea"
              rows={4}
              maxLength={2000}
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              placeholder="Share your thoughts on this writing..."
              required
            />
            <div className="comment-composer__footer">
              <p className="comment-composer__as">
                Commenting as <strong>{user.fullName}</strong>
              </p>
              <button
                type="submit"
                className="btn-editorial btn-editorial-primary"
                disabled={posting || !newComment.trim()}
              >
                {posting ? "Posting…" : "Post Comment"}
              </button>
            </div>
          </form>
        ) : (
          <div className="comment-auth-prompt">
            <p className="comment-auth-prompt__text">
              Create an account or sign in to leave a comment, reply, vote, or
              save writings.
            </p>
            <div className="comment-auth-prompt__actions">
              <Link
                className="btn-editorial btn-editorial-primary btn-editorial-sm"
                to={`/user/signup?next=${encodeURIComponent(`/blog/${postId}`)}`}
              >
                Create Account
              </Link>
              <Link
                className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                to={`/user/signin?next=${encodeURIComponent(`/blog/${postId}`)}`}
              >
                Sign in
              </Link>
            </div>
          </div>
        )}

        {comments.length > 0 ? (
          <div className="comments-list">
            {comments.map((comment) => {
              const commenterName =
                comment.createdBy?.fullName || "Everyday Philosophy Reader";
              const commenterAvatar =
                comment.createdBy?.profileImageURL || "/images/default.png";
              const commenterId = comment.createdBy?._id;
              const commentDate = formatLongDate(comment.createdAt);
              const replies = Array.isArray(comment.replies)
                ? comment.replies
                : [];
              const isReplyingHere = activeReplyTo === comment._id;

              return (
                <article className="comment-item" key={comment._id}>
                  <header className="comment-item__header">
                    <img
                      className="comment-item__avatar"
                      src={commenterAvatar}
                      alt={commenterName}
                      width={36}
                      height={36}
                      referrerPolicy="no-referrer"
                    />
                    <div className="comment-item__meta">
                      {commenterId ? (
                        <Link
                          className="comment-item__author author-byline__link"
                          to={`/user/profile/${commenterId}`}
                        >
                          {commenterName}
                        </Link>
                      ) : (
                        <span className="comment-item__author">
                          {commenterName}
                        </span>
                      )}
                      {commentDate && (
                        <time
                          className="comment-item__date"
                          dateTime={new Date(comment.createdAt).toISOString()}
                        >
                          {commentDate}
                        </time>
                      )}
                    </div>
                  </header>

                  <p className="comment-item__body">{comment.content}</p>

                  <div className="ep-comment-footer">
                    {user && (
                      <button
                        type="button"
                        className="ep-comment-action"
                        onClick={() => {
                          setReplyError(null);
                          setReplyText("");
                          setActiveReplyTo(isReplyingHere ? null : comment._id);
                        }}
                      >
                        <MessageSquareReply size={14} />
                        <span>{isReplyingHere ? "Cancel reply" : "Reply"}</span>
                      </button>
                    )}

                    {canDelete(comment) && (
                      <button
                        type="button"
                        className="ep-comment-action ep-comment-action--danger"
                        disabled={deletingId === comment._id}
                        onClick={() => handleDelete(comment._id)}
                      >
                        <Trash2 size={14} />
                        <span>
                          {deletingId === comment._id ? "Removing…" : "Delete"}
                        </span>
                      </button>
                    )}

                    {user && !canDelete(comment) && (
                      <button
                        type="button"
                        className="ep-comment-action"
                        onClick={() => onReportComment(comment)}
                      >
                        <Flag size={13} />
                        <span>Report</span>
                      </button>
                    )}
                  </div>

                  {isReplyingHere && (
                    <form
                      className="ep-reply-composer"
                      onSubmit={(e) => handleReplySubmit(e, comment._id)}
                    >
                      <label
                        htmlFor={`reply-${comment._id}`}
                        className="editorial-label"
                      >
                        Reply to {commenterName}
                      </label>
                      {replyError && (
                        <p
                          className="studio-field__error"
                          role="alert"
                          style={{ marginBottom: "0.5rem" }}
                        >
                          {replyError}
                        </p>
                      )}
                      <textarea
                        id={`reply-${comment._id}`}
                        className="editorial-textarea"
                        rows={3}
                        maxLength={2000}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder={`Write a thoughtful reply to ${commenterName}...`}
                        required
                      />
                      <div className="ep-reply-composer__actions">
                        <button
                          type="button"
                          className="btn-editorial btn-editorial-ghost btn-editorial-sm"
                          onClick={() => setActiveReplyTo(null)}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="btn-editorial btn-editorial-primary btn-editorial-sm"
                          disabled={postingReply || !replyText.trim()}
                        >
                          {postingReply ? "Replying…" : "Post Reply"}
                        </button>
                      </div>
                    </form>
                  )}

                  {replies.length > 0 && (
                    <div
                      className="ep-comment-replies"
                      aria-label={`Replies to ${commenterName}`}
                    >
                      {replies.map((reply) => {
                        const rName =
                          reply.createdBy?.fullName ||
                          "Everyday Philosophy Reader";
                        const rAvatar =
                          reply.createdBy?.profileImageURL ||
                          "/images/default.png";
                        const rId = reply.createdBy?._id;
                        const rDate = formatLongDate(reply.createdAt);

                        return (
                          <div className="ep-comment-reply-item" key={reply._id}>
                            <header className="comment-item__header">
                              <img
                                className="comment-item__avatar"
                                src={rAvatar}
                                alt={rName}
                                width={30}
                                height={30}
                                referrerPolicy="no-referrer"
                              />
                              <div className="comment-item__meta">
                                {rId ? (
                                  <Link
                                    className="comment-item__author author-byline__link"
                                    to={`/user/profile/${rId}`}
                                  >
                                    {rName}
                                  </Link>
                                ) : (
                                  <span className="comment-item__author">
                                    {rName}
                                  </span>
                                )}
                                {rDate && (
                                  <time
                                    className="comment-item__date"
                                    dateTime={new Date(
                                      reply.createdAt
                                    ).toISOString()}
                                  >
                                    {rDate}
                                  </time>
                                )}
                              </div>
                            </header>

                            <p className="comment-item__body">{reply.content}</p>

                            <div className="ep-comment-footer">
                              {canDelete(reply) && (
                                <button
                                  type="button"
                                  className="ep-comment-action ep-comment-action--danger"
                                  disabled={deletingId === reply._id}
                                  onClick={() => handleDelete(reply._id)}
                                >
                                  <Trash2 size={13} />
                                  <span>
                                    {deletingId === reply._id
                                      ? "Removing…"
                                      : "Delete"}
                                  </span>
                                </button>
                              )}

                              {user && !canDelete(reply) && (
                                <button
                                  type="button"
                                  className="ep-comment-action"
                                  onClick={() => onReportComment(reply)}
                                >
                                  <Flag size={13} />
                                  <span>Report</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="comments-empty">
            <p className="comments-empty__text">
              No comments yet. Be the first to share a perspective.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
