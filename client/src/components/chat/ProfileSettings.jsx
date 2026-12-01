import { useEffect, useState } from "react";
import {
  beginTwoFactorSetup,
  getTwoFactorStatus,
  updateProfile,
  uploadProfileAvatar,
} from "../../api/userApi.js";
import { useImagePreview } from "../../context/ImagePreviewContext.jsx";
import { useAuth } from "../../hooks/useAuth.js";
import Avatar from "../common/Avatar.jsx";
import TwoFactorModal from "./TwoFactorModal.jsx";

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
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [twoFactorLoading, setTwoFactorLoading] = useState(true);
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);
  const [twoFactorError, setTwoFactorError] = useState("");
  const [twoFactorModal, setTwoFactorModal] = useState(null);

  useEffect(() => {
    let active = true;
    getTwoFactorStatus()
      .then(({ enabled }) => {
        if (active) setTwoFactorEnabled(enabled);
      })
      .catch((requestError) => {
        if (active) {
          setTwoFactorError(
            requestError.response?.data?.message ||
              "Could not load two-factor status",
          );
        }
      })
      .finally(() => {
        if (active) setTwoFactorLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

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

  async function startTwoFactorSetup() {
    setTwoFactorBusy(true);
    setTwoFactorError("");
    try {
      const setup = await beginTwoFactorSetup();
      setTwoFactorModal({ mode: "setup", setup });
    } catch (requestError) {
      setTwoFactorError(
        requestError.response?.data?.message ||
          "Could not start two-factor setup",
      );
    } finally {
      setTwoFactorBusy(false);
    }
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
        <section className="two-factor-settings" aria-labelledby="two-factor-settings-title">
          <div className="two-factor-info">
            <h3 id="two-factor-settings-title">Two-factor authentication</h3>
            <p>
              {twoFactorLoading
                ? "Checking status..."
                : twoFactorEnabled
                  ? "Enabled for password and Google sign-in."
                  : "Add a verification code from an authenticator app at sign-in."}
            </p>
          </div>
          <div className="two-factor-controls">
            <span
              className={`two-factor-status ${twoFactorEnabled ? "is-enabled" : ""}`}
              aria-live="polite"
            >
              {twoFactorLoading
                ? "Loading"
                : twoFactorEnabled
                  ? "Enabled"
                  : "Disabled"}
            </span>
            <button
              type="button"
              className="two-factor-toggle"
              disabled={twoFactorLoading || twoFactorBusy}
              onClick={() => {
                if (twoFactorEnabled) {
                  setTwoFactorModal({ mode: "disable" });
                } else {
                  startTwoFactorSetup();
                }
              }}
            >
              {twoFactorBusy
                ? "Starting..."
                : twoFactorEnabled
                  ? "Disable 2FA"
                  : "Enable 2FA"}
            </button>
          </div>
          {twoFactorError && (
            <p className="two-factor-error" role="alert">
              {twoFactorError}
            </p>
          )}
        </section>
        {twoFactorModal && (
          <TwoFactorModal
            mode={twoFactorModal.mode}
            setup={twoFactorModal.setup}
            onClose={() => setTwoFactorModal(null)}
            onComplete={(enabled) => {
              setTwoFactorEnabled(enabled);
              setTwoFactorModal(null);
            }}
          />
        )}
      </section>
    </div>
  );
}
