import { useEffect, useState } from "react";
import {
  addGroupMembers,
  removeGroupMember,
  removeGroupAvatar,
  updateGroup,
  uploadGroupAvatar,
} from "../../api/conversationApi.js";
import { searchUsers } from "../../api/userApi.js";
import { useAuth } from "../../hooks/useAuth.js";
import { useImagePreview } from "../../context/ImagePreviewContext.jsx";
import Avatar from "../common/Avatar.jsx";

const idOf = (value) => (typeof value === "string" ? value : value?._id);
const MAX_GROUP_IMAGE_SIZE = 10 * 1024 * 1024;

export default function GroupDetails({ conversation, onClose, onUpdated, onError }) {
  const { user } = useAuth();
  const { openImagePreview } = useImagePreview();
  const [name, setName] = useState(conversation.groupName || "");
  const [description, setDescription] = useState(conversation.groupDescription || "");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [saving, setSaving] = useState(false);
  const [picture, setPicture] = useState(null);
  const [picturePreview, setPicturePreview] = useState("");
  const [savingPicture, setSavingPicture] = useState(false);
  const admin = (conversation.groupAdmins || []).some((item) => idOf(item) === user._id);

  useEffect(() => {
    if (!picture) {
      setPicturePreview("");
      return undefined;
    }
    const previewUrl = URL.createObjectURL(picture);
    setPicturePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [picture]);

  async function savePicture() {
    if (!picture || savingPicture) return;
    setSavingPicture(true);
    try {
      onUpdated(await uploadGroupAvatar(conversation._id, picture));
      setPicture(null);
    } catch (error) {
      onError(error.response?.data?.message || "Could not update group picture");
    } finally {
      setSavingPicture(false);
    }
  }

  async function clearPicture() {
    setSavingPicture(true);
    try {
      onUpdated(await removeGroupAvatar(conversation._id));
      setPicture(null);
    } catch (error) {
      onError(error.response?.data?.message || "Could not remove group picture");
    } finally {
      setSavingPicture(false);
    }
  }

  async function saveDetails(event) {
    event.preventDefault();
    setSaving(true);
    try {
      onUpdated(await updateGroup(conversation._id, { name, description }));
    } catch (error) {
      onError(error.response?.data?.message || "Could not update group");
    } finally {
      setSaving(false);
    }
  }

  async function findUsers(value) {
    setQuery(value);
    if (!value.trim()) return setResults([]);
    try {
      const users = await searchUsers(value);
      setResults(users.filter((person) => !conversation.participants.some((member) => idOf(member) === person._id)));
    } catch (error) {
      onError(error.response?.data?.message || "User search failed");
    }
  }

  async function addMember(person) {
    try {
      onUpdated(await addGroupMembers(conversation._id, [person._id]));
      setQuery("");
      setResults([]);
    } catch (error) {
      onError(error.response?.data?.message || "Could not add group member");
    }
  }

  async function removeMember(person) {
    try {
      const updated = await removeGroupMember(conversation._id, idOf(person));
      if (idOf(person) === user._id) {
        onClose();
        return;
      }
      onUpdated(updated);
    } catch (error) {
      onError(error.response?.data?.message || "Could not remove group member");
    }
  }

  return (
    <div className="group-details-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="group-details" role="dialog" aria-modal="true" aria-labelledby="group-details-title">
        <header>
          <div className="group-details-heading">
            <h2 id="group-details-title">Group details</h2>
            <p>View and manage group information.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close group details">×</button>
        </header>
        <div className="group-profile-picture">
          <Avatar
            user={{
              username: name || conversation.groupName,
              avatarUrl: picturePreview || conversation.groupAvatarUrl,
            }}
            className="group-avatar-preview"
            onImageClick={openImagePreview}
          />
          <strong className="group-profile-name">{name || conversation.groupName}</strong>
          <span className="group-profile-member-count">
            {conversation.participants.length} members
          </span>
          {admin && (
            <div className="group-profile-picture-actions">
              <label className="group-picture-upload">
                {picture ? "Choose another photo" : "Change photo"}
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.gif,.webp"
                  disabled={savingPicture}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file && !file.type.startsWith("image/")) {
                      onError("Choose an image file");
                      event.target.value = "";
                      return;
                    }
                    if (file && file.size > MAX_GROUP_IMAGE_SIZE) {
                      onError("Group pictures cannot exceed 10 MB");
                      event.target.value = "";
                      return;
                    }
                    setPicture(file || null);
                    event.target.value = "";
                  }}
                />
              </label>
              {picture && (
                <button
                  type="button"
                  className="group-picture-save"
                  onClick={savePicture}
                  disabled={savingPicture}
                >
                  {savingPicture ? "Uploading..." : "Save photo"}
                </button>
              )}
              {conversation.groupAvatarUrl && (
                <button
                  type="button"
                  className="group-picture-remove"
                  onClick={clearPicture}
                  disabled={savingPicture}
                >
                  Remove photo
                </button>
              )}
            </div>
          )}
        </div>
        <h3>Members ({conversation.participants.length})</h3>
        <div className="group-member-list">
          {conversation.participants.map((person) => {
            const isSelf = person._id === user._id;
            const canRemove = isSelf || admin;
            const isGroupAdmin = (conversation.groupAdmins || []).some(
              (item) => idOf(item) === person._id,
            );
            return (
              <div className="group-member" key={person._id}>
                <Avatar
                  user={person}
                  size="small"
                  className="group-member-avatar"
                  onImageClick={openImagePreview}
                />
                <span className="group-member-name">
                  {person.username}{isSelf ? " (you)" : ""}
                </span>
                <small className="group-member-role" aria-hidden={!isGroupAdmin}>
                  {isGroupAdmin ? "Admin" : ""}
                </small>
                {canRemove && (
                  <button
                    type="button"
                    className="group-member-action"
                    onClick={() => removeMember(person)}
                  >
                    {isSelf ? "Leave" : "Remove"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {admin && (
          <div className="group-add-members">
            <label>Add members<input value={query} onChange={(event) => findUsers(event.target.value)} placeholder="Search people by name or email" /></label>
            {results.map((person) => (
              <button type="button" className="group-search-result" key={person._id} onClick={() => addMember(person)}>
                <Avatar user={person} size="small" />
                <span className="group-search-result-name">{person.username}</span>
                <span>Add</span>
              </button>
            ))}
          </div>
        )}
        {admin && (
          <form onSubmit={saveDetails} className="group-details-form">
            <label>Group name<input value={name} onChange={(event) => setName(event.target.value)} maxLength="80" required /></label>
            <label>Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength="500" rows="2" /></label>
            <button type="submit" disabled={saving}>{saving ? "Saving..." : "Save details"}</button>
          </form>
        )}
      </section>
    </div>
  );
}
