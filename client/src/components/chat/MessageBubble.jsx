import { useRef, useState } from "react";
import { formatTime } from "../../utils/formatTime.js";
import { getMediaUrl } from "../../api/conversationApi.js";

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
  const actionsRef = useRef(null);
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
      <div className={`message-bubble ${editing ? "is-editing" : ""}`}>
        <div className="message-content">
          {editing ? (
            <form className="message-edit-form" onSubmit={saveEdit}>
              <textarea
                value={content}
                onChange={(event) => setContent(event.target.value)}
                maxLength="5000"
                rows="3"
                autoFocus
              />
              <div className="message-edit-actions">
                <button
                  className="edit-cancel"
                  type="button"
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </button>
                <button
                  className="edit-save"
                  type="submit"
                  disabled={saving || !content.trim()}
                >
                  Save
                </button>
              </div>
            </form>
          ) : message.type === "text" || message.deletedForEveryone || !message.attachment?.fileId ? (
            <p className={message.deletedForEveryone ? "deleted-message" : ""}>
              {message.deletedForEveryone
                ? "This message was deleted"
                : message.content}
            </p>
          ) : message.type === "image" ? (
            <div className="message-attachment">
              <a href={getMediaUrl(message.attachment.fileId)} target="_blank" rel="noreferrer">
                <img
                  crossOrigin="use-credentials"
                  src={getMediaUrl(message.attachment.fileId)}
                  alt={message.attachment.filename}
                  loading="lazy"
                />
              </a>
              <a className="attachment-download" href={getMediaUrl(message.attachment.fileId, true)}>
                Download {message.attachment.filename}
              </a>
            </div>
          ) : message.type === "video" ? (
            <div className="message-attachment">
              <video
                crossOrigin="use-credentials"
                controls
                preload="metadata"
                src={getMediaUrl(message.attachment.fileId)}
              />
              <a className="attachment-download" href={getMediaUrl(message.attachment.fileId, true)}>
                Download {message.attachment.filename}
              </a>
            </div>
          ) : (
            <div className="message-attachment document-attachment">
              <span aria-hidden="true">▤</span>
              <a href={getMediaUrl(message.attachment.fileId, true)}>
                <strong>{message.attachment.filename}</strong>
                <small>{(message.attachment.size / 1024 / 1024).toFixed(2)} MB · Download</small>
              </a>
            </div>
          )}
        </div>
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
        <details ref={actionsRef} className="message-actions">
          <summary aria-label="Message options" title="Message options">
            <svg
              className="message-menu-icon"
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <circle cx="10" cy="4" r="1.6" />
              <circle cx="10" cy="10" r="1.6" />
              <circle cx="10" cy="16" r="1.6" />
            </svg>
          </summary>
          <div className="message-actions-menu">
            {own && message.type === "text" && !message.deletedForEveryone && (
              <button
                type="button"
                onClick={() => {
                  setContent(message.content);
                  setEditing(true);
                  actionsRef.current.open = false;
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
