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

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setError("Please enter a name or pen name of at least 2 characters.");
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
  const hasCustomAvatar = currentAvatar !== "/images/default.png";

  return (
    <main className="editorial-main" id="main-content">
      <div className="page-container page-container--narrow">
        <div className="article-back-bar">
          <Link className="article-back-link" to="/user/dashboard">
            <span className="article-back-link__arrow" aria-hidden="true">
              &larr;
            </span>
            Back to My Writings
          </Link>
        </div>

        <header className="section-header">
          <span className="section-kicker">Writer Identity</span>
          <h1 className="section-heading">Edit Profile</h1>
          <p className="section-subtitle">
            Choose your real name or a pen name, add a brief bio, and update your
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
              Name or Pen Name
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
            <p className="editorial-help">
              Use your real name or a pen name. Displayed as your byline on
              published writings and comments.
            </p>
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
            <p className="editorial-help">
              Optional. Appears gently beneath your name on your profile and at
              the end of your writings.
            </p>
          </div>

          <div className="profile-edit-actions">
            {user && (
              <Link
                className="btn-editorial btn-editorial-secondary"
                to={`/user/profile/${user._id}`}
              >
                View Public Profile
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
