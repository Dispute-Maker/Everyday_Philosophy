import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import { Camera, RotateCcw } from "lucide-react";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export function EditProfilePage() {
  const { user, setUser } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fullName, setFullName] = useState(user?.fullName || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState(
    user?.profileImageURL || "/images/default.png"
  );
  const [removeImage, setRemoveImage] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    setFullName(user.fullName || "");
    setBio(user.bio || "");
    setPreviewUrl(user.profileImageURL || "/images/default.png");
  }, [user]);

  useEffect(() => {
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setFileError(null);
    const chosen = event.target.files?.[0] || null;
    if (!chosen) {
      setFile(null);
      return;
    }
    if (!ALLOWED_TYPES.has(chosen.type)) {
      setFileError("Please select a JPG, PNG, WebP, or GIF image.");
      event.target.value = "";
      return;
    }
    if (chosen.size > MAX_FILE_BYTES) {
      setFileError("Profile photo must be 8 MB or smaller.");
      event.target.value = "";
      return;
    }
    setRemoveImage(false);
    setFile(chosen);
  }

  function handleResetAvatar() {
    setFile(null);
    setFileError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    setRemoveImage(true);
    setPreviewUrl("/images/default.png");
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setError("Please enter a name of at least 2 characters.");
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const formData = new FormData();
      formData.append("fullName", trimmedName);
      formData.append("bio", bio.trim());
      if (removeImage) {
        formData.append("removeProfileImage", "1");
      }
      if (file) {
        formData.append("profileImage", file);
      }

      const res = await api.updateProfile(formData);
      setUser(res.user);
      setFile(null);
      setRemoveImage(false);
      setPreviewUrl(res.user.profileImageURL || "/images/default.png");
      setSuccess("Your profile has been updated.");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Unable to save profile."
      );
    } finally {
      setSaving(false);
    }
  }

  const currentAvatar = user?.profileImageURL || "/images/default.png";
  const hasCustomAvatar =
    (currentAvatar !== "/images/default.png" && !removeImage) || Boolean(file);

  return (
    <main className="editorial-main" id="main-content">
      <div className="page-container page-container--narrow">
        <div className="article-back-bar">
          <Link
            className="article-back-link"
            to={user ? `/user/profile/${user._id}` : "/user/dashboard"}
          >
            <span className="article-back-link__arrow" aria-hidden="true">
              &larr;
            </span>
            Back to Profile
          </Link>
        </div>

        <header className="section-header">
          <span className="section-kicker">Writer Profile</span>
          <h1 className="section-heading">Edit Profile</h1>
          <p className="section-subtitle">
            Manage your display name, short bio, and profile photo.
          </p>
        </header>

        {success && (
          <div className="profile-alert-stack">
            <div className="editorial-alert editorial-alert--success" role="status">
              <span className="editorial-alert__label">Saved:</span>
              <span>{success}</span>
            </div>
          </div>
        )}

        {error && (
          <div className="profile-alert-stack">
            <div className="editorial-alert editorial-alert--danger" role="alert">
              {error}
            </div>
          </div>
        )}

        <form className="ep-edit-card" onSubmit={handleSubmit} noValidate>
          <div className="ep-edit-avatar-row">
            <div className="ep-edit-avatar-preview">
              <img
                className="ep-edit-avatar-img"
                src={removeImage ? "/images/default.png" : previewUrl}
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
                  ref={fileInputRef}
                  type="file"
                  id="profileImage"
                  name="profileImage"
                  className="ep-sr-only"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleFileChange}
                />
                <label htmlFor="profileImage" className="ep-edit-upload-btn">
                  <Camera size={15} aria-hidden="true" />
                  <span>{file ? "Choose another photo" : "Change photo"}</span>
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
                JPG, PNG, WebP, or GIF up to 8 MB.
              </p>
              {fileError && (
                <p className="studio-field__error" role="alert">
                  {fileError}
                </p>
              )}
            </div>
          </div>

          <div className="ep-edit-fields">
            <div className="ep-edit-field">
              <label htmlFor="fullName" className="ep-edit-label">
                Display Name
              </label>
              <input
                type="text"
                id="fullName"
                name="fullName"
                className="ep-edit-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                maxLength={100}
                autoComplete="name"
                placeholder="Your name"
                required
              />
              <p className="ep-edit-hint">
                Shown on your profile, essays, and comments.
              </p>
            </div>

            <div className="ep-edit-field">
              <div className="ep-edit-field-head">
                <label htmlFor="bio" className="ep-edit-label">
                  Short Bio
                </label>
                <span className="ep-edit-counter">{bio.length} / 240</span>
              </div>
              <textarea
                id="bio"
                name="bio"
                rows={4}
                maxLength={240}
                className="ep-edit-textarea"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="A line or two about what you think and write about (optional)"
              />
            </div>
          </div>

          <div className="ep-edit-footer">
            {user && (
              <Link
                className="ep-pill-btn ep-pill-btn--ghost"
                to={`/user/profile/${user._id}?tab=settings`}
              >
                Account &amp; Password
              </Link>
            )}
            <button
              type="submit"
              className="ep-pill-btn ep-pill-btn--primary ep-pill-btn--lg"
              disabled={saving}
            >
              {saving ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
