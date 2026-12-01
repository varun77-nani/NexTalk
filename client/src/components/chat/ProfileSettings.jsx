import { useEffect, useState } from "react";
import { updateProfile, uploadProfileAvatar } from "../../api/userApi.js";
import { useImagePreview } from "../../context/ImagePreviewContext.jsx";
import { useAuth } from "../../hooks/useAuth.js";
import Avatar from "../common/Avatar.jsx";

const MAX_PROFILE_IMAGE_SIZE = 10 * 1024 * 1024;

export default function ProfileSettings({ onClose }) {
  const { user, refreshUser } = useAuth();
  const { openImagePreview } = useImagePreview();
  const [username, setUsername] = useState(user.username || "");
  const [picture, setPicture] = useState(null);
  const [picturePreview, setPicturePreview] = useState("");
  const [removePicture, setRemovePicture] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!picture) {
      setPicturePreview("");
      return undefined;
    }
    const previewUrl = URL.createObjectURL(picture);
    setPicturePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [picture]);

  async function saveProfile(event) {
    event.preventDefault();
    const displayName = username.trim();
    if (displayName.length < 2 || displayName.length > 30) {
      setError("Display name must be between 2 and 30 characters");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (picture) {
        await uploadProfileAvatar(picture, displayName);
      } else {
        await updateProfile({
          username: displayName,
          ...(removePicture ? { avatarUrl: "" } : {}),
        });
      }
      await refreshUser();
      onClose();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not save profile");
    } finally {
      setSaving(false);
    }
  }

  function choosePicture(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.type && !file.type.startsWith("image/")) {
      setError("Choose an image file");
      event.target.value = "";
      return;
    }
    if (file.size > MAX_PROFILE_IMAGE_SIZE) {
      setError("Profile pictures cannot exceed 10 MB");
      event.target.value = "";
      return;
    }
    setPicture(file);
    event.target.value = "";
    setRemovePicture(false);
    setError("");
  }

  return (
    <div
      className="profile-settings-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        className="profile-settings"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-settings-title"
      >
        <header>
          <div>
            <h2 id="profile-settings-title">Profile settings</h2>
            <p>Update how you appear to other people.</p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close profile settings">
            ×
          </button>
        </header>
        <form onSubmit={saveProfile}>
          <div className="profile-picture-editor">
            <Avatar
              user={{
                username,
                avatarUrl: picturePreview || (removePicture ? "" : user.avatarUrl),
              }}
              className="profile-avatar-preview"
              onImageClick={openImagePreview}
            />
            <div className="profile-picture-actions">
              <label className="profile-picture-upload">
                Choose picture
                <input type="file" accept=".jpg,.jpeg,.png,.gif,.webp" onChange={choosePicture} disabled={saving} />
              </label>
              {(user.avatarUrl || picture) && (
                <button
                  type="button"
                  className="profile-picture-remove"
                  onClick={() => {
                    setPicture(null);
                    setRemovePicture(true);
                    setError("");
                  }}
                >
                  Remove picture
                </button>
              )}
            </div>
          </div>
          <label>
            Display name
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              minLength="2"
              maxLength="30"
              required
            />
          </label>
          <label>
            Email address
            <input value={user.email || ""} readOnly />
          </label>
          {error && <p className="profile-settings-error" role="alert">{error}</p>}
          <div className="profile-settings-actions">
            <button type="button" className="profile-cancel" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="profile-save" disabled={saving}>
              {saving ? "Saving..." : "Save changes"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
