import Avatar from "../common/Avatar.jsx";
import { formatTime } from "../../utils/formatTime.js";
import { useSocket } from "../../hooks/useSocket.js";
import { useImagePreview } from "../../context/ImagePreviewContext.jsx";

export default function ConversationItem({
  conversation,
  currentUserId,
  active,
  onClick,
}) {
  const { onlineUsers } = useSocket();
  const { openImagePreview } = useImagePreview();
  const other = conversation.participants.find(
    (user) => user._id !== currentUserId,
  );
  const isOnline =
    !conversation.isGroup && Boolean(other && onlineUsers.includes(other._id));
  const title = conversation.isGroup
    ? conversation.groupName
    : other?.username || "Conversation";
  const avatarUser = conversation.isGroup
    ? { username: title, avatarUrl: conversation.groupAvatarUrl }
    : other || { username: title };
  const lastMessagePreview = conversation.lastMessage?.deletedForEveryone
    ? "This message was deleted"
    : conversation.lastMessage?.content || "Start a conversation";
  const preview = conversation.isGroup && conversation.lastMessage?.senderId?.username
    ? `${conversation.lastMessage.senderId.username}: ${lastMessagePreview}`
    : lastMessagePreview;
  return (
    <div
      className={`conversation-item ${active ? "active" : ""}`}
      onClick={onClick}
    >
      <Avatar
        user={avatarUser}
        online={isOnline}
        onImageClick={openImagePreview}
      />
      <button type="button" className="conversation-item-open">
        <span className="conversation-copy">
          <strong>{title}</strong>
          <span>
            {preview}
          </span>
        </span>
        {conversation.unreadCount > 0 && (
          <span className="unread-count" aria-label={`${conversation.unreadCount} unread messages`}>
            {conversation.unreadCount}
          </span>
        )}
        <time>
          {formatTime(
            conversation.lastMessage?.createdAt || conversation.updatedAt,
          )}
        </time>
      </button>
    </div>
  );
}
