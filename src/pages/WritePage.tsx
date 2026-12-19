import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Check,
  ChevronsUpDown,
  Eye,
  Heading2,
  ImagePlus,
  Minus,
  PenLine,
  Quote,
  Trash2,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import { ConfirmDialog } from "../components/Modals";
import { useAuth } from "../context/AuthContext";
import {
  applyEditorFormatting,
  CANONICAL_THEMES,
  formatLongDate,
  getActiveFormatsAtSelection,
  getTopicToneKey,
  getWordAndParagraphMetrics,
  parseProseBlocks,
  resolveCanonicalThemeSlug,
  type EditorActiveFormats,
} from "../utils/editorial";
import { prepareImageForUpload } from "../utils/imageUpload";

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
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const themeMenuRef = useRef<HTMLDivElement | null>(null);

  const [mode, setMode] = useState<"write" | "preview">("write");
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [draftCount, setDraftCount] = useState<number | null>(null);

  const [loadingPost, setLoadingPost] = useState(isEdit);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [topicSlug, setTopicSlug] = useState("");
  const [currentStatus, setCurrentStatus] = useState<"draft" | "published">(
    "published"
  );

  const [existingCoverUrl, setExistingCoverUrl] = useState("");
  const [coverImageAlt, setCoverImageAlt] = useState("");
  const [removeExistingCover, setRemoveExistingCover] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const [formError, setFormError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [bodyError, setBodyError] = useState<string | null>(null);
  const [topicError, setTopicError] = useState<string | null>(null);
  const [submittingIntent, setSubmittingIntent] = useState<
    "draft" | "published" | "delete" | null
  >(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [activeFormats, setActiveFormats] = useState<EditorActiveFormats>({
    heading: false,
    quote: false,
    divider: false,
  });

  useEffect(() => {
    let active = true;
    api
      .getMyWritings()
      .then((res) => {
        if (active) {
          setDraftCount(res.drafts.length);
        }
      })
      .catch(() => {
        // Non-blocking count
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!themeMenuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (
        themeMenuRef.current &&
        !themeMenuRef.current.contains(e.target as Node)
      ) {
        setThemeMenuOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setThemeMenuOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [themeMenuOpen]);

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
        const resolvedSlug =
          res.post.topicSlug || res.post.topic
            ? resolveCanonicalThemeSlug(res.post.topicSlug || res.post.topic)
            : "";
        setTopicSlug(resolvedSlug);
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

  async function handleFileSelection(file: File | null) {
    setCoverError(null);
    if (!file) return;

    const prepared = await prepareImageForUpload(file, {
      maxDimension: 1600,
      label: "Cover image",
    });
    if (prepared.error || !prepared.file) {
      setCoverError(prepared.error || "Please select a valid JPG, PNG, WebP, or GIF image.");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
    }
    setSelectedFile(prepared.file);
    setPreviewObjectUrl(URL.createObjectURL(prepared.file));
    setRemoveExistingCover(false);
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] || null;
    void handleFileSelection(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDraggingOver(false);
    const file = e.dataTransfer.files?.[0] || null;
    void handleFileSelection(file);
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

  function syncActiveFormats(
    targetBody = body,
    startOverride?: number,
    endOverride?: number
  ) {
    const el = bodyTextareaRef.current;
    const start =
      typeof startOverride === "number"
        ? startOverride
        : el?.selectionStart ?? targetBody.length;
    const end =
      typeof endOverride === "number"
        ? endOverride
        : el?.selectionEnd ?? start;
    setActiveFormats(getActiveFormatsAtSelection(targetBody, start, end));
  }

  function insertFormatting(type: "heading" | "quote" | "divider") {
    const el = bodyTextareaRef.current;
    if (!el) return;

    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const { nextBody, selectionStart, selectionEnd } = applyEditorFormatting(
      body,
      start,
      end,
      type
    );

    setBody(nextBody);
    setActiveFormats(
      getActiveFormatsAtSelection(nextBody, selectionStart, selectionEnd)
    );
    if (bodyError) setBodyError(null);

    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(selectionStart, selectionEnd);
    });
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
      setTopicError("Please select a theme before publishing.");
      setMode("write");
      return;
    }

    setSubmittingIntent(intent);
    try {
      const formData = new FormData();
      formData.set("title", trimmedTitle);
      formData.set("body", body);
      formData.set("topic", topicSlug);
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
  const pageTitle = isEdit
    ? isCurrentlyPublished
      ? "Edit post"
      : "Continue draft"
    : "Create post";
  const publishLabel = isCurrentlyPublished ? "Save changes" : "Post";
  const draftLabel = isCurrentlyPublished ? "Move to Draft" : "Save Draft";
  const backHref = isEdit ? "/user/dashboard" : "/explore";
  const selectedTheme =
    CANONICAL_THEMES.find((item) => item.slug === topicSlug) || null;
  const displayAuthorName = user?.fullName || "Author";
  const authorAvatar = user?.profileImageURL || "/images/default.png";
  const previewBlocks = parseProseBlocks(body);

  if (loadingPost) {
    return (
      <main className="ep-compose-main" id="main-content">
        <div className="ep-compose-shell ep-loading-state">
          Opening your notebook…
        </div>
      </main>
    );
  }

  return (
    <main className="ep-compose-main" id="main-content">
      <div className="ep-compose-shell">
        <div className="ep-compose-top">
          <h1 className="ep-compose-title">{pageTitle}</h1>
          <Link className="ep-compose-drafts-link" to="/user/dashboard?tab=drafts">
            <span>Drafts</span>
            {typeof draftCount === "number" && draftCount > 0 && (
              <span className="ep-compose-drafts-count">{draftCount}</span>
            )}
          </Link>
        </div>

        <div className="ep-compose-meta-row">
          <div className="ep-compose-select-wrap" ref={themeMenuRef}>
            <button
              type="button"
              className={`ep-compose-theme-pill ${
                selectedTheme ? "has-selection" : ""
              } ${topicError ? "has-error" : ""}`}
              aria-haspopup="listbox"
              aria-expanded={themeMenuOpen}
              data-topic-tone={
                selectedTheme ? getTopicToneKey(selectedTheme.slug) : undefined
              }
              onClick={() => setThemeMenuOpen((prev) => !prev)}
            >
              {selectedTheme && (
                <span className="ep-compose-theme-dot" aria-hidden="true" />
              )}
              <span>
                {selectedTheme ? selectedTheme.label : "Select Theme"}
              </span>
              <ChevronsUpDown size={15} aria-hidden="true" />
            </button>

            {themeMenuOpen && (
              <div
                className="ep-compose-theme-menu"
                role="listbox"
                aria-label="Choose a theme"
              >
                {CANONICAL_THEMES.map((themeItem) => {
                  const selected = topicSlug === themeItem.slug;
                  return (
                    <button
                      key={themeItem.slug}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      data-topic-tone={getTopicToneKey(themeItem.slug)}
                      className={`ep-compose-theme-option ${
                        selected ? "is-selected" : ""
                      }`}
                      onClick={() => {
                        setTopicSlug(themeItem.slug);
                        if (topicError) setTopicError(null);
                        setThemeMenuOpen(false);
                      }}
                    >
                      <span className="ep-compose-theme-option__row">
                        <span
                          className="ep-compose-theme-dot"
                          aria-hidden="true"
                        />
                        <span className="ep-compose-theme-option__label">
                          {themeItem.label}
                        </span>
                        {selected && (
                          <Check
                            size={15}
                            className="ep-compose-theme-option__check"
                            aria-hidden="true"
                          />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="ep-compose-identity-bar">
            <span className="ep-compose-identity-pill is-active">
              <UserCheck size={14} aria-hidden="true" />
              <span>{displayAuthorName}</span>
            </span>
          </div>
        </div>

        {topicError && (
          <p className="ep-compose-inline-error" role="alert">
            {topicError}
          </p>
        )}

        {formError && (
          <div
            className="editorial-alert editorial-alert--danger ep-alert-mb"
            role="alert"
          >
            {formError}
          </div>
        )}

        {mode === "write" ? (
          <div className="ep-compose-stack">
            <div className="ep-compose-field-block">
              <div
                className={`ep-compose-title-box ${
                  titleError ? "has-error" : ""
                }`}
              >
                <label htmlFor="title" className="ep-compose-title-label">
                  Title <span className="ep-compose-required">*</span>
                </label>
                <div className="ep-compose-title-input-row">
                  <input
                    type="text"
                    id="title"
                    className="ep-compose-title-input"
                    value={title}
                    maxLength={200}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      if (titleError) setTitleError(null);
                    }}
                    placeholder="Begin with a title or quiet question"
                    autoComplete="off"
                  />
                  <span className="ep-compose-char-count">
                    {title.length}/200
                  </span>
                </div>
              </div>
              {titleError && (
                <p className="ep-compose-inline-error" role="alert">
                  {titleError}
                </p>
              )}
            </div>

            <div className="ep-compose-field-block">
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
                  className={`ep-compose-media-drop ${
                    isDraggingOver ? "is-dragover" : ""
                  }`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingOver(true);
                  }}
                  onDragLeave={() => setIsDraggingOver(false)}
                  onDrop={handleDrop}
                >
                  <p className="ep-compose-media-drop__label">
                    Media (optional &middot; JPG, PNG, WebP, or GIF up to 4 MB)
                  </p>
                  <div className="ep-compose-media-drop__actions">
                    <button
                      type="button"
                      className="ep-compose-media-pill"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload size={15} aria-hidden="true" />
                      <span>Add cover image</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="ep-compose-media-preview">
                  <div className="ep-compose-media-preview__stage">
                    <img
                      className="ep-compose-media-preview__img"
                      src={activeCoverPreview}
                      alt={coverImageAlt || "Selected cover image"}
                    />
                    <div className="ep-compose-media-preview__overlay">
                      <button
                        type="button"
                        className="ep-compose-overlay-btn"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <ImagePlus size={14} aria-hidden="true" />
                        <span>Replace</span>
                      </button>
                      <button
                        type="button"
                        className="ep-compose-overlay-btn"
                        onClick={handleRemoveCover}
                        aria-label="Remove cover image"
                      >
                        <X size={14} aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                  <div className="ep-compose-media-preview__caption">
                    <span className="ep-compose-media-preview__file">
                      {selectedFile
                        ? `${selectedFile.name} · ${formatBytes(selectedFile.size)}`
                        : "Attached cover image"}
                    </span>
                    <input
                      id="coverImageAlt"
                      type="text"
                      className="ep-compose-caption-input"
                      maxLength={220}
                      value={coverImageAlt}
                      onChange={(e) => setCoverImageAlt(e.target.value)}
                      placeholder="Optional caption or image description…"
                      aria-label="Image description or caption"
                    />
                  </div>
                </div>
              )}

              {coverError && (
                <p className="ep-compose-inline-error" role="alert">
                  {coverError}
                </p>
              )}
            </div>

            <div className="ep-compose-field-block">
              <div
                className={`ep-compose-body-card ${
                  bodyError ? "has-error" : ""
                }`}
              >
                <div className="ep-compose-toolbar">
                  <div
                    className="ep-compose-toolbar__group"
                    role="toolbar"
                    aria-label="Writing formatting"
                  >
                    <button
                      type="button"
                      className={`ep-compose-tool-btn ${
                        activeFormats.heading ? "is-active" : ""
                      }`}
                      aria-pressed={activeFormats.heading}
                      title="Toggle heading (##)"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => insertFormatting("heading")}
                    >
                      <Heading2 size={16} aria-hidden="true" />
                      <span>Heading</span>
                    </button>
                    <button
                      type="button"
                      className={`ep-compose-tool-btn ${
                        activeFormats.quote ? "is-active" : ""
                      }`}
                      aria-pressed={activeFormats.quote}
                      title="Toggle quote (>)"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => insertFormatting("quote")}
                    >
                      <Quote size={15} aria-hidden="true" />
                      <span>Quote</span>
                    </button>
                    <button
                      type="button"
                      className={`ep-compose-tool-btn ${
                        activeFormats.divider ? "is-active" : ""
                      }`}
                      aria-pressed={activeFormats.divider}
                      title="Insert or remove section break (---)"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => insertFormatting("divider")}
                    >
                      <Minus size={16} aria-hidden="true" />
                      <span>Break</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    className="ep-compose-mode-switch"
                    onClick={() => setMode("preview")}
                  >
                    <Eye size={15} aria-hidden="true" />
                    <span>Preview</span>
                  </button>
                </div>

                <label htmlFor="body" className="sr-only">
                  Body text
                </label>
                <textarea
                  ref={bodyTextareaRef}
                  id="body"
                  rows={12}
                  className="ep-compose-textarea"
                  value={body}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setBody(nextVal);
                    syncActiveFormats(
                      nextVal,
                      e.target.selectionStart ?? nextVal.length,
                      e.target.selectionEnd ?? nextVal.length
                    );
                    if (bodyError) setBodyError(null);
                  }}
                  onSelect={() => syncActiveFormats()}
                  onClick={() => syncActiveFormats()}
                  onKeyUp={() => syncActiveFormats()}
                  onFocus={() => syncActiveFormats()}
                  placeholder="Body text — write what you have been noticing, questioning, or sitting with…"
                />

                <div className="ep-compose-body-footer" aria-live="polite">
                  <span>
                    {metrics.words} {metrics.words === 1 ? "word" : "words"} ·{" "}
                    {metrics.minutes} min read
                  </span>
                  <span>## heading · &gt; quote · --- break</span>
                </div>
              </div>

              {bodyError && (
                <p className="ep-compose-inline-error" role="alert">
                  {bodyError}
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="ep-compose-stack">
            <div className="ep-compose-preview-bar">
              <span>Reading preview</span>
              <button
                type="button"
                className="ep-compose-mode-switch"
                onClick={() => setMode("write")}
              >
                <PenLine size={14} aria-hidden="true" />
                <span>Switch to Editor</span>
              </button>
            </div>

            <article
              className="ep-compose-preview-card"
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
                    width={40}
                    height={40}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      if (!e.currentTarget.src.endsWith("/images/default.png")) {
                        e.currentTarget.src = "/images/default.png";
                      }
                    }}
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
                    Nothing written yet. Switch back to the editor to begin.
                  </p>
                )}
              </div>
            </article>
          </div>
        )}

        <div className="ep-compose-actions">
          <div className="ep-compose-actions__left">
            {isEdit && (
              <button
                type="button"
                className="ep-pill-btn ep-pill-btn--danger-ghost"
                disabled={Boolean(submittingIntent)}
                onClick={() => setConfirmDeleteOpen(true)}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>Delete</span>
              </button>
            )}
            <Link className="ep-compose-cancel-link" to={backHref}>
              Cancel
            </Link>
          </div>

          <div className="ep-compose-actions__right">
            <button
              type="button"
              className="ep-pill-btn ep-pill-btn--ghost ep-pill-btn--lg"
              disabled={Boolean(submittingIntent)}
              onClick={() => void handleSubmit("draft")}
            >
              {submittingIntent === "draft" ? "Saving…" : draftLabel}
            </button>
            <button
              type="button"
              className="ep-pill-btn ep-pill-btn--primary ep-pill-btn--lg"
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
