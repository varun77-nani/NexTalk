import { useEffect, useRef, useState } from "react";
import {
  createConversation,
  createGroup,
  uploadGroupAvatar,
} from "../../api/conversationApi.js";
import { searchUsers } from "../../api/userApi.js";
import { useAuth } from "../../hooks/useAuth.js";
import { useImagePreview } from "../../context/ImagePreviewContext.jsx";
import Avatar from "../common/Avatar.jsx";
import ConversationItem from "./ConversationItem.jsx";
import ProfileSettings from "./ProfileSettings.jsx";
import { useSocket } from "../../hooks/useSocket.js";

const MAX_GROUP_IMAGE_SIZE = 10 * 1024 * 1024;

export default function Sidebar({
  conversations,
  activeConversation,
  onSelect,
  onRefresh,
  onError,
}) {
  const { user, logout } = useAuth();
  const { openImagePreview } = useImagePreview();
  const { onlineUsers } = useSocket();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [groupPicture, setGroupPicture] = useState(null);
  const [groupPicturePreview, setGroupPicturePreview] = useState("");
  const [savingGroup, setSavingGroup] = useState(false);
  const [showProfileSettings, setShowProfileSettings] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState(
    typeof window !== "undefined" && "Notification" in window
      ? window.Notification.permission
      : "unsupported",
  );
  const searchRequest = useRef(0);

  useEffect(() => {
    if (!groupPicture) {
      setGroupPicturePreview("");
      return undefined;
    }
    const previewUrl = URL.createObjectURL(groupPicture);
    setGroupPicturePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [groupPicture]);

  async function handleSearch(value) {
    setQuery(value);
    const requestId = ++searchRequest.current;
    if (!value.trim()) return setResults([]);
    try {
      const users = await searchUsers(value);
      if (requestId === searchRequest.current) setResults(users);
    } catch (error) {
      if (requestId === searchRequest.current) {
        onError(error.response?.data?.message || "User search failed");
      }
    }
  }

  async function startConversation(person) {
    try {
      const conversation = await createConversation(person._id);
      await onRefresh();
      onSelect(conversation);
      searchRequest.current += 1;
      setQuery("");
      setResults([]);
    } catch (error) {
      onError(error.response?.data?.message || "Could not start conversation");
    }
  }

  async function submitGroup(event) {
    event.preventDefault();
    if (!groupName.trim() || !selectedMembers.length || savingGroup) return;
    setSavingGroup(true);
    try {
      let conversation = await createGroup({
        name: groupName,
        memberIds: selectedMembers,
      });
      if (groupPicture) {
        try {
          conversation = await uploadGroupAvatar(conversation._id, groupPicture);
        } catch (pictureError) {
          await onRefresh();
          onSelect(conversation);
          setCreatingGroup(false);
          setGroupName("");
          setSelectedMembers([]);
          setGroupPicture(null);
          setQuery("");
          setResults([]);
          onError(
            `Group created, but its picture could not be uploaded. You can try again in Group details. ${
              pictureError.response?.data?.message || ""
            }`.trim(),
          );
          return;
        }
      }
      await onRefresh();
      onSelect(conversation);
      setCreatingGroup(false);
      setGroupName("");
      setSelectedMembers([]);
      setGroupPicture(null);
      setQuery("");
      setResults([]);
    } catch (error) {
      onError(error.response?.data?.message || "Could not create group");
    } finally {
      setSavingGroup(false);
    }
  }

  async function enableNotifications() {
    if (!("Notification" in window)) return;
    const permission = await window.Notification.requestPermission();
    setNotificationPermission(permission);
  }

  function chooseGroupPicture(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.type && !file.type.startsWith("image/")) {
      onError("Choose an image file");
      event.target.value = "";
      return;
    }
    if (file.size > MAX_GROUP_IMAGE_SIZE) {
      onError("Group pictures cannot exceed 10 MB");
      event.target.value = "";
      return;
    }
    setGroupPicture(file);
    event.target.value = "";
  }

  return (
    <aside className="sidebar">
      <header className="sidebar-header">
        <div className="brand">
          <span className="brand-mark">N</span>
          <strong>NexTalk</strong>
        </div>
        <button className="text-button" onClick={logout}>
          Sign out
        </button>
      </header>
      <div className="profile-summary">
        <Avatar user={user} onImageClick={openImagePreview} />
        <div className="profile-summary-copy">
          <span className="profile-summary-name">{user.username}</span>
          <button
            type="button"
            className="profile-settings-trigger"
            onClick={() => setShowProfileSettings(true)}
          >
            Profile settings
          </button>
        </div>
      </div>
      {notificationPermission !== "granted" && (
        <button
          type="button"
          className="notification-enable-button"
          onClick={enableNotifications}
          disabled={notificationPermission === "unsupported" || notificationPermission === "denied"}
          title={notificationPermission === "denied" ? "Allow notifications in your browser settings" : undefined}
        >
          {notificationPermission === "denied"
            ? "Notifications blocked in browser"
            : notificationPermission === "unsupported"
              ? "Browser notifications unavailable"
              : "Enable browser notifications"}
        </button>
      )}
      <label className="search-label">
        <span>{creatingGroup ? "Add people to your group" : "Find people"}</span>
        <input
          value={query}
          maxLength={100}
          onChange={(event) => handleSearch(event.target.value)}
          placeholder="Search by name or email"
        />
      </label>
      {results.length > 0 && (
        <div className={`search-results ${creatingGroup ? "group-member-results" : ""}`}>
          {results.map((person) => {
            const selected = selectedMembers.includes(person._id);
            return (
              <button
                key={person._id}
                className={`search-result ${creatingGroup && selected ? "is-selected" : ""}`}
                aria-pressed={creatingGroup ? selected : undefined}
                onClick={() =>
                  creatingGroup
                    ? setSelectedMembers((members) =>
                        selected
                          ? members.filter((id) => id !== person._id)
                          : [...members, person._id],
                      )
                    : startConversation(person)
                }
              >
                <Avatar user={person} size="small" online={onlineUsers.includes(person._id)} />
                <span className="search-result-name">{person.username}</span>
                {creatingGroup && (
                  <span className="search-result-status">{selected ? "Selected" : "Add"}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {creatingGroup ? (
        <form className="group-create-form" onSubmit={submitGroup}>
          <div className="group-create-picture">
            <Avatar
              user={{
                username: groupName || "New group",
                avatarUrl: groupPicturePreview,
              }}
              className="group-create-avatar"
              onImageClick={openImagePreview}
            />
            <div className="group-create-picture-actions">
              <label className="group-picture-upload">
                {groupPicture ? "Change photo" : "Add group photo"}
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.gif,.webp"
                  disabled={savingGroup}
                  onChange={chooseGroupPicture}
                />
              </label>
              {groupPicture && (
                <button
                  type="button"
                  className="group-create-picture-remove"
                  onClick={() => setGroupPicture(null)}
                  disabled={savingGroup}
                >
                  Remove
                </button>
              )}
            </div>
          </div>
          <input
            aria-label="Group name"
            placeholder="Group name"
            maxLength="80"
            value={groupName}
            onChange={(event) => setGroupName(event.target.value)}
            required
          />
          <p>{selectedMembers.length} member{selectedMembers.length === 1 ? "" : "s"} selected</p>
          <div className="group-create-actions">
            <button type="submit" disabled={savingGroup || !groupName.trim() || !selectedMembers.length}>
              {savingGroup ? "Creating..." : "Create group"}
            </button>
            <button
              type="button"
              className="group-create-cancel"
              onClick={() => setCreatingGroup(false)}
              disabled={savingGroup}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="section-heading">
          <h2 className="section-title">Messages</h2>
          <button type="button" className="new-group-button" onClick={() => setCreatingGroup(true)}>New group</button>
        </div>
      )}
      <div className="conversation-list">
        {conversations.map((conversation) => (
          <ConversationItem
            key={conversation._id}
            conversation={conversation}
            currentUserId={user._id}
            active={conversation._id === activeConversation?._id}
            onClick={() => onSelect(conversation)}
          />
        ))}
        {!conversations.length && (
          <p className="sidebar-hint">Search for someone to start chatting.</p>
        )}
      </div>
      {showProfileSettings && (
        <ProfileSettings onClose={() => setShowProfileSettings(false)} />
      )}
    </aside>
  );
}
