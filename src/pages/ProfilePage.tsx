import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  Award,
  Bookmark,
  BookOpen,
  Camera,
  FileText,
  Lock,
  LogOut,
  Pencil,
  PenLine,
  Plus,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  UserCircle2,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import { EditorialSelect } from "../components/EditorialSelect";
import { FeedEntryCard } from "../components/FeedEntryCard";
import { ConfirmDialog } from "../components/Modals";
import { PasswordInput } from "../components/PasswordInput";
import { SmoothCommentIcon, SmoothShareIcon } from "../components/SmoothIcons";
import { useAuth } from "../context/AuthContext";
import type { PostSummary, ProfileCommentItem } from "../types";
import {
  copyOrSharePost,
  estimateReadingTime,
  formatMemberSince,
  formatShortDate,
  getStoryExcerpt,
  getTopicToneKey,
} from "../utils/editorial";
import { prepareImageForUpload } from "../utils/imageUpload";

interface AuthorProfileData {
  _id: string;
  fullName: string;
  penName?: string;
  preferredAuthorIdentity?: "real" | "pen";
  displayAuthorName: string;
  bio: string;
  profileImageURL: string;
  createdAt: string | null;
  isEditorialAccount: boolean;
}

type ProfileTab =
  | "overview"
  | "posts"
  | "comments"
  | "writings"
  | "saved"
  | "upvoted"
  | "downvoted"
  | "about"
  | "edit"
  | "settings";

type SortMode = "newest" | "top";

function formatCompactAge(dateValue?: string | null): string {
  if (!dateValue) return "New";
  const createdMs = new Date(dateValue).getTime();
  if (!Number.isFinite(createdMs)) return "New";
  const diffDays = Math.max(0, Math.floor((Date.now() - createdMs) / 86400000));
  if (diffDays >= 365) return `${Math.floor(diffDays / 365)}y`;
  if (diffDays >= 30) return `${Math.floor(diffDays / 30)}mo`;
  if (diffDays >= 1) return `${diffDays}d`;
  return "Today";
}

function formatRelativeActivityTime(dateValue?: string | null): string {
  if (!dateValue) return "";
  const ms = new Date(dateValue).getTime();
  if (!Number.isFinite(ms)) return "";
  const diffMinutes = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  if (diffMinutes < 1) return "just now";
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  if (diffDays < 365) return `${Math.floor(diffDays / 30)}mo ago`;
  return formatShortDate(dateValue) || "";
}

