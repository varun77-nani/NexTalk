import { useRef, useState } from "react";
import { createConversation, createGroup } from "../../api/conversationApi.js";
import { searchUsers } from "../../api/userApi.js";
import { useAuth } from "../../hooks/useAuth.js";
import Avatar from "../common/Avatar.jsx";
import ConversationItem from "./ConversationItem.jsx";
import { useSocket } from "../../hooks/useSocket.js";

export default function Sidebar({
  conversations,
  activeConversation,
  onSelect,
  onRefresh,
  onError,
}) {
  const { user, logout } = useAuth();
  const { onlineUsers } = useSocket();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [savingGroup, setSavingGroup] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState(
    typeof window !== "undefined" && "Notification" in window
      ? window.Notification.permission
      : "unsupported",
  );
  const searchRequest = useRef(0);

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
      const conversation = await createGroup({
        name: groupName,
        memberIds: selectedMembers,
      });
      await onRefresh();
      onSelect(conversation);
      setCreatingGroup(false);
      setGroupName("");
      setSelectedMembers([]);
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
        <Avatar user={user} />
        <span>{user.username}</span>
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
        <div className="search-results">
          {results.map((person) => {
            const selected = selectedMembers.includes(person._id);
            return (
              <button
                key={person._id}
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
                <span>{person.username}</span>
                {creatingGroup && <span>{selected ? "Selected" : "Add"}</span>}
              </button>
            );
          })}
        </div>
      )}
      {creatingGroup ? (
        <form className="group-create-form" onSubmit={submitGroup}>
          <input
            aria-label="Group name"
            placeholder="Group name"
            maxLength="80"
            value={groupName}
            onChange={(event) => setGroupName(event.target.value)}
            required
          />
          <p>{selectedMembers.length} member{selectedMembers.length === 1 ? "" : "s"} selected</p>
          <button type="submit" disabled={savingGroup || !groupName.trim() || !selectedMembers.length}>
            {savingGroup ? "Creating..." : "Create group"}
          </button>
          <button type="button" onClick={() => setCreatingGroup(false)}>Cancel</button>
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
    </aside>
  );
}
