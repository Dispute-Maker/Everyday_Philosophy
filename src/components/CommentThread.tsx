import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Flag, MessageSquareReply, Pencil, Trash2 } from "lucide-react";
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

function isCommentEdited(comment: CommentItem): boolean {
  if (!comment.createdAt || !comment.updatedAt) return false;
  const createdMs = new Date(comment.createdAt).getTime();
  const updatedMs = new Date(comment.updatedAt).getTime();
  return (
    Number.isFinite(createdMs) &&
    Number.isFinite(updatedMs) &&
    updatedMs - createdMs > 15000
  );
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

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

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

  async function handleEditSubmit(e: FormEvent, commentId: string) {
    e.preventDefault();
    const content = editText.trim();
    if (!content || savingEdit) return;

    setSavingEdit(true);
    setEditError(null);
    try {
      await api.editComment(commentId, content);
      setEditingId(null);
      setEditText("");
      await onRefreshComments();
    } catch (err) {
      setEditError(
        err instanceof ApiError
          ? err.message
          : "Unable to update comment right now."
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(commentId: string) {
    if (deletingId) return;
    setDeletingId(commentId);
    try {
      await api.deleteComment(commentId);
      if (editingId === commentId) {
        setEditingId(null);
        setEditText("");
      }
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

  function isCommentOwner(comment: CommentItem) {
    if (!user) return false;
    return Boolean(
      comment.createdBy?._id &&
        String(comment.createdBy._id) === String(user._id)
    );
  }

  function canDelete(comment: CommentItem) {
    if (!user) return false;
    if (user.role === "ADMIN") return true;
    return isCommentOwner(comment);
  }

  function startEditing(comment: CommentItem) {
    setEditError(null);
    setActiveReplyTo(null);
    setEditingId(comment._id);
    setEditText(comment.content);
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
              const isEditingHere = editingId === comment._id;
              const owner = isCommentOwner(comment);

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
                      {comment.createdBy?.isEditorialAccount && (
                        <span className="ep-feed-entry__badge">
                          Editorial Desk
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
                      {isCommentEdited(comment) && (
                        <span className="ep-comment-edited">(Edited)</span>
                      )}
                    </div>
                  </header>

                  {isEditingHere ? (
                    <form
                      className="ep-comment-edit-form"
                      onSubmit={(e) => handleEditSubmit(e, comment._id)}
                    >
                      {editError && (
                        <p className="studio-field__error" role="alert">
                          {editError}
                        </p>
                      )}
                      <label htmlFor={`edit-${comment._id}`} className="sr-only">
                        Edit your comment
                      </label>
                      <textarea
                        id={`edit-${comment._id}`}
                        className="editorial-textarea"
                        rows={3}
                        maxLength={2000}
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        required
                      />
                      <div className="ep-comment-edit-form__actions">
                        <button
                          type="button"
                          className="btn-editorial btn-editorial-ghost btn-editorial-sm"
                          onClick={() => {
                            setEditingId(null);
                            setEditError(null);
                          }}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="btn-editorial btn-editorial-primary btn-editorial-sm"
                          disabled={savingEdit || !editText.trim()}
                        >
                          {savingEdit ? "Saving…" : "Save"}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <p className="comment-item__body">{comment.content}</p>
                  )}

                  <div className="ep-comment-footer">
                    {user && (
                      <button
                        type="button"
                        className="ep-comment-action"
                        onClick={() => {
                          setReplyError(null);
                          setReplyText("");
                          setEditingId(null);
                          setActiveReplyTo(isReplyingHere ? null : comment._id);
                        }}
                      >
                        <MessageSquareReply size={14} />
                        <span>{isReplyingHere ? "Cancel reply" : "Reply"}</span>
                      </button>
                    )}

                    {owner && !isEditingHere && (
                      <button
                        type="button"
                        className="ep-comment-action"
                        onClick={() => startEditing(comment)}
                      >
                        <Pencil size={13} />
                        <span>Edit</span>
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
                        const rOwner = isCommentOwner(reply);
                        const isEditingReply = editingId === reply._id;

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
                                {reply.createdBy?.isEditorialAccount && (
                                  <span className="ep-feed-entry__badge">
                                    Editorial Desk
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
                                {isCommentEdited(reply) && (
                                  <span className="ep-comment-edited">
                                    (Edited)
                                  </span>
                                )}
                              </div>
                            </header>

                            {isEditingReply ? (
                              <form
                                className="ep-comment-edit-form"
                                onSubmit={(e) => handleEditSubmit(e, reply._id)}
                              >
                                {editError && (
                                  <p className="studio-field__error" role="alert">
                                    {editError}
                                  </p>
                                )}
                                <label
                                  htmlFor={`edit-${reply._id}`}
                                  className="sr-only"
                                >
                                  Edit your reply
                                </label>
                                <textarea
                                  id={`edit-${reply._id}`}
                                  className="editorial-textarea"
                                  rows={3}
                                  maxLength={2000}
                                  value={editText}
                                  onChange={(e) => setEditText(e.target.value)}
                                  required
                                />
                                <div className="ep-comment-edit-form__actions">
                                  <button
                                    type="button"
                                    className="btn-editorial btn-editorial-ghost btn-editorial-sm"
                                    onClick={() => {
                                      setEditingId(null);
                                      setEditError(null);
                                    }}
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="submit"
                                    className="btn-editorial btn-editorial-primary btn-editorial-sm"
                                    disabled={savingEdit || !editText.trim()}
                                  >
                                    {savingEdit ? "Saving…" : "Save"}
                                  </button>
                                </div>
                              </form>
                            ) : (
                              <p className="comment-item__body">
                                {reply.content}
                              </p>
                            )}

                            <div className="ep-comment-footer">
                              {rOwner && !isEditingReply && (
                                <button
                                  type="button"
                                  className="ep-comment-action"
                                  onClick={() => startEditing(reply)}
                                >
                                  <Pencil size={13} />
                                  <span>Edit</span>
                                </button>
                              )}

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