export function ProfilePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, loading: authLoading, setUser, logout } = useAuth();

  const rawTab = searchParams.get("tab") || "overview";
  const activeTab: ProfileTab =
    rawTab === "posts" ||
    rawTab === "comments" ||
    rawTab === "writings" ||
    rawTab === "saved" ||
    rawTab === "upvoted" ||
    rawTab === "downvoted" ||
    rawTab === "about" ||
    rawTab === "edit" ||
    rawTab === "settings"
      ? rawTab
      : "overview";

  const [author, setAuthor] = useState<AuthorProfileData | null>(null);
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [comments, setComments] = useState<ProfileCommentItem[]>([]);
  const [savedPosts, setSavedPosts] = useState<PostSummary[]>([]);
  const [upvotedPosts, setUpvotedPosts] = useState<PostSummary[]>([]);
  const [downvotedPosts, setDownvotedPosts] = useState<PostSummary[]>([]);
  const [draftCount, setDraftCount] = useState(0);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sortMode, setSortMode] = useState<SortMode>("newest");
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [copiedCommentId, setCopiedCommentId] = useState<string | null>(null);

  // Owner writings & drafts state
  const [myPublished, setMyPublished] = useState<PostSummary[]>([]);
  const [myDrafts, setMyDrafts] = useState<PostSummary[]>([]);
  const [writingsSubTab, setWritingsSubTab] = useState<"published" | "drafts">(
    "drafts"
  );
  const [writingsLoading, setWritingsLoading] = useState(false);
  const [writingsNotice, setWritingsNotice] = useState<string | null>(null);
  const [writingsError, setWritingsError] = useState<string | null>(null);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PostSummary | null>(null);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  // Owner edit profile state
  const [fullName, setFullName] = useState("");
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
    if (!id || authLoading) return;
    let active = true;
    setLoading(true);
    setError(null);
    setProfileSuccess(null);
    setProfileError(null);
    setPasswordSuccess(null);
    setPasswordError(null);
    setWritingsNotice(null);
    setWritingsError(null);
    api
      .getUserProfile(id)
      .then((res) => {
        if (!active) return;
        setAuthor(res.author);
        setPosts(res.posts);
        setComments(Array.isArray(res.comments) ? res.comments : []);
        setSavedPosts(Array.isArray(res.savedPosts) ? res.savedPosts : []);
        setUpvotedPosts(Array.isArray(res.upvotedPosts) ? res.upvotedPosts : []);
        setDownvotedPosts(
          Array.isArray(res.downvotedPosts) ? res.downvotedPosts : []
        );
        setDraftCount(typeof res.draftCount === "number" ? res.draftCount : 0);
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
  }, [id, authLoading, user?._id]);

  useEffect(() => {
    if (!user || !isOwner) return;
    setFullName(user.fullName || "");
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
        setDraftCount(res.drafts.length);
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
    if (nextTab === "overview") {
      setSearchParams({});
    } else {
      setSearchParams({ tab: nextTab });
    }
  }

  function updateStoryInLists(storyId: string, patch: Partial<PostSummary>) {
    const updater = (list: PostSummary[]) =>
      list.map((item) => (item._id === storyId ? { ...item, ...patch } : item));
    setPosts(updater);
    setSavedPosts(updater);
    setUpvotedPosts((prev) => {
      const next = updater(prev);
      return patch.userVote !== undefined && patch.userVote !== 1
        ? next.filter((item) => item._id !== storyId)
        : next;
    });
    setDownvotedPosts((prev) => {
      const next = updater(prev);
      return patch.userVote !== undefined && patch.userVote !== -1
        ? next.filter((item) => item._id !== storyId)
        : next;
    });
  }

  function handleUnbookmarked(storyId: string) {
    setSavedPosts((prev) => prev.filter((item) => item._id !== storyId));
  }

  async function handleShareProfile() {
    if (!author) return;
    const outcome = await copyOrSharePost(
      `/user/profile/${author._id}`,
      author.displayAuthorName || author.fullName
    );
    if (outcome === "copied") {
      setShareFeedback("Link copied");
      window.setTimeout(() => setShareFeedback(null), 2000);
    } else if (outcome === "shared") {
      setShareFeedback("Shared");
      window.setTimeout(() => setShareFeedback(null), 2000);
    }
  }

  async function handleShareComment(item: ProfileCommentItem) {
    const outcome = await copyOrSharePost(
      `/blog/${item.blog._id}#comment-${item._id}`,
      `Comment on ${item.blog.title}`
    );
    if (outcome === "copied" || outcome === "shared") {
      setCopiedCommentId(item._id);
      window.setTimeout(() => {
        setCopiedCommentId((curr) => (curr === item._id ? null : curr));
      }, 1800);
    }
  }

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    setAvatarError(null);
    const chosen = event.target.files?.[0] || null;
    if (!chosen) {
      setAvatarFile(null);
      return;
    }
    const prepared = await prepareImageForUpload(chosen, {
      maxDimension: 1024,
      label: "Profile photo",
    });
    if (prepared.error || !prepared.file) {
      setAvatarError(prepared.error || "Please select a valid JPG, PNG, WebP, or GIF image.");
      event.target.value = "";
      return;
    }
    setRemoveAvatar(false);
    setAvatarFile(prepared.file);
  }

  function handleResetAvatar() {
    setAvatarFile(null);
    setAvatarError(null);
    if (avatarInputRef.current) {
      avatarInputRef.current.value = "";
    }
    setRemoveAvatar(true);
    setAvatarPreview("/images/default.png");
  }

  async function handleProfileSubmit(event: FormEvent) {
    event.preventDefault();
    if (profileSaving) return;

    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setProfileError("Please enter a name of at least 2 characters.");
      return;
    }

    setProfileSaving(true);
    setProfileError(null);
    setProfileSuccess(null);

    try {
      const formData = new FormData();
      formData.append("fullName", trimmedName);
      formData.append("bio", bio.trim());
      if (removeAvatar) formData.append("removeProfileImage", "1");
      if (avatarFile) formData.append("profileImage", avatarFile);

      const res = await api.updateProfile(formData);
      setUser(res.user);
      setAvatarFile(null);
      setRemoveAvatar(false);
      setAvatarPreview(res.user.profileImageURL || "/images/default.png");
      const nextPreferred = res.user.preferredAuthorIdentity === "pen" && res.user.penName?.trim();
      const nextAuthorDisplay = nextPreferred
        ? res.user.penName!.trim()
        : res.user.fullName;
      setAuthor((prev) =>
        prev
          ? {
              ...prev,
              fullName: res.user.fullName,
              penName: res.user.penName,
              preferredAuthorIdentity: res.user.preferredAuthorIdentity,
              displayAuthorName: nextAuthorDisplay,
              bio: res.user.bio,
              profileImageURL: res.user.profileImageURL,
            }
          : prev
      );
      setPosts((prev) =>
        prev.map((item) => {
          const itemUsesPen =
            item.authorIdentity === "pen" && Boolean(res.user.penName?.trim());
          const itemDisplay = itemUsesPen
            ? res.user.penName!.trim()
            : res.user.fullName;
          return {
            ...item,
            displayAuthorName: itemDisplay,
            createdBy: item.createdBy
              ? {
                  ...item.createdBy,
                  fullName: res.user.fullName,
                  penName: res.user.penName,
                  preferredAuthorIdentity: res.user.preferredAuthorIdentity,
                  displayAuthorName: itemDisplay,
                  profileImageURL: res.user.profileImageURL,
                  bio: res.user.bio,
                }
              : item.createdBy,
          };
        })
      );
      setProfileSuccess("Your profile was saved.");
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
        setDraftCount((c) => Math.max(0, c - 1));
        setWritingsNotice(`“${updated.title}” is now published.`);
      } else {
        setMyPublished((prev) => prev.filter((p) => p._id !== item._id));
        setMyDrafts((prev) => [
          updated,
          ...prev.filter((p) => p._id !== item._id),
        ]);
        setPosts((prev) => prev.filter((p) => p._id !== item._id));
        setSavedPosts((prev) => prev.filter((p) => p._id !== item._id));
        setUpvotedPosts((prev) => prev.filter((p) => p._id !== item._id));
        setDownvotedPosts((prev) => prev.filter((p) => p._id !== item._id));
        setDraftCount((c) => c + 1);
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
      if (deleteTarget.isDraft) {
        setDraftCount((c) => Math.max(0, c - 1));
      }
      setMyPublished((prev) => prev.filter((p) => p._id !== deleteTarget._id));
      setMyDrafts((prev) => prev.filter((p) => p._id !== deleteTarget._id));
      setPosts((prev) => prev.filter((p) => p._id !== deleteTarget._id));
      setSavedPosts((prev) => prev.filter((p) => p._id !== deleteTarget._id));
      setUpvotedPosts((prev) => prev.filter((p) => p._id !== deleteTarget._id));
      setDownvotedPosts((prev) => prev.filter((p) => p._id !== deleteTarget._id));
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

  const sortedPosts = useMemo(() => {
    const copy = [...posts];
    if (sortMode === "top") {
      return copy.sort((a, b) => (b.score || 0) - (a.score || 0));
    }
    return copy.sort(
      (a, b) =>
        new Date(b.createdAt || 0).getTime() -
        new Date(a.createdAt || 0).getTime()
    );
  }, [posts, sortMode]);

  const overviewItems = useMemo(() => {
    const items: Array<
      | { kind: "post"; sortDate: number; score: number; post: PostSummary }
      | {
          kind: "comment";
          sortDate: number;
          score: number;
          comment: ProfileCommentItem;
        }
    > = [
      ...posts.map((post) => ({
        kind: "post" as const,
        sortDate: new Date(post.createdAt || 0).getTime(),
        score: post.score || 0,
        post,
      })),
      ...comments.map((comment) => ({
        kind: "comment" as const,
        sortDate: new Date(comment.createdAt || 0).getTime(),
        score: 0,
        comment,
      })),
    ];

    if (sortMode === "top") {
      return items.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return b.sortDate - a.sortDate;
      });
    }
    return items.sort((a, b) => b.sortDate - a.sortDate);
  }, [posts, comments, sortMode]);

  if (loading) {
    return (
      <main className="ep-prof-page" id="main-content">
        <div className="ep-prof-shell ep-loading-state">
          Loading writer profile…
        </div>
      </main>
    );
  }

  if (error || !author) {
    return (
      <main className="ep-prof-page" id="main-content">
        <div className="ep-prof-shell ep-state-shell">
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

  const effectiveTab: ProfileTab = isOwner
    ? activeTab
    : activeTab === "posts" || activeTab === "comments" || activeTab === "about"
      ? activeTab
      : "overview";

  const displayName = author.fullName || author.displayAuthorName;
  const handleSubline = author.isEditorialAccount
    ? "Editorial Desk"
    : "Community Writer";
  const totalScore = posts.reduce((sum, item) => sum + (item.score || 0), 0);
  const totalContributions = posts.length + comments.length;
  const accountAge = formatCompactAge(author.createdAt);
  const memberSince = formatMemberSince(author.createdAt);
  const activeThemesCount = new Set(
    posts.map((p) => p.topicSlug || p.topic).filter(Boolean)
  ).size;

  const milestones: string[] = [];
  if (posts.length >= 1) milestones.push("Published Author");
  if (comments.length >= 1) milestones.push("Active Commenter");
  if (activeThemesCount >= 2) milestones.push("Multi-Theme Writer");
  if (totalScore >= 5) milestones.push("Thoughtful Resonance");
  if (savedPosts.length >= 1) milestones.push("Curated Reader");

  const writingsList = writingsSubTab === "drafts" ? myDrafts : myPublished;
  const currentAvatar = user?.profileImageURL || "/images/default.png";
  const hasCustomAvatar =
    (currentAvatar !== "/images/default.png" && !removeAvatar) ||
    Boolean(avatarFile);

  const visibleTabs: Array<{ id: ProfileTab; label: string; mobileOnly?: boolean }> = [
    { id: "overview", label: "Overview" },
    { id: "posts", label: "Posts" },
    { id: "comments", label: "Comments" },
    ...(isOwner
      ? [
          {
            id: "writings" as const,
            label: draftCount > 0 ? `Drafts (${draftCount})` : "Drafts",
          },
          { id: "saved" as const, label: "Saved" },
          { id: "upvoted" as const, label: "Upvoted" },
          { id: "downvoted" as const, label: "Downvoted" },
        ]
      : []),
    { id: "about", label: "About", mobileOnly: true },
  ];

  const isSettingsSubpage =
    effectiveTab === "edit" || effectiveTab === "settings";

  const profileBioText = author.bio?.trim()
    ? author.bio.trim()
    : author.isEditorialAccount
      ? "Thoughts on life, written by people living it. Curated reflections alongside independent community writers."
      : isOwner
        ? "Add a line about what you reflect on."
        : "";

  const profileDetailsCard = (
    <>
      <section className="ep-prof-side-section ep-prof-side-section--about">
        <h2 className="ep-prof-side-heading">About</h2>
        {author.bio?.trim() ? (
          <p className="ep-prof-side-bio">{author.bio.trim()}</p>
        ) : author.isEditorialAccount ? (
          <p className="ep-prof-side-bio">
            Thoughts on life, written by people living it. Curated reflections
            alongside independent community writers.
          </p>
        ) : isOwner ? (
          <p className="ep-prof-side-bio ep-prof-side-bio--muted">
            Add a line about what you reflect on.
          </p>
        ) : null}

        <div className="ep-prof-stats-grid">
          <div className="ep-prof-stat">
            <span className="ep-prof-stat__value">{totalScore}</span>
            <span className="ep-prof-stat__label">Score</span>
          </div>
          <div className="ep-prof-stat">
            <span className="ep-prof-stat__value">{totalContributions}</span>
            <span className="ep-prof-stat__label">Contributions</span>
          </div>
          <div className="ep-prof-stat">
            <span className="ep-prof-stat__value">{accountAge}</span>
            <span className="ep-prof-stat__label">Account Age</span>
          </div>
          <div className="ep-prof-stat">
            <span className="ep-prof-stat__value">{activeThemesCount}</span>
            <span className="ep-prof-stat__label">Active Themes</span>
          </div>
        </div>
      </section>

      {milestones.length > 0 && (
        <section className="ep-prof-side-section">
          <h2 className="ep-prof-side-heading">Milestones</h2>
          <div className="ep-prof-milestones-row">
            <div className="ep-prof-milestone-icons" aria-hidden="true">
              <span className="ep-prof-milestone-badge ep-prof-milestone-badge--a">
                <BookOpen size={14} />
              </span>
              <span className="ep-prof-milestone-badge ep-prof-milestone-badge--b">
                <Sparkles size={14} />
              </span>
              <span className="ep-prof-milestone-badge ep-prof-milestone-badge--c">
                <Award size={14} />
              </span>
            </div>
            <p className="ep-prof-milestones-text">{milestones.join(", ")}</p>
          </div>
          <p className="ep-prof-milestones-count">
            {milestones.length}{" "}
            {milestones.length === 1 ? "milestone" : "milestones"} earned
          </p>
        </section>
      )}

      {isOwner && (
        <section className="ep-prof-side-section">
          <h2 className="ep-prof-side-heading">Settings</h2>

          <div className="ep-prof-settings-list">
            <div className="ep-prof-setting-row">
              <span className="ep-prof-setting-icon" aria-hidden="true">
                <UserCircle2 size={18} />
              </span>
              <div className="ep-prof-setting-copy">
                <span className="ep-prof-setting-title">Profile</span>
                <span className="ep-prof-setting-desc">
                  Photo, display name &amp; bio
                </span>
              </div>
              <button
                type="button"
                className="ep-prof-update-pill"
                onClick={() => setTab("edit")}
              >
                Update
              </button>
            </div>

            <div className="ep-prof-setting-row">
              <span className="ep-prof-setting-icon" aria-hidden="true">
                <FileText size={18} />
              </span>
              <div className="ep-prof-setting-copy">
                <span className="ep-prof-setting-title">
                  Writings &amp; Drafts
                </span>
                <span className="ep-prof-setting-desc">
                  Published essays &amp; drafts
                </span>
              </div>
              <button
                type="button"
                className="ep-prof-update-pill"
                onClick={() => setTab("writings")}
              >
                Update
              </button>
            </div>

            <div className="ep-prof-setting-row">
              <span className="ep-prof-setting-icon" aria-hidden="true">
                <Lock size={17} />
              </span>
              <div className="ep-prof-setting-copy">
                <span className="ep-prof-setting-title">
                  Account &amp; Security
                </span>
                <span className="ep-prof-setting-desc">
                  Password, email &amp; session
                </span>
              </div>
              <button
                type="button"
                className="ep-prof-update-pill"
                onClick={() => setTab("settings")}
              >
                Update
              </button>
            </div>

            {user?.role === "ADMIN" && (
              <div className="ep-prof-setting-row">
                <span className="ep-prof-setting-icon" aria-hidden="true">
                  <Shield size={17} />
                </span>
                <div className="ep-prof-setting-copy">
                  <span className="ep-prof-setting-title">Moderation</span>
                  <span className="ep-prof-setting-desc">
                    Review reported posts &amp; comments
                  </span>
                </div>
                <Link className="ep-prof-update-pill" to="/admin/moderation">
                  Open
                </Link>
              </div>
            )}
          </div>
        </section>
      )}

      <section className="ep-prof-side-section">
        <h2 className="ep-prof-side-heading">Shortcuts</h2>
        <div className="ep-prof-side-links">
          {isOwner ? (
            <>
              <Link className="ep-prof-side-chip" to="/blog/add-new">
                <Plus size={14} aria-hidden="true" />
                <span>Write New Essay</span>
              </Link>
              <button
                type="button"
                className="ep-prof-side-chip"
                onClick={() => void handleSignOut()}
              >
                <span>Sign Out</span>
              </button>
            </>
          ) : (
            <Link className="ep-prof-side-chip" to="/explore">
              <span>Explore All Writings</span>
            </Link>
          )}
        </div>
      </section>
    </>
  );

  return (
    <main className="ep-prof-page" id="main-content">
      <div className="ep-prof-shell">
        <div className="ep-prof-layout">
          <div className="ep-prof-main">
            {/* Avatar Identity Header */}
            <header
              className="ep-prof-hero"
              aria-labelledby="author-profile-heading"
            >
              <div className="ep-prof-mobile-banner" aria-hidden="true" />

              <div className="ep-prof-identity-row">
                <div className="ep-prof-identity-left">
                  <div className="ep-prof-avatar-wrap">
                    <img
                      className="ep-prof-avatar"
                      src={author.profileImageURL || "/images/default.png"}
                      alt={displayName}
                      width={88}
                      height={88}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        if (!e.currentTarget.src.endsWith("/images/default.png")) {
                          e.currentTarget.src = "/images/default.png";
                        }
                      }}
                    />
                  </div>

                  <div className="ep-prof-names">
                    <h1
                      className="ep-prof-display-name"
                      id="author-profile-heading"
                    >
                      {displayName}
                    </h1>
                    <p className="ep-prof-subline">
                      <span>{handleSubline}</span>
                      {memberSince && (
                        <>
                          <span aria-hidden="true">&middot;</span>
                          <span>Joined {memberSince}</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div className="ep-prof-header-actions">
                  {isOwner ? (
                    <>
                      <button
                        type="button"
                        className={`ep-prof-edit-pill ep-prof-mobile-only-inline ${
                          effectiveTab === "edit" ? "is-active" : ""
                        }`}
                        onClick={() => setTab("edit")}
                      >
                        Edit
                      </button>
                      <Link
                        className="ep-prof-create-pill"
                        to="/blog/add-new"
                      >
                        <Plus size={15} aria-hidden="true" />
                        <span>Create</span>
                      </Link>
                      <button
                        type="button"
                        className={`ep-prof-icon-btn ep-prof-desktop-only-inline ${
                          effectiveTab === "edit" ? "is-active" : ""
                        }`}
                        onClick={() => setTab("edit")}
                        title="Edit profile"
                        aria-label="Edit profile"
                      >
                        <Pencil size={16} aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <Link
                      className="ep-prof-create-pill"
                      to="/explore"
                    >
                      <span>Explore</span>
                    </Link>
                  )}

                  <button
                    type="button"
                    className="ep-prof-icon-btn"
                    onClick={() => void handleShareProfile()}
                    title="Share profile"
                    aria-label="Share profile"
                  >
                    <SmoothShareIcon size={16} />
                  </button>

                  {shareFeedback && (
                    <span className="ep-share-feedback" role="status">
                      {shareFeedback}
                    </span>
                  )}
                </div>
              </div>

              {/* Compact Mobile Identity Summary (Bio, Milestones & 4-Col Stats Strip) */}
              <div className="ep-prof-mobile-summary">
                <div className="ep-prof-mobile-name">{displayName}</div>
                <p className="ep-prof-mobile-subline">
                  <span>{handleSubline}</span>
                  {memberSince && (
                    <>
                      <span aria-hidden="true">&middot;</span>
                      <span>Joined {memberSince}</span>
                    </>
                  )}
                </p>

                {profileBioText && (
                  <p
                    className={`ep-prof-mobile-bio${
                      !author.bio?.trim() && !author.isEditorialAccount
                        ? " is-muted"
                        : ""
                    }`}
                  >
                    {profileBioText}
                  </p>
                )}

                {milestones.length > 0 && (
                  <button
                    type="button"
                    className="ep-prof-mobile-milestones"
                    onClick={() => setTab("about")}
                  >
                    <span className="ep-prof-milestone-icons" aria-hidden="true">
                      <span className="ep-prof-milestone-badge ep-prof-milestone-badge--a">
                        <BookOpen size={11} />
                      </span>
                      <span className="ep-prof-milestone-badge ep-prof-milestone-badge--b">
                        <Sparkles size={11} />
                      </span>
                      <span className="ep-prof-milestone-badge ep-prof-milestone-badge--c">
                        <Award size={11} />
                      </span>
                    </span>
                    <span className="ep-prof-mobile-milestones__label">
                      {milestones.length}{" "}
                      {milestones.length === 1 ? "milestone" : "milestones"}
                    </span>
                    <span
                      className="ep-prof-mobile-milestones__chev"
                      aria-hidden="true"
                    >
                      &rsaquo;
                    </span>
                  </button>
                )}

                <div className="ep-prof-mobile-stats" role="list">
                  <div className="ep-prof-mobile-stat" role="listitem">
                    <span className="ep-prof-mobile-stat__value">
                      {totalScore}
                    </span>
                    <span className="ep-prof-mobile-stat__label">Score</span>
                  </div>
                  <div className="ep-prof-mobile-stat" role="listitem">
                    <span className="ep-prof-mobile-stat__value">
                      {totalContributions}
                    </span>
                    <span className="ep-prof-mobile-stat__label">
                      Contributions
                    </span>
                  </div>
                  <div className="ep-prof-mobile-stat" role="listitem">
                    <span className="ep-prof-mobile-stat__value">
                      {accountAge}
                    </span>
                    <span className="ep-prof-mobile-stat__label">
                      Account Age
                    </span>
                  </div>
                  <div className="ep-prof-mobile-stat" role="listitem">
                    <span className="ep-prof-mobile-stat__value">
                      {activeThemesCount}
                    </span>
                    <span className="ep-prof-mobile-stat__label">Themes</span>
                  </div>
                </div>
              </div>
            </header>

            {/* Navigation Tabs Strip */}
            <nav className="ep-prof-tabs" aria-label="Profile sections">
              {visibleTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`ep-prof-tab${
                    tab.mobileOnly ? " ep-prof-tab--mobile-only" : ""
                  }${effectiveTab === tab.id ? " is-active" : ""}`}
                  onClick={() => setTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </nav>

            {/* Back link when viewing Edit Profile or Account Settings */}
            {isSettingsSubpage && (
              <div className="ep-prof-subpage-bar">
                <button
                  type="button"
                  className="ep-prof-back-pill"
                  onClick={() => setTab("overview")}
                >
                  <span>&larr; Back to Overview</span>
                </button>
                <span className="ep-prof-subpage-title">
                  {effectiveTab === "edit"
                    ? "Edit Profile"
                    : "Account & Security"}
                </span>
              </div>
            )}

            {/* Filter / Sort Row on Feed Tabs */}
            {(effectiveTab === "overview" || effectiveTab === "posts") && (
              <div className="ep-prof-filter-row">
                <EditorialSelect<SortMode>
                  ariaLabel="Sort activity"
                  value={sortMode}
                  onChange={setSortMode}
                  variant="pill"
                  leadingIcon={<SlidersHorizontal size={14} />}
                  options={[
                    { value: "newest", label: "Newest" },
                    { value: "top", label: "Top voted" },
                  ]}
                />
              </div>
            )}

            {/* OVERVIEW TAB */}
            {effectiveTab === "overview" && (
              <div className="ep-prof-feed">
                {overviewItems.length > 0 ? (
                  overviewItems.map((entry) =>
                    entry.kind === "post" ? (
                      <FeedEntryCard
                        key={`post-${entry.post._id}`}
                        story={entry.post}
                        showAuthor={false}
                        onStoryUpdated={updateStoryInLists}
                      />
                    ) : (
                      <article
                        className="ep-prof-comment-row"
                        key={`comment-${entry.comment._id}`}
                      >
                        <div className="ep-prof-comment-row__context">
                          {entry.comment.blog.topic &&
                            entry.comment.blog.topicSlug && (
                              <>
                                <Link
                                  className="story-topic-link"
                                  data-topic-tone={getTopicToneKey(
                                    entry.comment.blog.topicSlug
                                  )}
                                  to={`/explore?topic=${encodeURIComponent(
                                    entry.comment.blog.topicSlug
                                  )}`}
                                >
                                  {entry.comment.blog.topic}
                                </Link>
                                <span aria-hidden="true">&middot;</span>
                              </>
                            )}
                          <Link
                            className="ep-prof-comment-row__post-title"
                            to={`/blog/${entry.comment.blog._id}#comment-${entry.comment._id}`}
                          >
                            {entry.comment.blog.title}
                          </Link>
                        </div>

                        <p className="ep-prof-comment-row__meta">
                          <strong>{displayName}</strong>{" "}
                          {entry.comment.parentCommentId
                            ? "replied"
                            : "commented"}{" "}
                          {formatRelativeActivityTime(entry.comment.createdAt)}
                        </p>

                        <p className="ep-prof-comment-row__body">
                          {entry.comment.content}
                        </p>

                        <div className="ep-prof-comment-row__actions">
                          <Link
                            className="ep-comment-action"
                            to={`/blog/${entry.comment.blog._id}#comment-${entry.comment._id}`}
                          >
                            <SmoothCommentIcon size={15} />
                            <span>View thread</span>
                          </Link>
                          <button
                            type="button"
                            className="ep-comment-action"
                            onClick={() =>
                              void handleShareComment(entry.comment)
                            }
                          >
                            <SmoothShareIcon size={15} />
                            <span>
                              {copiedCommentId === entry.comment._id
                                ? "Copied"
                                : "Share"}
                            </span>
                          </button>
                        </div>
                      </article>
                    )
                  )
                ) : (
                  <div className="empty-state">
                    <h3 className="empty-state__title">No activity yet</h3>
                    <p className="empty-state__description">
                      {displayName} hasn&rsquo;t published an essay or joined a
                      conversation yet.
                    </p>
                    {isOwner && (
                      <div className="empty-state__actions">
                        <Link
                          className="btn-editorial btn-editorial-primary"
                          to="/blog/add-new"
                        >
                          Write your first essay
                        </Link>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* POSTS TAB */}
            {effectiveTab === "posts" && (
              <div className="ep-prof-feed">
                {sortedPosts.length > 0 ? (
                  sortedPosts.map((story) => (
                    <FeedEntryCard
                      key={story._id}
                      story={story}
                      showAuthor={false}
                      onStoryUpdated={updateStoryInLists}
                    />
                  ))
                ) : (
                  <div className="empty-state">
                    <h3 className="empty-state__title">
                      No published writings yet
                    </h3>
                    <p className="empty-state__description">
                      {displayName} has not published any essays yet.
                    </p>
                    {isOwner && (
                      <div className="empty-state__actions">
                        <Link
                          className="btn-editorial btn-editorial-primary"
                          to="/blog/add-new"
                        >
                          Start Writing
                        </Link>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* COMMENTS TAB */}
            {effectiveTab === "comments" && (
              <div className="ep-prof-feed">
                {comments.length > 0 ? (
                  comments.map((item) => (
                    <article className="ep-prof-comment-row" key={item._id}>
                      <div className="ep-prof-comment-row__context">
                        {item.blog.topic && item.blog.topicSlug && (
                          <>
                            <Link
                              className="story-topic-link"
                              data-topic-tone={getTopicToneKey(
                                item.blog.topicSlug
                              )}
                              to={`/explore?topic=${encodeURIComponent(
                                item.blog.topicSlug
                              )}`}
                            >
                              {item.blog.topic}
                            </Link>
                            <span aria-hidden="true">&middot;</span>
                          </>
                        )}
                        <Link
                          className="ep-prof-comment-row__post-title"
                          to={`/blog/${item.blog._id}#comment-${item._id}`}
                        >
                          {item.blog.title}
                        </Link>
                      </div>

                      <p className="ep-prof-comment-row__meta">
                        <strong>{displayName}</strong>{" "}
                        {item.parentCommentId ? "replied" : "commented"}{" "}
                        {formatRelativeActivityTime(item.createdAt)}
                      </p>

                      <p className="ep-prof-comment-row__body">
                        {item.content}
                      </p>

                      <div className="ep-prof-comment-row__actions">
                        <Link
                          className="ep-comment-action"
                          to={`/blog/${item.blog._id}#comment-${item._id}`}
                        >
                          <SmoothCommentIcon size={15} />
                          <span>View thread</span>
                        </Link>
                        <button
                          type="button"
                          className="ep-comment-action"
                          onClick={() => void handleShareComment(item)}
                        >
                          <SmoothShareIcon size={15} />
                          <span>
                            {copiedCommentId === item._id ? "Copied" : "Share"}
                          </span>
                        </button>
                      </div>
                    </article>
                  ))
                ) : (
                  <div className="empty-state">
                    <h3 className="empty-state__title">No comments yet</h3>
                    <p className="empty-state__description">
                      Comments and replies shared on writings will appear here.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* DRAFTS & WRITINGS MANAGER TAB */}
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

                <div className="ep-prof-writings-bar">
                  <div className="ep-sort-tabs" role="tablist">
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
                  </div>
                  <Link
                    className="ep-pill-btn ep-pill-btn--primary"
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
                      const readTime =
                        item.readTime || estimateReadingTime(item.body);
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
                              className="ep-pill-btn ep-pill-btn--ghost"
                              to={`/blog/${item._id}/edit`}
                            >
                              Edit
                            </Link>
                            {item.isDraft ? (
                              hasBody && (
                                <button
                                  type="button"
                                  className="ep-pill-btn ep-pill-btn--primary"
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
                                className="ep-pill-btn ep-pill-btn--ghost"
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
                              className="ep-pill-btn ep-pill-btn--danger-ghost"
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
                      Open your notebook to write a new reflection or save a
                      draft.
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

            {/* SAVED TAB */}
            {effectiveTab === "saved" && isOwner && (
              <div className="ep-prof-feed">
                {savedPosts.length > 0 ? (
                  savedPosts.map((story) => (
                    <FeedEntryCard
                      key={story._id}
                      story={story}
                      showAuthor
                      onStoryUpdated={updateStoryInLists}
                      onUnbookmarked={handleUnbookmarked}
                    />
                  ))
                ) : (
                  <div className="empty-state">
                    <h3 className="empty-state__title">
                      No saved writings yet
                    </h3>
                    <p className="empty-state__description">
                      Bookmark essays you want to revisit and they will stay
                      collected here.
                    </p>
                    <div className="empty-state__actions">
                      <Link
                        className="btn-editorial btn-editorial-secondary"
                        to="/explore"
                      >
                        Explore Writings
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* UPVOTED TAB */}
            {effectiveTab === "upvoted" && isOwner && (
              <div className="ep-prof-feed">
                {upvotedPosts.length > 0 ? (
                  upvotedPosts.map((story) => (
                    <FeedEntryCard
                      key={story._id}
                      story={story}
                      showAuthor
                      onStoryUpdated={updateStoryInLists}
                    />
                  ))
                ) : (
                  <div className="empty-state">
                    <h3 className="empty-state__title">No upvoted posts yet</h3>
                    <p className="empty-state__description">
                      Writings you upvote will appear here.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* DOWNVOTED TAB */}
            {effectiveTab === "downvoted" && isOwner && (
              <div className="ep-prof-feed">
                {downvotedPosts.length > 0 ? (
                  downvotedPosts.map((story) => (
                    <FeedEntryCard
                      key={story._id}
                      story={story}
                      showAuthor
                      onStoryUpdated={updateStoryInLists}
                    />
                  ))
                ) : (
                  <div className="empty-state">
                    <h3 className="empty-state__title">
                      No downvoted posts yet
                    </h3>
                    <p className="empty-state__description">
                      Writings you downvote will appear here.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* MOBILE ABOUT TAB */}
            {effectiveTab === "about" && (
              <div className="ep-prof-about-tab">{profileDetailsCard}</div>
            )}

            {/* EDIT PROFILE VIEW */}
            {effectiveTab === "edit" && isOwner && (
              <div className="ep-edit-wrap">
                {profileSuccess && (
                  <div className="ep-edit-alert-stack">
                    <div
                      className="editorial-alert editorial-alert--success"
                      role="status"
                    >
                      {profileSuccess}
                    </div>
                  </div>
                )}
                {profileError && (
                  <div className="ep-edit-alert-stack">
                    <div
                      className="editorial-alert editorial-alert--danger"
                      role="alert"
                    >
                      {profileError}
                    </div>
                  </div>
                )}

                <form
                  className="ep-edit-card"
                  onSubmit={(e) => void handleProfileSubmit(e)}
                  noValidate
                >
                  <div className="ep-edit-avatar-row">
                    <div className="ep-edit-avatar-preview">
                      <img
                        className="ep-edit-avatar-img"
                        src={
                          removeAvatar ? "/images/default.png" : avatarPreview
                        }
                        alt={fullName || "Author"}
                        width={80}
                        height={80}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          if (!e.currentTarget.src.endsWith("/images/default.png")) {
                            e.currentTarget.src = "/images/default.png";
                          }
                        }}
                      />
                    </div>

                    <div className="ep-edit-avatar-meta">
                      <span className="ep-edit-label">Profile Photo</span>
                      <div className="ep-edit-avatar-buttons">
                        <input
                          ref={avatarInputRef}
                          type="file"
                          id="hubProfileImage"
                          className="ep-sr-only"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          onChange={handleAvatarChange}
                        />
                        <label
                          htmlFor="hubProfileImage"
                          className="ep-edit-upload-btn"
                        >
                          <Camera size={15} aria-hidden="true" />
                          <span>
                            {avatarFile ? "Choose another photo" : "Change photo"}
                          </span>
                        </label>
                        {hasCustomAvatar && (
                          <button
                            type="button"
                            className="ep-edit-reset-btn"
                            onClick={handleResetAvatar}
                          >
                            <RotateCcw size={14} aria-hidden="true" />
                            <span>Reset</span>
                          </button>
                        )}
                      </div>
                      <p className="ep-edit-hint">
                        JPG, PNG, WebP, or GIF up to 4 MB. Large photos are optimized automatically.
                      </p>
                      {avatarError && (
                        <p className="studio-field__error" role="alert">
                          {avatarError}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="ep-edit-fields">
                    <div className="ep-edit-field">
                      <label htmlFor="hubFullName" className="ep-edit-label">
                        Display Name
                      </label>
                      <input
                        type="text"
                        id="hubFullName"
                        className="ep-edit-input"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        maxLength={100}
                        placeholder="Your name"
                        required
                      />
                      <p className="ep-edit-hint">
                        Shown on your profile, essays, and comments.
                      </p>
                    </div>

                    <div className="ep-edit-field">
                      <div className="ep-edit-field-head">
                        <label htmlFor="hubBio" className="ep-edit-label">
                          Short Bio
                        </label>
                        <span className="ep-edit-counter">
                          {bio.length} / 240
                        </span>
                      </div>
                      <textarea
                        id="hubBio"
                        rows={4}
                        maxLength={240}
                        className="ep-edit-textarea"
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="A line or two about what you reflect on (optional)"
                      />
                    </div>
                  </div>

                  <div className="ep-edit-footer">
                    <button
                      type="button"
                      className="ep-pill-btn ep-pill-btn--ghost"
                      onClick={() => setTab("overview")}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="ep-pill-btn ep-pill-btn--primary ep-pill-btn--lg"
                      disabled={profileSaving}
                    >
                      {profileSaving ? "Saving…" : "Save Profile"}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* ACCOUNT SETTINGS VIEW */}
            {effectiveTab === "settings" && isOwner && (
              <div className="ep-settings-grid">
                <section
                  className="ep-settings-card"
                  aria-label="Change password"
                >
                  <div className="ep-settings-card__head">
                    <span
                      className="ep-settings-card__icon"
                      aria-hidden="true"
                    >
                      <Lock size={18} />
                    </span>
                    <div className="ep-settings-card__heading-group">
                      <h2 className="ep-settings-card__title">
                        Update Password
                      </h2>
                      <p className="ep-settings-card__desc">
                        Signed in with private email{" "}
                        <strong>{user?.email || "Account"}</strong>.
                      </p>
                    </div>
                  </div>

                  {user?.authProvider === "google" ? (
                    <div className="editorial-alert" role="status">
                      Your account signs in with Google, so no separate password
                      is needed.
                    </div>
                  ) : (
                    <>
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

                      <form
                        className="ep-settings-form"
                        onSubmit={(e) => void handlePasswordSubmit(e)}
                        noValidate
                      >
                        <div className="ep-edit-fields">
                          <div className="ep-edit-field">
                            <label
                              htmlFor="currentPassword"
                              className="ep-edit-label"
                            >
                              Current Password
                            </label>
                            <PasswordInput
                              id="currentPassword"
                              className="ep-edit-input"
                              value={currentPassword}
                              onChange={(e) => setCurrentPassword(e.target.value)}
                              autoComplete="current-password"
                              placeholder="Enter your current password"
                              required
                            />
                          </div>

                          <div className="ep-settings-password-pair">
                            <div className="ep-edit-field">
                              <label htmlFor="newPassword" className="ep-edit-label">
                                New Password
                              </label>
                              <PasswordInput
                                id="newPassword"
                                className="ep-edit-input"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                minLength={8}
                                autoComplete="new-password"
                                placeholder="At least 8 characters"
                                required
                              />
                            </div>

                            <div className="ep-edit-field">
                              <label
                                htmlFor="confirmPassword"
                                className="ep-edit-label"
                              >
                                Confirm New Password
                              </label>
                              <PasswordInput
                                id="confirmPassword"
                                className="ep-edit-input"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                minLength={8}
                                autoComplete="new-password"
                                placeholder="Re-enter new password"
                                required
                              />
                            </div>
                          </div>
                        </div>

                        <div className="ep-edit-footer">
                          <button
                            type="submit"
                            className="ep-pill-btn ep-pill-btn--primary ep-pill-btn--lg"
                            disabled={passwordSaving}
                          >
                            {passwordSaving ? "Updating…" : "Update Password"}
                          </button>
                        </div>
                      </form>
                    </>
                  )}
                </section>

                <section
                  className="ep-settings-card"
                  aria-label="Account actions"
                >
                  <div className="ep-settings-card__head">
                    <span
                      className="ep-settings-card__icon"
                      aria-hidden="true"
                    >
                      <Shield size={18} />
                    </span>
                    <div className="ep-settings-card__heading-group">
                      <h2 className="ep-settings-card__title">
                        Account &amp; Session
                      </h2>
                      <p className="ep-settings-card__desc">
                        Jump straight to your reading list, notebook, or manage
                        your active sign-in session.
                      </p>
                    </div>
                  </div>

                  <div className="ep-settings-shortcuts">
                    <Link className="ep-settings-shortcut" to="/user/bookmarks">
                      <Bookmark size={15} aria-hidden="true" />
                      <span>Saved Writings</span>
                    </Link>
                    <Link className="ep-settings-shortcut" to="/blog/add-new">
                      <PenLine size={15} aria-hidden="true" />
                      <span>Open Notebook</span>
                    </Link>
                    {user?.role === "ADMIN" && (
                      <Link
                        className="ep-settings-shortcut"
                        to="/admin/moderation"
                      >
                        <Shield size={15} aria-hidden="true" />
                        <span>Moderation Queue</span>
                      </Link>
                    )}
                  </div>

                  <div className="ep-settings-card__footer">
                    <span className="ep-edit-hint">
                      Sign out on this browser when you&rsquo;re finished.
                    </span>
                    <button
                      type="button"
                      className="ep-pill-btn ep-pill-btn--danger-ghost"
                      onClick={() => void handleSignOut()}
                    >
                      <LogOut size={15} aria-hidden="true" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </section>
              </div>
            )}
          </div>

          {/* RIGHT SIDEBAR CARD */}
          <aside className="ep-prof-sidebar" aria-label="Profile details">
            <div className="ep-prof-sidebar-card">{profileDetailsCard}</div>
          </aside>
        </div>
      </div>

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
