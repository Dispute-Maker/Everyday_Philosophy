import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { FeedEntryCard } from "../components/FeedEntryCard";
import { ConfirmDialog } from "../components/Modals";
import { useAuth } from "../context/AuthContext";
import type { PostSummary } from "../types";
import {
  estimateReadingTime,
  formatMemberSince,
  formatShortDate,
  getStoryExcerpt,
} from "../utils/editorial";

interface AuthorProfileData {
  _id: string;
  fullName: string;
  penName: string;
  displayAuthorName: string;
  bio: string;
  profileImageURL: string;
  createdAt: string | null;
  isEditorialAccount: boolean;
}

type ProfileTab = "archive" | "writings" | "edit" | "settings";

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export function ProfilePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, setUser, logout } = useAuth();

  const rawTab = searchParams.get("tab") || "archive";
  const activeTab: ProfileTab =
    rawTab === "writings" || rawTab === "edit" || rawTab === "settings"
      ? rawTab
      : "archive";

  const [author, setAuthor] = useState<AuthorProfileData | null>(null);
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Owner writings & drafts state
  const [myPublished, setMyPublished] = useState<PostSummary[]>([]);
  const [myDrafts, setMyDrafts] = useState<PostSummary[]>([]);
  const [writingsSubTab, setWritingsSubTab] = useState<"published" | "drafts">(
    "published"
  );
  const [writingsLoading, setWritingsLoading] = useState(false);
  const [writingsNotice, setWritingsNotice] = useState<string | null>(null);
  const [writingsError, setWritingsError] = useState<string | null>(null);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PostSummary | null>(null);

  // Owner edit profile state
  const [fullName, setFullName] = useState("");
  const [penName, setPenName] = useState("");
  const [preferredIdentity, setPreferredIdentity] = useState<"real" | "pen">(
    "real"
  );
  const [bio, setBio] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState("/images/default.png");
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Owner password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getUserProfile(id)
      .then((res) => {
        if (!active) return;
        setAuthor(res.author);
        setPosts(res.posts);
        setIsOwner(res.isOwner);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : "Author profile not found."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!user || !isOwner) return;
    setFullName(user.fullName || "");
    setPenName(user.penName || "");
    setPreferredIdentity(
      user.preferredAuthorIdentity === "pen" && user.penName?.trim()
        ? "pen"
        : "real"
    );
    setBio(user.bio || "");
    setAvatarPreview(user.profileImageURL || "/images/default.png");
  }, [user, isOwner]);

  useEffect(() => {
    if (!avatarFile) return;
    const objectUrl = URL.createObjectURL(avatarFile);
    setAvatarPreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [avatarFile]);

  useEffect(() => {
    if (!isOwner || activeTab !== "writings") return;
    let active = true;
    setWritingsLoading(true);
    setWritingsError(null);
    api
      .getMyWritings()
      .then((res) => {
        if (!active) return;
        setMyPublished(res.published);
        setMyDrafts(res.drafts);
      })
      .catch((err) => {
        if (!active) return;
        setWritingsError(
          err instanceof ApiError
            ? err.message
            : "Unable to load your writings right now."
        );
      })
      .finally(() => {
        if (active) setWritingsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOwner, activeTab]);

  function setTab(nextTab: ProfileTab) {
    if (nextTab === "archive") {
      setSearchParams({});
    } else {
      setSearchParams({ tab: nextTab });
    }
  }

  function handleStoryUpdated(storyId: string, patch: Partial<PostSummary>) {
    setPosts((prev) =>
      prev.map((item) => (item._id === storyId ? { ...item, ...patch } : item))
    );
  }

  function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    setAvatarError(null);
    const chosen = event.target.files?.[0] || null;
    if (!chosen) {
      setAvatarFile(null);
      return;
    }
    if (!ALLOWED_TYPES.has(chosen.type)) {
      setAvatarError("Please select a JPG, PNG, WebP, or GIF image.");
      event.target.value = "";
      return;
    }
    if (chosen.size > MAX_FILE_BYTES) {
      setAvatarError("Profile photo must be 8 MB or smaller.");
      event.target.value = "";
      return;
    }
    setRemoveAvatar(false);
    setAvatarFile(chosen);
  }

  async function handleProfileSubmit(event: FormEvent) {
    event.preventDefault();
    if (profileSaving) return;

    const trimmedName = fullName.trim();
    const trimmedPen = penName.trim();
    if (trimmedName.length < 2) {
      setProfileError("Please enter a name of at least 2 characters.");
      return;
    }
    if (preferredIdentity === "pen" && !trimmedPen) {
      setProfileError(
        "Enter a pen name before setting it as your default author identity."
      );
      return;
    }

    setProfileSaving(true);
    setProfileError(null);
    setProfileSuccess(null);

    try {
      const formData = new FormData();
      formData.append("fullName", trimmedName);
      formData.append("penName", trimmedPen);
      formData.append(
        "preferredAuthorIdentity",
        trimmedPen ? preferredIdentity : "real"
      );
      formData.append("bio", bio.trim());
      if (removeAvatar) formData.append("removeProfileImage", "1");
      if (avatarFile) formData.append("profileImage", avatarFile);

      const res = await api.updateProfile(formData);
      setUser(res.user);
      setAvatarFile(null);
      setRemoveAvatar(false);
      setAvatarPreview(res.user.profileImageURL || "/images/default.png");
      setAuthor((prev) =>
        prev
          ? {
              ...prev,
              fullName: res.user.fullName,
              penName: res.user.penName,
              displayAuthorName:
                res.user.preferredAuthorIdentity === "pen" && res.user.penName
                  ? res.user.penName
                  : res.user.fullName,
              bio: res.user.bio,
              profileImageURL: res.user.profileImageURL,
            }
          : prev
      );
      setProfileSuccess("Your profile and author identity settings were saved.");
    } catch (err) {
      setProfileError(
        err instanceof ApiError ? err.message : "Unable to save profile."
      );
    } finally {
      setProfileSaving(false);
    }
  }

  async function handlePasswordSubmit(event: FormEvent) {
    event.preventDefault();
    if (passwordSaving) return;

    setPasswordError(null);
    setPasswordSuccess(null);

    if (!currentPassword || !newPassword) {
      setPasswordError("Please enter both your current and new password.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }

    setPasswordSaving(true);
    try {
      await api.updatePassword({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess("Your password has been updated.");
    } catch (err) {
      setPasswordError(
        err instanceof ApiError
          ? err.message
          : "Unable to update password right now."
      );
    } finally {
      setPasswordSaving(false);
    }
  }

  async function handleStatusToggle(
    item: PostSummary,
    nextStatus: "draft" | "published"
  ) {
    if (busyPostId) return;
    setBusyPostId(item._id);
    setWritingsError(null);
    setWritingsNotice(null);
    try {
      const res = await api.updatePostStatus(item._id, nextStatus);
      const updated = res.post;
      if (nextStatus === "published") {
        setMyDrafts((prev) => prev.filter((p) => p._id !== item._id));
        setMyPublished((prev) => [
          updated,
          ...prev.filter((p) => p._id !== item._id),
        ]);
        setPosts((prev) => [updated, ...prev.filter((p) => p._id !== item._id)]);
        setWritingsNotice(`“${updated.title}” is now published.`);
      } else {
        setMyPublished((prev) => prev.filter((p) => p._id !== item._id));
        setMyDrafts((prev) => [
          updated,
          ...prev.filter((p) => p._id !== item._id),
        ]);
        setPosts((prev) => prev.filter((p) => p._id !== item._id));
        setWritingsNotice(`“${updated.title}” was moved to private drafts.`);
      }
    } catch (err) {
      setWritingsError(
        err instanceof ApiError
          ? err.message
          : "Unable to update publication status."
      );
    } finally {
      setBusyPostId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || busyPostId) return;
    setBusyPostId(deleteTarget._id);
    setWritingsError(null);
    setWritingsNotice(null);
    try {
      await api.deletePost(deleteTarget._id);
      const deletedTitle = deleteTarget.title;
      setMyPublished((prev) => prev.filter((p) => p._id !== deleteTarget._id));
      setMyDrafts((prev) => prev.filter((p) => p._id !== deleteTarget._id));
      setPosts((prev) => prev.filter((p) => p._id !== deleteTarget._id));
      setDeleteTarget(null);
      setWritingsNotice(`Deleted “${deletedTitle}”.`);
    } catch (err) {
      setWritingsError(
        err instanceof ApiError ? err.message : "Unable to delete writing."
      );
    } finally {
      setBusyPostId(null);
    }
  }

  async function handleSignOut() {
    await logout();
    navigate("/");
  }

  if (loading) {
    return (
      <main className="editorial-main" id="main-content">
        <div className="page-container ep-loading-state">
          Loading writer profile…
        </div>
      </main>
    );
  }

  if (error || !author) {
    return (
      <main className="editorial-main" id="main-content">
        <div className="page-container" style={{ paddingBlock: "4rem" }}>
          <section className="empty-state">
            <h1 className="empty-state__title">Writer not found</h1>
            <p className="empty-state__description">
              {error || "This author profile may have been removed."}
            </p>
            <div className="empty-state__actions">
              <Link
                className="btn-editorial btn-editorial-primary"
                to="/explore"
              >
                Explore Writings
              </Link>
            </div>
          </section>
        </div>
      </main>
    );
  }

  const memberSince = formatMemberSince(author.createdAt);
  const totalScore = posts.reduce((sum, item) => sum + (item.score || 0), 0);
  const effectiveTab: ProfileTab = isOwner ? activeTab : "archive";
  const writingsList = writingsSubTab === "drafts" ? myDrafts : myPublished;
  const currentAvatar = user?.profileImageURL || "/images/default.png";
  const hasCustomAvatar = currentAvatar !== "/images/default.png";

  return (
    <main className="editorial-main" id="main-content">
      <section className="profile-banner" aria-labelledby="author-profile-heading">
        <div className="page-container">
          <div className="profile-banner__layout">
            <div className="profile-banner__identity">
              <img
                className="profile-banner__avatar"
                src={author.profileImageURL || "/images/default.png"}
                alt={author.displayAuthorName || author.fullName}
                width={92}
                height={92}
                referrerPolicy="no-referrer"
              />
              <div className="profile-banner__copy">
                <p className="profile-banner__kicker">
                  {author.isEditorialAccount
                    ? "Editorial Desk"
                    : "Writer Profile"}
                </p>
                <h1 className="profile-banner__title" id="author-profile-heading">
                  {author.displayAuthorName || author.fullName}
                </h1>
                {author.penName && author.penName !== author.fullName && (
                  <p className="editorial-help">
                    {author.displayAuthorName === author.penName
                      ? `Real name: ${author.fullName}`
                      : `Pen name: ${author.penName}`}
                  </p>
                )}
                {author.bio?.trim() ? (
                  <p className="author-bio">{author.bio.trim()}</p>
                ) : author.isEditorialAccount ? (
                  <p className="profile-banner__description">
                    Thoughts on life, written by people living it. Curated
                    reflections alongside independent community writers.
                  </p>
                ) : null}
                <div className="profile-banner__meta">
                  <span>
                    {posts.length}{" "}
                    {posts.length === 1
                      ? "published writing"
                      : "published writings"}
                  </span>
                  <span className="story-meta__sep" aria-hidden="true">
                    &middot;
                  </span>
                  <span>
                    {totalScore >= 0 ? `+${totalScore}` : totalScore} total
                    score
                  </span>
                  {memberSince && (
                    <>
                      <span className="story-meta__sep" aria-hidden="true">
                        &middot;
                      </span>
                      <span>
                        {author.isEditorialAccount ? "Established" : "Joined"}{" "}
                        {memberSince}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="profile-banner__actions">
              {isOwner ? (
                <>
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
                    Saved
                  </Link>
                </>
              ) : (
                <Link
                  className="btn-editorial btn-editorial-secondary"
                  to="/explore"
                >
                  Explore
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="home-section" aria-label="Profile workspace">
        <div className="page-container page-container--prose">
          {isOwner && (
            <nav className="ep-profile-tabs" aria-label="Profile sections">
              <button
                type="button"
                className={`ep-profile-tab ${
                  effectiveTab === "archive" ? "is-active" : ""
                }`}
                onClick={() => setTab("archive")}
              >
                Published Archive ({posts.length})
              </button>
              <button
                type="button"
                className={`ep-profile-tab ${
                  effectiveTab === "writings" ? "is-active" : ""
                }`}
                onClick={() => setTab("writings")}
              >
                Writings &amp; Drafts
              </button>
              <button
                type="button"
                className={`ep-profile-tab ${
                  effectiveTab === "edit" ? "is-active" : ""
                }`}
                onClick={() => setTab("edit")}
              >
                Edit Profile
              </button>
              <button
                type="button"
                className={`ep-profile-tab ${
                  effectiveTab === "settings" ? "is-active" : ""
                }`}
                onClick={() => setTab("settings")}
              >
                Account Settings
              </button>
            </nav>
          )}

          {effectiveTab === "archive" && (
            <>
              <div className="home-section__header">
                <div className="editorial-section-heading">
                  <p className="editorial-section-kicker">Published Archive</p>
                  <h2 className="home-section__title">
                    Published by {author.displayAuthorName || author.fullName}
                  </h2>
                </div>
                <p className="home-section__meta">
                  {posts.length} {posts.length === 1 ? "essay" : "essays"}
                </p>
              </div>

              {posts.length > 0 ? (
                <div className="ep-feed-list">
                  {posts.map((story) => (
                    <FeedEntryCard
                      key={story._id}
                      story={story}
                      showAuthor={false}
                      onStoryUpdated={handleStoryUpdated}
                    />
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <h3 className="empty-state__title">
                    No published writings yet
                  </h3>
                  <p className="empty-state__description">
                    {author.displayAuthorName || author.fullName} has not
                    published any writings on Everyday Philosophy yet.
                  </p>
                  <div className="empty-state__actions">
                    {isOwner ? (
                      <Link
                        className="btn-editorial btn-editorial-primary"
                        to="/blog/add-new"
                      >
                        Start Writing
                      </Link>
                    ) : (
                      <Link
                        className="btn-editorial btn-editorial-secondary"
                        to="/explore"
                      >
                        Explore Writings
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {effectiveTab === "writings" && isOwner && (
            <div>
              {writingsNotice && (
                <div
                  className="editorial-alert editorial-alert--success writings-notice"
                  role="status"
                >
                  {writingsNotice}
                </div>
              )}
              {writingsError && (
                <div
                  className="editorial-alert editorial-alert--danger writings-notice"
                  role="alert"
                >
                  {writingsError}
                </div>
              )}

              <div className="home-section__header">
                <div className="writings-header__left">
                  <h2 className="home-section__title">Manage Your Pages</h2>
                  <div className="ep-sort-tabs" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={writingsSubTab === "published"}
                      className={`ep-sort-tab ${
                        writingsSubTab === "published" ? "is-active" : ""
                      }`}
                      onClick={() => setWritingsSubTab("published")}
                    >
                      Published ({myPublished.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={writingsSubTab === "drafts"}
                      className={`ep-sort-tab ${
                        writingsSubTab === "drafts" ? "is-active" : ""
                      }`}
                      onClick={() => setWritingsSubTab("drafts")}
                    >
                      Drafts ({myDrafts.length})
                    </button>
                  </div>
                </div>
                <Link
                  className="btn-editorial btn-editorial-primary btn-editorial-sm"
                  to="/blog/add-new"
                >
                  New Writing
                </Link>
              </div>

              {writingsLoading ? (
                <div className="ep-loading-state">Loading your pages…</div>
              ) : writingsList.length > 0 ? (
                <div className="writings-list">
                  {writingsList.map((item) => {
                    const excerpt = getStoryExcerpt(item, 160);
                    const readTime = estimateReadingTime(item.body);
                    const dateLabel = formatShortDate(
                      item.isDraft
                        ? item.updatedAt || item.createdAt
                        : item.createdAt
                    );
                    const hasBody = Boolean(item.body && item.body.trim());
                    const isItemBusy = busyPostId === item._id;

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
                                <span>{dateLabel}</span>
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
                            <span
                              className="story-meta__sep"
                              aria-hidden="true"
                            >
                              &middot;
                            </span>
                            <span>
                              As {item.displayAuthorName || author.fullName}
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

                          {excerpt && (
                            <p className="writing-row__excerpt">{excerpt}</p>
                          )}
                        </div>

                        <div className="writing-row__actions">
                          <Link
                            className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                            to={`/blog/${item._id}/edit`}
                          >
                            Edit
                          </Link>
                          {item.isDraft ? (
                            hasBody && (
                              <button
                                type="button"
                                className="btn-editorial btn-editorial-primary btn-editorial-sm"
                                disabled={isItemBusy}
                                onClick={() =>
                                  void handleStatusToggle(item, "published")
                                }
                              >
                                Publish
                              </button>
                            )
                          ) : (
                            <button
                              type="button"
                              className="btn-editorial btn-editorial-ghost btn-editorial-sm"
                              disabled={isItemBusy}
                              onClick={() =>
                                void handleStatusToggle(item, "draft")
                              }
                            >
                              Move to Draft
                            </button>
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
                  <h3 className="empty-state__title">
                    {writingsSubTab === "drafts"
                      ? "No saved drafts"
                      : "No published writings yet"}
                  </h3>
                  <p className="empty-state__description">
                    Open your notebook to write a new reflection or save a draft.
                  </p>
                  <div className="empty-state__actions">
                    <Link
                      className="btn-editorial btn-editorial-primary"
                      to="/blog/add-new"
                    >
                      Open Notebook
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )}

          {effectiveTab === "edit" && isOwner && (
            <div>
              {profileSuccess && (
                <div className="profile-alert-stack">
                  <div
                    className="editorial-alert editorial-alert--success"
                    role="status"
                  >
                    {profileSuccess}
                  </div>
                </div>
              )}
              {profileError && (
                <div className="profile-alert-stack">
                  <div
                    className="editorial-alert editorial-alert--danger"
                    role="alert"
                  >
                    {profileError}
                  </div>
                </div>
              )}

              <form
                className="profile-edit-card"
                onSubmit={(e) => void handleProfileSubmit(e)}
                noValidate
              >
                <div className="profile-edit-avatar">
                  <img
                    className="profile-edit-avatar__img"
                    src={removeAvatar ? "/images/default.png" : avatarPreview}
                    alt={fullName || "Author"}
                    width={88}
                    height={88}
                    referrerPolicy="no-referrer"
                  />

                  <div className="profile-edit-avatar__controls">
                    <label htmlFor="hubProfileImage" className="editorial-label">
                      Profile Photo
                    </label>
                    <input
                      type="file"
                      id="hubProfileImage"
                      className="form-control"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={handleAvatarChange}
                    />
                    <p className="editorial-help">
                      JPG, PNG, WebP, or GIF up to 8 MB.
                    </p>
                    {avatarError && (
                      <p className="studio-field__error" role="alert">
                        {avatarError}
                      </p>
                    )}

                    {hasCustomAvatar && (
                      <label
                        className="profile-checkbox"
                        htmlFor="hubRemoveProfileImage"
                      >
                        <input
                          type="checkbox"
                          id="hubRemoveProfileImage"
                          checked={removeAvatar}
                          onChange={(e) => {
                            setRemoveAvatar(e.target.checked);
                            if (e.target.checked) setAvatarFile(null);
                          }}
                        />
                        <span>Reset to default profile photo</span>
                      </label>
                    )}
                  </div>
                </div>

                <div className="editorial-form-group">
                  <label htmlFor="hubFullName" className="editorial-label">
                    Real Name
                  </label>
                  <input
                    type="text"
                    id="hubFullName"
                    className="editorial-input"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    maxLength={100}
                    required
                  />
                </div>

                <div className="editorial-form-group">
                  <label htmlFor="hubPenName" className="editorial-label">
                    Pen Name (optional)
                  </label>
                  <input
                    type="text"
                    id="hubPenName"
                    className="editorial-input"
                    value={penName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPenName(val);
                      if (!val.trim() && preferredIdentity === "pen") {
                        setPreferredIdentity("real");
                      }
                    }}
                    maxLength={80}
                    placeholder="Optional pseudonym for publishing"
                  />
                  <p className="editorial-help">
                    When set, you can choose between your real name and pen name
                    on your profile and per essay.
                  </p>
                </div>

                <div className="editorial-form-group">
                  <span className="editorial-label">
                    Default Author Identity
                  </span>
                  <div className="ep-identity-toggle">
                    <button
                      type="button"
                      className={`ep-identity-option ${
                        preferredIdentity === "real" ? "is-selected" : ""
                      }`}
                      onClick={() => setPreferredIdentity("real")}
                    >
                      <span className="ep-identity-option__label">
                        Real Name
                      </span>
                      <span className="ep-identity-option__name">
                        {fullName.trim() || "Your name"}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={!penName.trim()}
                      className={`ep-identity-option ${
                        preferredIdentity === "pen" ? "is-selected" : ""
                      }`}
                      onClick={() => {
                        if (penName.trim()) setPreferredIdentity("pen");
                      }}
                    >
                      <span className="ep-identity-option__label">
                        Pen Name
                      </span>
                      <span className="ep-identity-option__name">
                        {penName.trim() || "Add pen name above"}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="editorial-form-group">
                  <div className="studio-field__header">
                    <label htmlFor="hubBio" className="editorial-label">
                      Short Bio
                    </label>
                    <span className="studio-field__counter">
                      {bio.length} / 240
                    </span>
                  </div>
                  <textarea
                    id="hubBio"
                    rows={3}
                    maxLength={240}
                    className="editorial-textarea"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="A line or two about what you reflect on (optional)"
                  />
                </div>

                <div className="profile-edit-actions">
                  <button
                    type="submit"
                    className="btn-editorial btn-editorial-primary"
                    disabled={profileSaving}
                  >
                    {profileSaving ? "Saving…" : "Save Profile"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {effectiveTab === "settings" && isOwner && (
            <div className="ep-settings-grid">
              <section className="ep-settings-card" aria-label="Change password">
                <h2 className="ep-settings-card__title">Update Password</h2>
                <p className="ep-settings-card__desc">
                  Signed in with private email{" "}
                  <strong>{user?.email || "Account"}</strong>.
                </p>

                {passwordSuccess && (
                  <div
                    className="editorial-alert editorial-alert--success"
                    role="status"
                  >
                    {passwordSuccess}
                  </div>
                )}
                {passwordError && (
                  <div
                    className="editorial-alert editorial-alert--danger"
                    role="alert"
                  >
                    {passwordError}
                  </div>
                )}

                <form onSubmit={(e) => void handlePasswordSubmit(e)} noValidate>
                  <div className="editorial-form-group">
                    <label
                      htmlFor="currentPassword"
                      className="editorial-label"
                    >
                      Current Password
                    </label>
                    <input
                      id="currentPassword"
                      type="password"
                      className="editorial-input"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                    />
                  </div>

                  <div className="editorial-form-group">
                    <label htmlFor="newPassword" className="editorial-label">
                      New Password
                    </label>
                    <input
                      id="newPassword"
                      type="password"
                      className="editorial-input"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      minLength={8}
                      autoComplete="new-password"
                      required
                    />
                  </div>

                  <div className="editorial-form-group">
                    <label
                      htmlFor="confirmPassword"
                      className="editorial-label"
                    >
                      Confirm New Password
                    </label>
                    <input
                      id="confirmPassword"
                      type="password"
                      className="editorial-input"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      minLength={8}
                      autoComplete="new-password"
                      required
                    />
                  </div>

                  <button
                    type="submit"
                    className="btn-editorial btn-editorial-primary"
                    disabled={passwordSaving}
                  >
                    {passwordSaving ? "Updating…" : "Update Password"}
                  </button>
                </form>
              </section>

              <section className="ep-settings-card" aria-label="Account actions">
                <h2 className="ep-settings-card__title">Account &amp; Session</h2>
                <p className="ep-settings-card__desc">
                  Manage your session or visit your personal reading list and
                  notebook shortcuts.
                </p>

                <div className="ep-feed-entry__actions">
                  <Link
                    className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                    to="/user/bookmarks"
                  >
                    Saved Writings
                  </Link>
                  <Link
                    className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                    to="/blog/add-new"
                  >
                    Open Notebook
                  </Link>
                  {user?.role === "ADMIN" && (
                    <Link
                      className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                      to="/admin/moderation"
                    >
                      Moderation Queue
                    </Link>
                  )}
                </div>

                <div>
                  <button
                    type="button"
                    className="btn-editorial btn-editorial-ghost writing-delete__trigger"
                    onClick={() => void handleSignOut()}
                  >
                    Sign Out
                  </button>
                </div>
              </section>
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
        busy={Boolean(busyPostId)}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}
