import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { ConfirmDialog } from "../components/Modals";
import { useAuth } from "../context/AuthContext";
import {
  CANONICAL_THEMES,
  formatLongDate,
  getTopicToneKey,
  getWordAndParagraphMetrics,
  parseProseBlocks,
  resolveCanonicalThemeSlug,
} from "../utils/editorial";

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function WritePage() {
  const { id } = useParams<{ id?: string }>();
  const isEdit = Boolean(id);
  const { user } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<"write" | "preview">("write");
  const [loadingPost, setLoadingPost] = useState(isEdit);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [topicSlug, setTopicSlug] = useState("");
  const [authorIdentity, setAuthorIdentity] = useState<"real" | "pen">(
    user?.preferredAuthorIdentity === "pen" && user?.penName ? "pen" : "real"
  );
  const [currentStatus, setCurrentStatus] = useState<"draft" | "published">(
    "published"
  );

  const [existingCoverUrl, setExistingCoverUrl] = useState("");
  const [coverImageAlt, setCoverImageAlt] = useState("");
  const [removeExistingCover, setRemoveExistingCover] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [coverError, setCoverError] = useState<string | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [bodyError, setBodyError] = useState<string | null>(null);
  const [topicError, setTopicError] = useState<string | null>(null);
  const [submittingIntent, setSubmittingIntent] = useState<
    "draft" | "published" | "delete" | null
  >(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const hasPenName = Boolean(user?.penName && user.penName.trim());

  useEffect(() => {
    if (!isEdit && user) {
      setAuthorIdentity(
        user.preferredAuthorIdentity === "pen" && user.penName?.trim()
          ? "pen"
          : "real"
      );
    }
  }, [isEdit, user]);

  useEffect(() => {
    if (!id) {
      setLoadingPost(false);
      return;
    }
    let active = true;
    setLoadingPost(true);
    api
      .getPost(id)
      .then((res) => {
        if (!active) return;
        if (!res.isOwner) {
          setFormError("You can only edit your own writings.");
          return;
        }
        setTitle(res.post.title || "");
        setBody(res.post.body || "");
        const resolvedSlug = res.post.topicSlug || res.post.topic
          ? resolveCanonicalThemeSlug(res.post.topicSlug || res.post.topic)
          : "";
        setTopicSlug(resolvedSlug);
        setAuthorIdentity(res.post.authorIdentity === "pen" ? "pen" : "real");
        setCurrentStatus(res.post.isDraft ? "draft" : "published");
        setExistingCoverUrl(res.post.coverImageURL || "");
        setCoverImageAlt(res.post.coverImageAlt || "");
        setRemoveExistingCover(false);
      })
      .catch((err) => {
        if (!active) return;
        setFormError(
          err instanceof ApiError
            ? err.message
            : "Unable to load this writing for editing."
        );
      })
      .finally(() => {
        if (active) setLoadingPost(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    return () => {
      if (previewObjectUrl) {
        URL.revokeObjectURL(previewObjectUrl);
      }
    };
  }, [previewObjectUrl]);

  function handleFileSelection(file: File | null) {
    setCoverError(null);
    if (!file) return;

    if (!ALLOWED_MIME.has(file.type)) {
      setCoverError("Please select a valid JPG, PNG, WebP, or GIF image.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setCoverError("Cover image must be 8 MB or smaller.");
      return;
    }

    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
    }
    setSelectedFile(file);
    setPreviewObjectUrl(URL.createObjectURL(file));
    setRemoveExistingCover(false);
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] || null;
    handleFileSelection(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0] || null;
    handleFileSelection(file);
  }

  function handleRemoveCover() {
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      setPreviewObjectUrl(null);
    }
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    setRemoveExistingCover(true);
    setExistingCoverUrl("");
    setCoverImageAlt("");
    setCoverError(null);
  }

  async function handleSubmit(intent: "draft" | "published") {
    if (submittingIntent) return;
    setFormError(null);
    setTitleError(null);
    setBodyError(null);
    setTopicError(null);

    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();

    if (!trimmedTitle) {
      setTitleError(
        intent === "draft"
          ? "Give your draft a title before saving."
          : "Please enter a title before publishing."
      );
      setMode("write");
      return;
    }

    if (trimmedTitle.length > 200) {
      setTitleError("Title must be 200 characters or fewer.");
      setMode("write");
      return;
    }

    if (intent === "published" && !trimmedBody) {
      setBodyError(
        "Write a few thoughts in the body before publishing, or save this as a draft."
      );
      setMode("write");
      return;
    }

    if (intent === "published" && !topicSlug) {
      setTopicError("Please choose one of the six themes before publishing.");
      setMode("write");
      return;
    }

    if (authorIdentity === "pen" && !hasPenName) {
      setFormError(
        "Add a pen name in your profile settings before publishing under a pen name."
      );
      setMode("write");
      return;
    }

    setSubmittingIntent(intent);
    try {
      const formData = new FormData();
      formData.set("title", trimmedTitle);
      formData.set("body", body);
      formData.set("topic", topicSlug);
      formData.set("authorIdentity", authorIdentity);
      formData.set("coverImageAlt", coverImageAlt.trim());
      formData.set("status", intent);
      formData.set("intent", intent);
      if (removeExistingCover && !selectedFile) {
        formData.set("removeCoverImage", "1");
      }
      if (selectedFile) {
        formData.set("coverImage", selectedFile);
      }

      const res =
        isEdit && id
          ? await api.updatePost(id, formData)
          : await api.createPost(formData);

      if (intent === "draft") {
        navigate("/user/dashboard?tab=drafts&saved=draft");
      } else {
        navigate(`/blog/${res.post._id}`);
      }
    } catch (err) {
      setFormError(
        err instanceof ApiError
          ? err.message
          : "Unable to save your writing right now."
      );
    } finally {
      setSubmittingIntent(null);
    }
  }

  async function handleConfirmDelete() {
    if (!id || submittingIntent) return;
    setSubmittingIntent("delete");
    setFormError(null);
    try {
      await api.deletePost(id);
      setConfirmDeleteOpen(false);
      navigate("/user/dashboard");
    } catch (err) {
      setFormError(
        err instanceof ApiError
          ? err.message
          : "Unable to delete this writing right now."
      );
      setConfirmDeleteOpen(false);
    } finally {
      setSubmittingIntent(null);
    }
  }

  const metrics = getWordAndParagraphMetrics(body);
  const activeCoverPreview = previewObjectUrl || existingCoverUrl;
  const isCurrentlyPublished = isEdit && currentStatus !== "draft";
  const pageHeading = isEdit
    ? isCurrentlyPublished
      ? "Edit Writing"
      : "Continue Draft"
    : "Write";
  const publishLabel = isCurrentlyPublished ? "Save Changes" : "Publish";
  const draftLabel = isCurrentlyPublished ? "Move to Draft" : "Save Draft";
  const backHref = isEdit ? "/user/dashboard" : "/explore";
  const backLabel = isEdit ? "Back to My Writings" : "Back to Explore";
  const selectedTheme =
    CANONICAL_THEMES.find((item) => item.slug === topicSlug) || null;
  const displayAuthorName =
    authorIdentity === "pen" && hasPenName
      ? user?.penName || "Everyday Philosophy Writer"
      : user?.fullName || "Everyday Philosophy Writer";
  const authorAvatar = user?.profileImageURL || "/images/default.png";
  const previewBlocks = parseProseBlocks(body);

  if (loadingPost) {
    return (
      <main className="studio-main">
        <div className="page-container ep-loading-state">
          Opening your notebook…
        </div>
      </main>
    );
  }

  return (
    <main className="studio-main" id="main-content">
      <header className="studio-header">
        <div className="page-container page-container--prose">
          <Link className="article-back-link" to={backHref}>
            <span className="article-back-link__arrow" aria-hidden="true">
              &larr;
            </span>
            {backLabel}
          </Link>

          <div className="studio-header__row">
            <div className="studio-header__intro">
              <h1 className="studio-header__title">{pageHeading}</h1>
              <p className="studio-header__subtitle">
                A quiet, distraction-free page for reflections, observations,
                and questions worth sitting with.
              </p>
            </div>

            <div className="studio-header__controls">
              <div
                className="studio-mode-tabs"
                role="tablist"
                aria-label="Editor view mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "write"}
                  className={`studio-mode-tab ${
                    mode === "write" ? "is-active" : ""
                  }`}
                  onClick={() => setMode("write")}
                >
                  Write
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "preview"}
                  className={`studio-mode-tab ${
                    mode === "preview" ? "is-active" : ""
                  }`}
                  onClick={() => setMode("preview")}
                >
                  Preview
                </button>
              </div>

              <button
                type="button"
                className="btn-editorial btn-editorial-secondary"
                disabled={Boolean(submittingIntent)}
                onClick={() => void handleSubmit("draft")}
              >
                {submittingIntent === "draft" ? "Saving…" : draftLabel}
              </button>

              <button
                type="button"
                className="btn-editorial btn-editorial-primary"
                disabled={Boolean(submittingIntent)}
                onClick={() => void handleSubmit("published")}
              >
                {submittingIntent === "published"
                  ? isCurrentlyPublished
                    ? "Saving…"
                    : "Publishing…"
                  : publishLabel}
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="studio-workspace">
        <div className="page-container page-container--prose">
          {formError && (
            <div
              className="editorial-alert editorial-alert--danger studio-status-alert"
              role="alert"
            >
              {formError}
            </div>
          )}

          {mode === "write" ? (
            <section className="studio-panel" aria-label="Writing editor">
              <div className="studio-field">
                <div className="studio-field__header">
                  <label htmlFor="title" className="editorial-label">
                    Title
                  </label>
                  <span className="studio-field__counter">
                    {title.length} / 200 characters
                  </span>
                </div>
                <input
                  type="text"
                  id="title"
                  className="studio-title-input"
                  value={title}
                  maxLength={200}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (titleError) setTitleError(null);
                  }}
                  placeholder="Begin with a title or question"
                  autoComplete="off"
                />
                <p className="editorial-help">
                  A clear headline or simple question that opens your
                  reflection.
                </p>
                {titleError && (
                  <p className="studio-field__error" role="alert">
                    {titleError}
                  </p>
                )}
              </div>

              <div className="studio-field">
                <div className="studio-field__header">
                  <label htmlFor="body" className="editorial-label">
                    Writing
                  </label>
                  <span className="studio-field__counter">
                    Use ## for subheadings &middot; &gt; for pullquotes
                  </span>
                </div>

                <div className="studio-editor-surface notebook-surface">
                  <textarea
                    id="body"
                    rows={14}
                    className="studio-body-textarea notebook-textarea"
                    value={body}
                    onChange={(e) => {
                      setBody(e.target.value);
                      if (bodyError) setBodyError(null);
                    }}
                    placeholder="Write what you have been noticing, questioning, or living through..."
                  />
                  <div className="studio-metrics-bar" aria-live="polite">
                    <div className="studio-metrics-bar__stats">
                      <span>
                        {metrics.words} {metrics.words === 1 ? "word" : "words"}
                      </span>
                      <span className="story-meta__sep" aria-hidden="true">
                        &middot;
                      </span>
                      <span>
                        {metrics.paragraphs}{" "}
                        {metrics.paragraphs === 1 ? "paragraph" : "paragraphs"}
                      </span>
                      <span className="story-meta__sep" aria-hidden="true">
                        &middot;
                      </span>
                      <span>{metrics.minutes} min read</span>
                    </div>
                    <span>Save a private draft anytime</span>
                  </div>
                </div>
                {bodyError && (
                  <p className="studio-field__error" role="alert">
                    {bodyError}
                  </p>
                )}
              </div>

              <div className="studio-field">
                <div className="studio-field__header">
                  <span className="editorial-label">Theme</span>
                  <span className="studio-field__counter">
                    Select one core theme
                  </span>
                </div>

                <div
                  className="ep-theme-picker-grid"
                  role="radiogroup"
                  aria-label="Select writing theme"
                >
                  {CANONICAL_THEMES.map((themeItem) => {
                    const selected = topicSlug === themeItem.slug;
                    return (
                      <button
                        key={themeItem.slug}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        data-topic-tone={getTopicToneKey(themeItem.slug)}
                        className={`ep-theme-picker-btn ${
                          selected ? "is-selected" : ""
                        }`}
                        onClick={() => {
                          setTopicSlug(themeItem.slug);
                          if (topicError) setTopicError(null);
                        }}
                      >
                        <span className="ep-theme-picker-btn__title">
                          {themeItem.label}
                        </span>
                        <span className="ep-theme-picker-btn__desc">
                          {themeItem.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {topicError && (
                  <p className="studio-field__error" role="alert">
                    {topicError}
                  </p>
                )}
              </div>

              <div className="studio-field studio-field--compact">
                <div className="studio-field__header">
                  <span className="editorial-label">Publish Identity</span>
                  {user && (
                    <Link
                      className="editorial-link--muted"
                      to={`/user/profile/${user._id}?tab=edit`}
                    >
                      Manage pen name
                    </Link>
                  )}
                </div>

                <div
                  className="ep-identity-toggle"
                  role="radiogroup"
                  aria-label="Author byline identity"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={authorIdentity === "real"}
                    className={`ep-identity-option ${
                      authorIdentity === "real" ? "is-selected" : ""
                    }`}
                    onClick={() => setAuthorIdentity("real")}
                  >
                    <span className="ep-identity-option__label">Real Name</span>
                    <span className="ep-identity-option__name">
                      {user?.fullName || "Your name"}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={authorIdentity === "pen"}
                    disabled={!hasPenName}
                    className={`ep-identity-option ${
                      authorIdentity === "pen" ? "is-selected" : ""
                    }`}
                    onClick={() => {
                      if (hasPenName) setAuthorIdentity("pen");
                    }}
                  >
                    <span className="ep-identity-option__label">Pen Name</span>
                    <span className="ep-identity-option__name">
                      {hasPenName ? user?.penName : "No pen name set"}
                    </span>
                  </button>
                </div>

                {!hasPenName && user && (
                  <p className="editorial-help">
                    Want to write under a pen name?{" "}
                    <Link to={`/user/profile/${user._id}?tab=edit`}>
                      Set your pen name in Profile Settings
                    </Link>
                    .
                  </p>
                )}
              </div>

              <div className="studio-field">
                <div className="studio-field__header">
                  <label htmlFor="coverImage" className="editorial-label">
                    Optional Image
                  </label>
                  <span className="studio-field__counter">
                    Optional &middot; Text-only posts are encouraged
                  </span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  id="coverImage"
                  className="studio-file-input"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleFileChange}
                />

                {!activeCoverPreview ? (
                  <div
                    className="studio-dropzone"
                    role="button"
                    tabIndex={0}
                    aria-label="Upload optional image"
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={handleDrop}
                  >
                    <p className="studio-dropzone__title">
                      Attach an optional image
                    </p>
                    <p className="studio-dropzone__hint">
                      Your writing stands on its own without an image. Add one
                      only if a photo or illustration belongs to the piece (JPG,
                      PNG, WebP, GIF up to 8 MB).
                    </p>
                  </div>
                ) : (
                  <div className="studio-cover-preview">
                    <div className="studio-cover-preview__media">
                      <img
                        className="studio-cover-preview__img"
                        src={activeCoverPreview}
                        alt={coverImageAlt || "Selected image preview"}
                      />
                    </div>
                    <div className="studio-cover-preview__bar">
                      <div className="studio-cover-preview__info">
                        <span className="studio-cover-preview__name">
                          {selectedFile
                            ? selectedFile.name
                            : "Current attached image"}
                        </span>
                        {selectedFile && (
                          <span className="studio-cover-preview__size">
                            {formatBytes(selectedFile.size)}
                          </span>
                        )}
                      </div>
                      <div className="studio-cover-preview__actions">
                        <button
                          type="button"
                          className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                          onClick={() => fileInputRef.current?.click()}
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          className="btn-editorial btn-editorial-ghost btn-editorial-sm"
                          onClick={handleRemoveCover}
                        >
                          Remove
                        </button>
                      </div>
                    </div>

                    <div
                      className="editorial-form-group"
                      style={{ padding: "0 1rem 1rem", marginBottom: 0 }}
                    >
                      <label htmlFor="coverImageAlt" className="editorial-label">
                        Image description / caption (optional)
                      </label>
                      <input
                        id="coverImageAlt"
                        type="text"
                        className="editorial-input"
                        maxLength={220}
                        value={coverImageAlt}
                        onChange={(e) => setCoverImageAlt(e.target.value)}
                        placeholder="Describe the image for readers and screen readers"
                      />
                    </div>
                  </div>
                )}

                {coverError && (
                  <p className="studio-field__error" role="alert">
                    {coverError}
                  </p>
                )}
              </div>
            </section>
          ) : (
            <section className="studio-panel" aria-label="Writing preview">
              <div className="studio-preview-banner">
                <span>
                  Reading preview &mdash; save as a draft or publish whenever
                  you are ready.
                </span>
                <button
                  type="button"
                  className="btn-editorial btn-editorial-ghost btn-editorial-sm"
                  onClick={() => setMode("write")}
                >
                  Return to notebook
                </button>
              </div>

              <article
                className="studio-preview-card"
                aria-label="Writing preview"
              >
                {selectedTheme && (
                  <p className="article-topic-kicker">
                    <span
                      className="story-topic-link"
                      data-topic-tone={getTopicToneKey(selectedTheme.slug)}
                    >
                      {selectedTheme.label}
                    </span>
                  </p>
                )}

                <h2
                  className={`studio-preview__title ${
                    title.trim() ? "" : "is-placeholder"
                  }`}
                >
                  {title.trim() || "Untitled writing"}
                </h2>

                <div className="studio-preview__byline">
                  <div className="article-author">
                    <img
                      className="article-author__avatar"
                      src={authorAvatar}
                      alt={displayAuthorName}
                      width={44}
                      height={44}
                    />
                    <div className="article-author__info">
                      <span className="article-author__name">
                        {displayAuthorName}
                      </span>
                      <div className="article-author__meta">
                        <span>{formatLongDate(new Date().toISOString())}</span>
                        <span className="story-meta__sep" aria-hidden="true">
                          &middot;
                        </span>
                        <span>{metrics.minutes} min read</span>
                      </div>
                    </div>
                  </div>
                </div>

                {activeCoverPreview && (
                  <div className="studio-preview__cover">
                    <figure className="article-cover__figure">
                      <div className="story-media-frame article-cover__frame">
                        <img
                          className="story-media-frame__img"
                          src={activeCoverPreview}
                          alt={coverImageAlt || title || "Image preview"}
                        />
                      </div>
                      {coverImageAlt.trim() && (
                        <figcaption className="ep-article-figure-caption">
                          {coverImageAlt.trim()}
                        </figcaption>
                      )}
                    </figure>
                  </div>
                )}

                <div className="article-prose">
                  {previewBlocks.length > 0 ? (
                    previewBlocks.map((block, idx) => {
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
                        return (
                          <hr className="article-prose__divider" key={idx} />
                        );
                      }
                      return (
                        <p
                          className={block.isLead ? "article-prose__lead" : ""}
                          key={idx}
                        >
                          {(block.lines || []).map((line, lIdx) => (
                            <Fragment key={lIdx}>
                              {line}
                              {lIdx < (block.lines?.length || 0) - 1 && <br />}
                            </Fragment>
                          ))}
                        </p>
                      );
                    })
                  ) : (
                    <p className="studio-preview__empty">
                      Nothing written yet. Return to Write to begin your page.
                    </p>
                  )}
                </div>
              </article>
            </section>
          )}

          <div className="studio-footer-bar">
            <p className="studio-footer-bar__meta">
              Writing as <strong>{displayAuthorName}</strong>
            </p>
            <div className="studio-footer-bar__actions">
              {isEdit && (
                <button
                  type="button"
                  className="btn-editorial btn-editorial-ghost writing-delete__trigger"
                  disabled={Boolean(submittingIntent)}
                  onClick={() => setConfirmDeleteOpen(true)}
                >
                  Delete
                </button>
              )}
              <Link className="btn-editorial btn-editorial-ghost" to={backHref}>
                Cancel
              </Link>
              <button
                type="button"
                className="btn-editorial btn-editorial-secondary"
                disabled={Boolean(submittingIntent)}
                onClick={() => void handleSubmit("draft")}
              >
                {submittingIntent === "draft" ? "Saving…" : draftLabel}
              </button>
              <button
                type="button"
                className="btn-editorial btn-editorial-primary"
                disabled={Boolean(submittingIntent)}
                onClick={() => void handleSubmit("published")}
              >
                {submittingIntent === "published"
                  ? isCurrentlyPublished
                    ? "Saving…"
                    : "Publishing…"
                  : publishLabel}
              </button>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete writing permanently?"
        description="This essay and all of its comments and votes will be permanently removed."
        confirmLabel="Delete permanently"
        busy={submittingIntent === "delete"}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </main>
  );
}
