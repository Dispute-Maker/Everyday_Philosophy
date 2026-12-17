import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Link } from "react-router-dom";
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

  const [fullName, setFullName] = useState(user?.fullName || "");
  const [penName, setPenName] = useState(user?.penName || "");
  const [preferredAuthorIdentity, setPreferredAuthorIdentity] = useState<
    "real" | "pen"
  >(user?.preferredAuthorIdentity === "pen" && user?.penName ? "pen" : "real");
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
    setPenName(user.penName || "");
    setPreferredAuthorIdentity(
      user.preferredAuthorIdentity === "pen" && user.penName?.trim()
        ? "pen"
        : "real"
    );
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

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    const trimmedName = fullName.trim();
    const trimmedPen = penName.trim();
    if (trimmedName.length < 2) {
      setError("Please enter a name of at least 2 characters.");
      return;
    }
    if (preferredAuthorIdentity === "pen" && !trimmedPen) {
      setError(
        "Enter a pen name before choosing it as your default author identity."
      );
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const formData = new FormData();
      formData.append("fullName", trimmedName);
      formData.append("penName", trimmedPen);
      formData.append(
        "preferredAuthorIdentity",
        trimmedPen ? preferredAuthorIdentity : "real"
      );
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
  const hasCustomAvatar = currentAvatar !== "/images/default.png";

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
          <span className="section-kicker">Writer Identity</span>
          <h1 className="section-heading">Edit Profile</h1>
          <p className="section-subtitle">
            Manage your real name, optional pen name, short bio, and profile
            photo.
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

        <form className="profile-edit-card" onSubmit={handleSubmit} noValidate>
          <div className="profile-edit-avatar">
            <img
              className="profile-edit-avatar__img"
              src={removeImage ? "/images/default.png" : previewUrl}
              alt={fullName || "Author"}
              width={88}
              height={88}
              referrerPolicy="no-referrer"
            />

            <div className="profile-edit-avatar__controls">
              <label htmlFor="profileImage" className="editorial-label">
                Profile Photo
              </label>
              <input
                type="file"
                id="profileImage"
                name="profileImage"
                className="form-control"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleFileChange}
              />
              <p className="editorial-help">JPG, PNG, WebP, or GIF up to 8 MB.</p>
              {fileError && (
                <p className="studio-field__error" role="alert">
                  {fileError}
                </p>
              )}

              {hasCustomAvatar && (
                <label className="profile-checkbox" htmlFor="removeProfileImage">
                  <input
                    type="checkbox"
                    id="removeProfileImage"
                    checked={removeImage}
                    onChange={(e) => {
                      setRemoveImage(e.target.checked);
                      if (e.target.checked) setFile(null);
                    }}
                  />
                  <span>Reset to default profile photo</span>
                </label>
              )}
            </div>
          </div>

          <div className="editorial-form-group">
            <label htmlFor="fullName" className="editorial-label">
              Real Name
            </label>
            <input
              type="text"
              id="fullName"
              name="fullName"
              className="editorial-input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              maxLength={100}
              autoComplete="name"
              required
            />
          </div>

          <div className="editorial-form-group">
            <label htmlFor="penName" className="editorial-label">
              Pen Name (optional)
            </label>
            <input
              type="text"
              id="penName"
              name="penName"
              className="editorial-input"
              value={penName}
              onChange={(e) => {
                const val = e.target.value;
                setPenName(val);
                if (!val.trim() && preferredAuthorIdentity === "pen") {
                  setPreferredAuthorIdentity("real");
                }
              }}
              maxLength={80}
              placeholder="Optional pseudonym for publishing"
            />
            <p className="editorial-help">
              Publish under your real name or switch to a pen name per essay.
            </p>
          </div>

          <div className="editorial-form-group">
            <span className="editorial-label">Default Author Identity</span>
            <div className="ep-identity-toggle">
              <button
                type="button"
                className={`ep-identity-option ${
                  preferredAuthorIdentity === "real" ? "is-selected" : ""
                }`}
                onClick={() => setPreferredAuthorIdentity("real")}
              >
                <span className="ep-identity-option__label">Real Name</span>
                <span className="ep-identity-option__name">
                  {fullName.trim() || "Your name"}
                </span>
              </button>

              <button
                type="button"
                disabled={!penName.trim()}
                className={`ep-identity-option ${
                  preferredAuthorIdentity === "pen" ? "is-selected" : ""
                }`}
                onClick={() => {
                  if (penName.trim()) setPreferredAuthorIdentity("pen");
                }}
              >
                <span className="ep-identity-option__label">Pen Name</span>
                <span className="ep-identity-option__name">
                  {penName.trim() || "Add a pen name above"}
                </span>
              </button>
            </div>
          </div>

          <div className="editorial-form-group">
            <div className="studio-field__header">
              <label htmlFor="bio" className="editorial-label">
                Short Bio
              </label>
              <span className="studio-field__counter">
                {bio.length} / 240
              </span>
            </div>
            <textarea
              id="bio"
              name="bio"
              rows={3}
              maxLength={240}
              className="editorial-textarea"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="A line or two about what you think and write about (optional)"
            />
          </div>

          <div className="profile-edit-actions">
            {user && (
              <Link
                className="btn-editorial btn-editorial-secondary"
                to={`/user/profile/${user._id}?tab=settings`}
              >
                Account &amp; Password
              </Link>
            )}
            <button
              type="submit"
              className="btn-editorial btn-editorial-primary"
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
