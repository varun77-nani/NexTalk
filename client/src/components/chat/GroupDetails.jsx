import { useState } from "react";
import {
  addGroupMembers,
  removeGroupMember,
  updateGroup,
} from "../../api/conversationApi.js";
import { searchUsers } from "../../api/userApi.js";
import { useAuth } from "../../hooks/useAuth.js";
import Avatar from "../common/Avatar.jsx";

const idOf = (value) => (typeof value === "string" ? value : value?._id);

export default function GroupDetails({ conversation, onClose, onUpdated, onError }) {
  const { user } = useAuth();
  const [name, setName] = useState(conversation.groupName || "");
  const [description, setDescription] = useState(conversation.groupDescription || "");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [saving, setSaving] = useState(false);
  const admin = (conversation.groupAdmins || []).some((item) => idOf(item) === user._id);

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
          <h2 id="group-details-title">Group details</h2>
          <button type="button" onClick={onClose} aria-label="Close group details">×</button>
        </header>
        {admin && (
          <form onSubmit={saveDetails} className="group-details-form">
            <label>Group name<input value={name} onChange={(event) => setName(event.target.value)} maxLength="80" required /></label>
            <label>Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength="500" rows="2" /></label>
            <button type="submit" disabled={saving}>{saving ? "Saving..." : "Save details"}</button>
          </form>
        )}
        <h3>Members ({conversation.participants.length})</h3>
        <div className="group-member-list">
          {conversation.participants.map((person) => {
            const isSelf = person._id === user._id;
            const canRemove = isSelf || admin;
            return (
              <div className="group-member" key={person._id}>
                <Avatar user={person} size="small" />
                <span>{person.username}{isSelf ? " (you)" : ""}</span>
                {(conversation.groupAdmins || []).some((item) => idOf(item) === person._id) && <small>Admin</small>}
                {canRemove && <button type="button" onClick={() => removeMember(person)}>{isSelf ? "Leave" : "Remove"}</button>}
              </div>
            );
          })}
        </div>
        {admin && (
          <div className="group-add-members">
            <label>Add members<input value={query} onChange={(event) => findUsers(event.target.value)} placeholder="Search people by name or email" /></label>
            {results.map((person) => (
              <button type="button" className="group-search-result" key={person._id} onClick={() => addMember(person)}>
                <Avatar user={person} size="small" />{person.username}<span>Add</span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
