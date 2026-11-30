import { useState } from "react";
import { formatTime } from "../../utils/formatTime.js";

const idOf = (value) => (typeof value === "string" ? value : value?._id);

export default function MessageBubble({
  message,
  own,
  onEdit,
  onDeleteForMe,
  onDeleteForEveryone,
  onError,
}) {
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState(message.content);
  const [saving, setSaving] = useState(false);
  const read =
    own &&
    (message.readBy || []).some((id) => idOf(id) !== idOf(message.senderId));

  async function saveEdit(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await onEdit(message._id, content);
      setEditing(false);
    } catch (error) {
      onError(error.message || "Could not edit message");
    } finally {
      setSaving(false);
    }
  }

  async function deleteMessage(action) {
    try {
      await action(message._id);
    } catch (error) {
      onError(error.message || "Could not delete message");
    }
  }

  return (
    <div className={`message-row ${own ? "own" : ""}`}>
      <div className="message-bubble">
        {editing ? (
          <form className="message-edit-form" onSubmit={saveEdit}>
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              maxLength="5000"
              rows="3"
              autoFocus
            />
            <div>
              <button type="button" onClick={() => setEditing(false)}>
                Cancel
              </button>
              <button type="submit" disabled={saving || !content.trim()}>
                Save
              </button>
            </div>
          </form>
        ) : (
          <p className={message.deletedForEveryone ? "deleted-message" : ""}>
            {message.deletedForEveryone
              ? "This message was deleted"
              : message.content}
          </p>
        )}
        <div className="message-meta">
          {message.editedAt && !message.deletedForEveryone && (
            <span className="edited-label">Edited</span>
          )}
          <time>{formatTime(message.createdAt)}</time>
          {own && !message.deletedForEveryone && (
            <span
              className={`message-status ${read ? "is-read" : ""}`}
              aria-label={read ? "Read" : "Sent"}
              title={read ? "Read" : "Sent"}
            >
              {read ? "✓✓" : "✓"}
            </span>
          )}
        </div>
        <details className="message-actions">
          <summary aria-label="Message options">•••</summary>
          <div className="message-actions-menu">
            {own && message.type === "text" && !message.deletedForEveryone && (
              <button
                type="button"
                onClick={() => {
                  setContent(message.content);
                  setEditing(true);
                }}
              >
                Edit
              </button>
            )}
            <button type="button" onClick={() => deleteMessage(onDeleteForMe)}>
              Delete for me
            </button>
            {own && !message.deletedForEveryone && (
              <button
                type="button"
                onClick={() => deleteMessage(onDeleteForEveryone)}
              >
                Delete for everyone
              </button>
            )}
          </div>
        </details>
      </div>
    </div>
  );
}
