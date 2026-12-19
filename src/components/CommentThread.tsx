import { useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  Flag,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { CommentItem } from "../types";
import {
  copyOrSharePost,
  formatLongDate,
  formatShortDate,
} from "../utils/editorial";
import { EditorialSelect } from "./EditorialSelect";
import { SmoothCommentIcon, SmoothShareIcon } from "./SmoothIcons";

interface CommentThreadProps {
  postId: string;
  comments: CommentItem[];
  totalCount: number;
  onRefreshComments: () => Promise<void>;
  onReportComment: (comment: CommentItem) => void;
}

type CommentSortOption = "newest" | "oldest" | "discussed";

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

function formatCommentTimestamp(dateValue?: string | null): string | null {
  if (!dateValue) return null;
  const parsed = new Date(dateValue);
  const timeMs = parsed.getTime();
  if (Number.isNaN(timeMs)) return null;

  const diffSeconds = Math.max(0, Math.floor((Date.now() - timeMs) / 1000));
  if (diffSeconds < 60) return "Just now";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays <= 14) return `${diffDays}d ago`;
  return formatShortDate(dateValue);
}

export function CommentThread({
  postId,
  comments,
  totalCount,
  onRefreshComments,
  onReportComment,
}: CommentThreadProps) {
  const { user, loading: authLoading } = useAuth();
  const composerTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [composerOpen, setComposerOpen] = useState(false);
  const [newComment, setNewComment] = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [sortBy, setSortBy] = useState<CommentSortOption>("newest");
  const [searchQuery, setSearchQuery] = useState("");

  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const [expandedRepliesIds, setExpandedRepliesIds] = useState<
    Record<string, boolean>
  >({});

  const [activeReplyTo, setActiveReplyTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [postingReply, setPostingReply] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedCommentId, setCopiedCommentId] = useState<string | null>(null);

  function openComposer() {
    setComposerOpen(true);
    window.requestAnimationFrame(() => {
      composerTextareaRef.current?.focus();
    });
  }

  async function handleTopLevelSubmit(e: FormEvent) {
    e.preventDefault();
    const content = newComment.trim();
    if (!content || posting) return;

    setPosting(true);
    setError(null);
    try {
      await api.postComment(postId, content, null);
      setNewComment("");
      setComposerOpen(false);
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
      setCollapsedIds((prev) => ({ ...prev, [parentId]: false }));
      setExpandedRepliesIds((prev) => ({ ...prev, [parentId]: true }));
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

  async function handleShareComment(comment: CommentItem) {
    const commenterName =
      comment.createdBy?.displayAuthorName ||
      comment.createdBy?.fullName ||
      "Former Writer";
    const outcome = await copyOrSharePost(
      `/blog/${postId}#comment-${comment._id}`,
      `Comment by ${commenterName}`
    );
    if (outcome === "copied" || outcome === "shared") {
      setCopiedCommentId(comment._id);
      window.setTimeout(() => {
        setCopiedCommentId((curr) => (curr === comment._id ? null : curr));
      }, 1800);
    }
  }

  function toggleCollapse(commentId: string) {
    setCollapsedIds((prev) => ({
      ...prev,
      [commentId]: !prev[commentId],
    }));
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

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visibleComments = useMemo(() => {
    const filtered = normalizedQuery
      ? comments.filter((comment) => {
          const cAuthor = (
            comment.createdBy?.displayAuthorName ||
            comment.createdBy?.fullName ||
            ""
          ).toLowerCase();
          const authorMatch =
            cAuthor.includes(normalizedQuery) ||
            (comment.createdBy?.fullName || "")
              .toLowerCase()
              .includes(normalizedQuery);
          const bodyMatch = comment.content
            .toLowerCase()
            .includes(normalizedQuery);
          const replyMatch = (comment.replies || []).some((reply) => {
            const rDisplay = (
              reply.createdBy?.displayAuthorName ||
              reply.createdBy?.fullName ||
              ""
            ).toLowerCase();
            const rFull = (reply.createdBy?.fullName || "").toLowerCase();
            return (
              rDisplay.includes(normalizedQuery) ||
              rFull.includes(normalizedQuery) ||
              reply.content.toLowerCase().includes(normalizedQuery)
            );
          });
          return authorMatch || bodyMatch || replyMatch;
        })
      : comments;

    return [...filtered].sort((a, b) => {
      const aTime = new Date(a.createdAt).getTime();
      const bTime = new Date(b.createdAt).getTime();
      if (sortBy === "oldest") {
        return aTime - bTime;
      }
      if (sortBy === "discussed") {
        const replyDiff =
          (b.replies?.length || 0) - (a.replies?.length || 0);
        if (replyDiff !== 0) return replyDiff;
      }
      return bTime - aTime;
    });
  }, [comments, normalizedQuery, sortBy]);

  return (
    <section
      className="comments-section"
      id="comments"
      aria-labelledby="comments-heading"
    >
      <div className="page-container page-container--prose">
        <div className="comments-section__header">
          <h2 className="comments-section__title" id="comments-heading">
            Conversation
          </h2>
          <p className="comments-section__count">
            {totalCount} {totalCount === 1 ? "comment" : "comments"}
          </p>
        </div>

        {error && (
          <div
            className="editorial-alert editorial-alert--danger ep-alert-mb"
            role="alert"
          >
            {error}
          </div>
        )}

        {authLoading ? (
          <div className="ep-loading-state">Checking your session…</div>
        ) : user ? (
          composerOpen ? (
            <form
              className="comment-composer comment-composer--expanded"
              onSubmit={handleTopLevelSubmit}
            >
              <label htmlFor="comment-content" className="sr-only">
                Join the conversation
              </label>
              <textarea
                ref={composerTextareaRef}
                id="comment-content"
                name="content"
                className="comment-composer__textarea"
                rows={3}
                maxLength={2000}
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Join the conversation…"
                required
              />
              <div className="comment-composer__footer">
                <p className="comment-composer__as">
                  Commenting as <strong>{user.fullName}</strong>
                </p>
                <div className="comment-composer__actions">
                  <button
                    type="button"
                    className="ep-pill-btn ep-pill-btn--ghost"
                    onClick={() => {
                      setComposerOpen(false);
                      setError(null);
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="ep-pill-btn ep-pill-btn--primary"
                    disabled={posting || !newComment.trim()}
                  >
                    {posting ? "Posting…" : "Comment"}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="comment-composer-trigger"
              onClick={openComposer}
            >
              <span>Join the conversation</span>
            </button>
          )
        ) : (
          <div className="comment-auth-prompt">
            <p className="comment-auth-prompt__text">
              Join the conversation — sign in or create an account to reply.
            </p>
            <div className="comment-auth-prompt__actions">
              <Link
                className="ep-pill-btn ep-pill-btn--ghost"
                to={`/user/signin?next=${encodeURIComponent(`/blog/${postId}`)}`}
              >
                Sign in
              </Link>
              <Link
                className="ep-pill-btn ep-pill-btn--primary"
                to={`/user/signup?next=${encodeURIComponent(`/blog/${postId}`)}`}
              >
                Create Account
              </Link>
            </div>
          </div>
        )}

        {comments.length > 0 && (
          <div className="ep-comments-toolbar">
            <div className="ep-comments-sort">
              <span className="ep-comments-sort__label">Sort by:</span>
              <EditorialSelect<CommentSortOption>
                ariaLabel="Sort comments"
                value={sortBy}
                onChange={setSortBy}
                variant="pill"
                options={[
                  { value: "newest", label: "Newest" },
                  { value: "discussed", label: "Most replies" },
                  { value: "oldest", label: "Oldest" },
                ]}
              />
            </div>

            <div className="ep-comments-search">
              <Search
                size={15}
                className="ep-comments-search__icon"
                aria-hidden="true"
              />
              <input
                type="search"
                className="ep-comments-search__input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search comments"
                aria-label="Search comments"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="ep-comments-search__clear"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear comment search"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}

        {visibleComments.length > 0 ? (
          <div className="comments-list">
            {visibleComments.map((comment) => {
              const commenterName =
                comment.createdBy?.displayAuthorName ||
                comment.createdBy?.fullName ||
                "Former Writer";
              const commenterAvatar =
                comment.createdBy?.profileImageURL || "/images/default.png";
              const commenterId = comment.createdBy?._id;
              const relativeTime = formatCommentTimestamp(comment.createdAt);
              const fullTime = formatLongDate(comment.createdAt) || undefined;
              const replies = Array.isArray(comment.replies)
                ? comment.replies
                : [];
              const isCollapsed = Boolean(collapsedIds[comment._id]);
              const isReplyingHere = activeReplyTo === comment._id;
              const isEditingHere = editingId === comment._id;
              const owner = isCommentOwner(comment);

              const showAllReplies =
                Boolean(expandedRepliesIds[comment._id]) ||
                Boolean(normalizedQuery) ||
                replies.length <= 3;
              const displayedReplies = showAllReplies
                ? replies
                : replies.slice(0, 3);
              const hiddenReplyCount = Math.max(
                0,
                replies.length - displayedReplies.length
              );

              return (
                <article
                  className={`ep-thread-node ${isCollapsed ? "is-collapsed" : ""}`}
                  id={`comment-${comment._id}`}
                  key={comment._id}
                >
                  <div className="ep-thread-node__avatar-col">
                    {isCollapsed ? (
                      <button
                        type="button"
                        className="ep-thread-expand-pill"
                        onClick={() => toggleCollapse(comment._id)}
                        aria-label={`Expand comment by ${commenterName}`}
                      >
                        <Plus size={13} aria-hidden="true" />
                      </button>
                    ) : (
                      <img
                        className="comment-item__avatar"
                        src={commenterAvatar}
                        alt={commenterName}
                        width={32}
                        height={32}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          if (!e.currentTarget.src.endsWith("/images/default.png")) {
                            e.currentTarget.src = "/images/default.png";
                          }
                        }}
                      />
                    )}
                    {!isCollapsed && (
                      <button
                        type="button"
                        className="ep-thread-line-btn"
                        onClick={() => toggleCollapse(comment._id)}
                        aria-label={`Collapse thread by ${commenterName}`}
                        title="Collapse thread"
                      >
                        <span className="ep-thread-line" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  <div className="ep-thread-node__main">
                    <header className="comment-item__header">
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
                        {relativeTime && (
                          <>
                            <span
                              className="comment-item__dot"
                              aria-hidden="true"
                            >
                              &middot;
                            </span>
                            <time
                              className="comment-item__date"
                              dateTime={new Date(
                                comment.createdAt
                              ).toISOString()}
                              title={fullTime}
                            >
                              {relativeTime}
                            </time>
                          </>
                        )}
                        {isCommentEdited(comment) && (
                          <>
                            <span
                              className="comment-item__dot"
                              aria-hidden="true"
                            >
                              &middot;
                            </span>
                            <span className="ep-comment-edited">Edited</span>
                          </>
                        )}
                        {isCollapsed && (
                          <button
                            type="button"
                            className="ep-thread-collapsed-summary"
                            onClick={() => toggleCollapse(comment._id)}
                          >
                            {replies.length > 0
                              ? `${replies.length} ${replies.length === 1 ? "reply" : "replies"} folded`
                              : "Folded"}
                          </button>
                        )}
                      </div>
                    </header>

                    {!isCollapsed && (
                      <>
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
                            <label
                              htmlFor={`edit-${comment._id}`}
                              className="sr-only"
                            >
                              Edit your comment
                            </label>
                            <textarea
                              id={`edit-${comment._id}`}
                              className="comment-composer__textarea comment-composer__textarea--boxed"
                              rows={3}
                              maxLength={2000}
                              value={editText}
                              onChange={(e) => setEditText(e.target.value)}
                              required
                            />
                            <div className="ep-comment-edit-form__actions">
                              <button
                                type="button"
                                className="ep-pill-btn ep-pill-btn--ghost"
                                onClick={() => {
                                  setEditingId(null);
                                  setEditError(null);
                                }}
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                className="ep-pill-btn ep-pill-btn--primary"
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
                          {replies.length > 0 && (
                            <button
                              type="button"
                              className="ep-comment-action ep-comment-action--icon-only"
                              onClick={() => toggleCollapse(comment._id)}
                              title="Collapse replies"
                              aria-label="Collapse replies"
                            >
                              <Minus size={13} aria-hidden="true" />
                            </button>
                          )}

                          {user && (
                            <button
                              type="button"
                              className="ep-comment-action"
                              onClick={() => {
                                setReplyError(null);
                                setReplyText("");
                                setEditingId(null);
                                setActiveReplyTo(
                                  isReplyingHere ? null : comment._id
                                );
                              }}
                            >
                              <SmoothCommentIcon size={15} />
                              <span>
                                {isReplyingHere ? "Cancel" : "Reply"}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            className="ep-comment-action"
                            onClick={() => void handleShareComment(comment)}
                          >
                            <SmoothShareIcon size={15} />
                            <span>
                              {copiedCommentId === comment._id
                                ? "Copied"
                                : "Share"}
                            </span>
                          </button>

                          {owner && !isEditingHere && (
                            <button
                              type="button"
                              className="ep-comment-action"
                              onClick={() => startEditing(comment)}
                            >
                              <Pencil size={13} strokeWidth={1.8} />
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
                              <Trash2 size={13} strokeWidth={1.8} />
                              <span>
                                {deletingId === comment._id
                                  ? "Removing…"
                                  : "Delete"}
                              </span>
                            </button>
                          )}

                          {user && !canDelete(comment) && (
                            <button
                              type="button"
                              className="ep-comment-action"
                              onClick={() => onReportComment(comment)}
                            >
                              <Flag size={13} strokeWidth={1.8} />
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
                              className="sr-only"
                            >
                              Reply to {commenterName}
                            </label>
                            {replyError && (
                              <p
                                className="studio-field__error ep-alert-mb-sm"
                                role="alert"
                              >
                                {replyError}
                              </p>
                            )}
                            <textarea
                              id={`reply-${comment._id}`}
                              className="comment-composer__textarea"
                              rows={2}
                              maxLength={2000}
                              value={replyText}
                              onChange={(e) => setReplyText(e.target.value)}
                              placeholder={`Reply to ${commenterName}…`}
                              autoFocus
                              required
                            />
                            <div className="ep-reply-composer__actions">
                              <button
                                type="button"
                                className="ep-pill-btn ep-pill-btn--ghost"
                                onClick={() => setActiveReplyTo(null)}
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                className="ep-pill-btn ep-pill-btn--primary"
                                disabled={postingReply || !replyText.trim()}
                              >
                                {postingReply ? "Replying…" : "Reply"}
                              </button>
                            </div>
                          </form>
                        )}

                        {displayedReplies.length > 0 && (
                          <div
                            className="ep-comment-replies"
                            aria-label={`Replies to ${commenterName}`}
                          >
                            {displayedReplies.map((reply) => {
                              const rName =
                                reply.createdBy?.displayAuthorName ||
                                reply.createdBy?.fullName ||
                                "Former Writer";
                              const rAvatar =
                                reply.createdBy?.profileImageURL ||
                                "/images/default.png";
                              const rId = reply.createdBy?._id;
                              const rTime = formatCommentTimestamp(
                                reply.createdAt
                              );
                              const rFullTime =
                                formatLongDate(reply.createdAt) || undefined;
                              const rOwner = isCommentOwner(reply);
                              const isEditingReply = editingId === reply._id;

                              return (
                                <div
                                  className="ep-comment-reply-item"
                                  id={`comment-${reply._id}`}
                                  key={reply._id}
                                >
                                  <span
                                    className="ep-comment-reply-branch"
                                    aria-hidden="true"
                                  />
                                  <div className="ep-comment-reply-avatar-col">
                                    <img
                                      className="comment-item__avatar comment-item__avatar--reply"
                                      src={rAvatar}
                                      alt={rName}
                                      width={26}
                                      height={26}
                                      referrerPolicy="no-referrer"
                                      onError={(e) => {
                                        if (!e.currentTarget.src.endsWith("/images/default.png")) {
                                          e.currentTarget.src = "/images/default.png";
                                        }
                                      }}
                                    />
                                  </div>

                                  <div className="ep-comment-reply-content">
                                    <header className="comment-item__header">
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
                                        {rTime && (
                                          <>
                                            <span
                                              className="comment-item__dot"
                                              aria-hidden="true"
                                            >
                                              &middot;
                                            </span>
                                            <time
                                              className="comment-item__date"
                                              dateTime={new Date(
                                                reply.createdAt
                                              ).toISOString()}
                                              title={rFullTime}
                                            >
                                              {rTime}
                                            </time>
                                          </>
                                        )}
                                        {isCommentEdited(reply) && (
                                          <>
                                            <span
                                              className="comment-item__dot"
                                              aria-hidden="true"
                                            >
                                              &middot;
                                            </span>
                                            <span className="ep-comment-edited">
                                              Edited
                                            </span>
                                          </>
                                        )}
                                      </div>
                                    </header>

                                    {isEditingReply ? (
                                      <form
                                        className="ep-comment-edit-form"
                                        onSubmit={(e) =>
                                          handleEditSubmit(e, reply._id)
                                        }
                                      >
                                        {editError && (
                                          <p
                                            className="studio-field__error"
                                            role="alert"
                                          >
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
                                          className="comment-composer__textarea comment-composer__textarea--boxed"
                                          rows={2}
                                          maxLength={2000}
                                          value={editText}
                                          onChange={(e) =>
                                            setEditText(e.target.value)
                                          }
                                          required
                                        />
                                        <div className="ep-comment-edit-form__actions">
                                          <button
                                            type="button"
                                            className="ep-pill-btn ep-pill-btn--ghost"
                                            onClick={() => {
                                              setEditingId(null);
                                              setEditError(null);
                                            }}
                                          >
                                            Cancel
                                          </button>
                                          <button
                                            type="submit"
                                            className="ep-pill-btn ep-pill-btn--primary"
                                            disabled={
                                              savingEdit || !editText.trim()
                                            }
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
                                      <button
                                        type="button"
                                        className="ep-comment-action"
                                        onClick={() =>
                                          void handleShareComment(reply)
                                        }
                                      >
                                        <SmoothShareIcon size={14} />
                                        <span>
                                          {copiedCommentId === reply._id
                                            ? "Copied"
                                            : "Share"}
                                        </span>
                                      </button>

                                      {rOwner && !isEditingReply && (
                                        <button
                                          type="button"
                                          className="ep-comment-action"
                                          onClick={() => startEditing(reply)}
                                        >
                                          <Pencil size={13} strokeWidth={1.8} />
                                          <span>Edit</span>
                                        </button>
                                      )}

                                      {canDelete(reply) && (
                                        <button
                                          type="button"
                                          className="ep-comment-action ep-comment-action--danger"
                                          disabled={deletingId === reply._id}
                                          onClick={() =>
                                            handleDelete(reply._id)
                                          }
                                        >
                                          <Trash2 size={13} strokeWidth={1.8} />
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
                                          <Flag size={13} strokeWidth={1.8} />
                                          <span>Report</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}

                            {hiddenReplyCount > 0 && (
                              <button
                                type="button"
                                className="ep-thread-more-replies"
                                onClick={() =>
                                  setExpandedRepliesIds((prev) => ({
                                    ...prev,
                                    [comment._id]: true,
                                  }))
                                }
                              >
                                <span className="ep-thread-more-replies__icon">
                                  <Plus size={12} aria-hidden="true" />
                                </span>
                                <span>
                                  {hiddenReplyCount} more{" "}
                                  {hiddenReplyCount === 1 ? "reply" : "replies"}
                                </span>
                              </button>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : comments.length > 0 && normalizedQuery ? (
          <div className="comments-empty">
            <p className="comments-empty__text">
              No comments match “{searchQuery}”.
            </p>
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
