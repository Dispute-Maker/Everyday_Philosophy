import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { ConfirmDialog } from "../components/Modals";
import { useAuth } from "../context/AuthContext";
import type { PostSummary } from "../types";
import {
  estimateReadingTime,
  formatMemberSince,
  formatShortDate,
  getStoryExcerpt,
} from "../utils/editorial";

export function MyWritingsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") === "drafts" ? "drafts" : "published";

  const [published, setPublished] = useState<PostSummary[]>([]);
  const [drafts, setDrafts] = useState<PostSummary[]>([]);
  const [bookmarkCount, setBookmarkCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PostSummary | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getMyWritings()
      .then((res) => {
        if (!active) return;
        setPublished(res.published);
        setDrafts(res.drafts);
        setBookmarkCount(res.bookmarkCount);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Unable to load your writings right now."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleStatusToggle(
    item: PostSummary,
    nextStatus: "draft" | "published"
  ) {
    if (busyId) return;
    setBusyId(item._id);
    setError(null);
    setNotice(null);
    try {
      const res = await api.updatePostStatus(item._id, nextStatus);
      const updated = res.post;
      if (nextStatus === "published") {
        setDrafts((prev) => prev.filter((p) => p._id !== item._id));
        setPublished((prev) => [updated, ...prev.filter((p) => p._id !== item._id)]);
        setNotice(`“${updated.title}” is now published.`);
      } else {
        setPublished((prev) => prev.filter((p) => p._id !== item._id));
        setDrafts((prev) => [updated, ...prev.filter((p) => p._id !== item._id)]);
        setNotice(`“${updated.title}” was moved to private drafts.`);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to update publication status."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || busyId) return;
    setBusyId(deleteTarget._id);
    setError(null);
    setNotice(null);
    try {
      await api.deletePost(deleteTarget._id);
      const deletedTitle = deleteTarget.title;
      setPublished((prev) => prev.filter((p) => p._id !== deleteTarget._id));
      setDrafts((prev) => prev.filter((p) => p._id !== deleteTarget._id));
      setDeleteTarget(null);
      setNotice(`Deleted “${deletedTitle}”.`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Unable to delete writing."
      );
    } finally {
      setBusyId(null);
    }
  }

  const activeList = activeTab === "drafts" ? drafts : published;
  const authorAvatar = user?.profileImageURL || "/images/default.png";
  const memberSince = formatMemberSince(user?.createdAt);

  return (
    <main className="editorial-main" id="main-content">
      <section className="profile-banner" aria-labelledby="writings-heading">
        <div className="page-container">
          <div className="profile-banner__layout">
            <div className="profile-banner__identity">
              <img
                className="profile-banner__avatar"
                src={authorAvatar}
                alt={user?.fullName || "Author"}
                width={92}
                height={92}
                referrerPolicy="no-referrer"
              />
              <div className="profile-banner__copy">
                <p className="profile-banner__kicker">My Writings</p>
                <h1 className="profile-banner__title" id="writings-heading">
                  {user?.fullName || "Author"}
                </h1>
                {user?.bio?.trim() && (
                  <p className="author-bio">{user.bio.trim()}</p>
                )}
                <div className="profile-banner__meta">
                  <span>{published.length} published</span>
                  <span className="story-meta__sep" aria-hidden="true">
                    &middot;
                  </span>
                  <span>
                    {drafts.length} {drafts.length === 1 ? "draft" : "drafts"}
                  </span>
                  <span className="story-meta__sep" aria-hidden="true">
                    &middot;
                  </span>
                  <Link className="author-byline__link" to="/user/bookmarks">
                    {bookmarkCount}{" "}
                    {bookmarkCount === 1 ? "bookmark" : "bookmarks"}
                  </Link>
                  {memberSince && (
                    <>
                      <span className="story-meta__sep" aria-hidden="true">
                        &middot;
                      </span>
                      <span>Member since {memberSince}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="profile-banner__actions">
              <Link
                className="btn-editorial btn-editorial-primary"
                to="/blog/add-new"
              >
                Write
              </Link>
              <Link
                className="btn-editorial btn-editorial-secondary"
                to="/user/bookmarks"
              >
                Bookmarks
              </Link>
              {user && (
                <Link
                  className="btn-editorial btn-editorial-secondary"
                  to={`/user/profile/${user._id}`}
                >
                  Public Profile
                </Link>
              )}
              <Link
                className="btn-editorial btn-editorial-ghost"
                to="/user/profile/edit"
              >
                Edit Profile
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="home-section" aria-labelledby="writings-list-heading">
        <div className="page-container">
          {notice && (
            <div
              className="editorial-alert editorial-alert--success writings-notice"
              role="status"
            >
              {notice}
            </div>
          )}

          {error && (
            <div
              className="editorial-alert editorial-alert--danger writings-notice"
              role="alert"
            >
              {error}
            </div>
          )}

          <div className="home-section__header">
            <div className="writings-header__left">
              <h2 className="home-section__title" id="writings-list-heading">
                {activeTab === "drafts"
                  ? "Private Drafts"
                  : "Published Writings"}
              </h2>
              <div
                className="folio-tabs"
                role="tablist"
                aria-label="Filter your writings"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "published"}
                  className={`folio-tabs__link ${
                    activeTab === "published" ? "is-active" : ""
                  }`}
                  style={{
                    background: "transparent",
                    border: 0,
                    cursor: "pointer",
                  }}
                  onClick={() => setSearchParams({ tab: "published" })}
                >
                  Published ({published.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "drafts"}
                  className={`folio-tabs__link ${
                    activeTab === "drafts" ? "is-active" : ""
                  }`}
                  style={{
                    background: "transparent",
                    border: 0,
                    cursor: "pointer",
                  }}
                  onClick={() => setSearchParams({ tab: "drafts" })}
                >
                  Drafts ({drafts.length})
                </button>
              </div>
            </div>

            <Link
              className="btn-editorial btn-editorial-secondary btn-editorial-sm"
              to="/blog/add-new"
            >
              New Page
            </Link>
          </div>

          {loading ? (
            <div className="ep-loading-state">Loading your pages…</div>
          ) : activeList.length > 0 ? (
            <div className="writings-list">
              {activeList.map((item) => {
                const excerpt = getStoryExcerpt(item, 170);
                const readTime = estimateReadingTime(item.body);
                const dateLabel = formatShortDate(
                  item.isDraft ? item.updatedAt || item.createdAt : item.createdAt
                );
                const hasBody = Boolean(item.body && item.body.trim());
                const isItemBusy = busyId === item._id;

                return (
                  <article className="writing-row" key={item._id}>
                    <div className="writing-row__main">
                      <div className="writing-row__meta">
                        <span
                          className={`writing-row__status ${
                            item.isDraft ? "is-draft" : "is-published"
                          }`}
                        >
                          {item.isDraft ? "Draft" : "Published"}
                        </span>
                        {item.topic && (
                          <>
                            <span
                              className="story-meta__sep"
                              aria-hidden="true"
                            >
                              &middot;
                            </span>
                            <span>{item.topic}</span>
                          </>
                        )}
                        {dateLabel && (
                          <>
                            <span
                              className="story-meta__sep"
                              aria-hidden="true"
                            >
                              &middot;
                            </span>
                            <span>
                              {item.isDraft ? `Edited ${dateLabel}` : dateLabel}
                            </span>
                          </>
                        )}
                        {readTime && (
                          <>
                            <span
                              className="story-meta__sep"
                              aria-hidden="true"
                            >
                              &middot;
                            </span>
                            <span>{readTime}</span>
                          </>
                        )}
                        {!item.isDraft && (
                          <>
                            <span
                              className="story-meta__sep"
                              aria-hidden="true"
                            >
                              &middot;
                            </span>
                            <span>
                              {item.score >= 0 ? `+${item.score}` : item.score}{" "}
                              score
                            </span>
                          </>
                        )}
                        <span
                          className="story-meta__sep"
                          aria-hidden="true"
                        >
                          &middot;
                        </span>
                        <span>
                          As {item.displayAuthorName || user?.fullName}
                        </span>
                      </div>

                      <h3 className="writing-row__title">
                        <Link
                          to={
                            item.isDraft
                              ? `/blog/${item._id}/edit`
                              : `/blog/${item._id}`
                          }
                        >
                          {item.title}
                        </Link>
                      </h3>

                      {excerpt ? (
                        <p className="writing-row__excerpt">{excerpt}</p>
                      ) : item.isDraft ? (
                        <p className="writing-row__excerpt writing-row__excerpt--empty">
                          No body text yet &mdash; open to continue writing.
                        </p>
                      ) : null}
                    </div>

                    <div className="writing-row__actions">
                      <Link
                        className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                        to={`/blog/${item._id}/edit`}
                      >
                        Edit
                      </Link>

                      {item.isDraft ? (
                        <>
                          <Link
                            className="btn-editorial btn-editorial-ghost btn-editorial-sm"
                            to={`/blog/${item._id}`}
                          >
                            Preview
                          </Link>
                          {hasBody && (
                            <button
                              type="button"
                              className="btn-editorial btn-editorial-primary btn-editorial-sm"
                              disabled={isItemBusy}
                              onClick={() =>
                                handleStatusToggle(item, "published")
                              }
                            >
                              Publish
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <Link
                            className="btn-editorial btn-editorial-ghost btn-editorial-sm"
                            to={`/blog/${item._id}`}
                          >
                            Read
                          </Link>
                          <button
                            type="button"
                            className="btn-editorial btn-editorial-ghost btn-editorial-sm"
                            disabled={isItemBusy}
                            onClick={() => handleStatusToggle(item, "draft")}
                          >
                            Move to Draft
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        className="btn-editorial btn-editorial-ghost btn-editorial-sm writing-delete__trigger"
                        disabled={isItemBusy}
                        onClick={() => setDeleteTarget(item)}
                      >
                        Delete
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="empty-state">
              {activeTab === "drafts" ? (
                <>
                  <h3 className="empty-state__title">
                    No saved drafts right now
                  </h3>
                  <p className="empty-state__description">
                    Start a thought in the notebook and save it as a draft
                    whenever you want to return to it later.
                  </p>
                  <div className="empty-state__actions">
                    <Link
                      className="btn-editorial btn-editorial-primary"
                      to="/blog/add-new"
                    >
                      Open a New Page
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <h3 className="empty-state__title">
                    You haven&rsquo;t published a writing yet
                  </h3>
                  <p className="empty-state__description">
                    Open the notebook whenever you&rsquo;re ready to share a
                    reflection, observation, or question.
                  </p>
                  <div className="empty-state__actions">
                    <Link
                      className="btn-editorial btn-editorial-primary"
                      to="/blog/add-new"
                    >
                      Start Writing
                    </Link>
                    {drafts.length > 0 && (
                      <button
                        type="button"
                        className="btn-editorial btn-editorial-secondary"
                        onClick={() => setSearchParams({ tab: "drafts" })}
                      >
                        View Drafts ({drafts.length})
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete writing permanently?"
        description={
          deleteTarget
            ? `“${deleteTarget.title}” and all of its comments and votes will be permanently removed.`
            : ""
        }
        confirmLabel="Delete permanently"
        busy={Boolean(busyId)}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}
