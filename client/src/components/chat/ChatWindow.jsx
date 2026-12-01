import { useAuth } from "../../hooks/useAuth.js";
import Avatar from "../common/Avatar.jsx";
import EmptyState from "../common/EmptyState.jsx";
import MessageInput from "./MessageInput.jsx";
import MessageList from "./MessageList.jsx";
import TypingIndicator from "./TypingIndicator.jsx";
import { useSocket } from "../../hooks/useSocket.js";
import { useImagePreview } from "../../context/ImagePreviewContext.jsx";
import { useState } from "react";
import GroupDetails from "./GroupDetails.jsx";

export default function ChatWindow({
  conversation,
  messages,
  typingUser,
  onSend,
  onUpload,
  uploadProgress,
  onTyping,
  onBack,
  onError,
  onEdit,
  onDeleteForMe,
  onDeleteForEveryone,
  onGroupUpdated,
}) {
  const { user } = useAuth();
  const { onlineUsers } = useSocket();
  const { openImagePreview } = useImagePreview();
  const [showGroupDetails, setShowGroupDetails] = useState(false);
  if (!conversation) {
    return (
      <main className="chat-main">
        <EmptyState title="Your conversations, together">
          Choose a chat or find someone new to get started.
        </EmptyState>
      </main>
    );
  }
  const other = conversation.participants.find(
    (person) => person._id !== user._id,
  );
  const title = conversation.isGroup
    ? conversation.groupName
    : other?.username || "Conversation";
  const conversationAvatar = conversation.isGroup
    ? { username: conversation.groupName, avatarUrl: conversation.groupAvatarUrl }
    : other || { username: title };
  const typingPerson = conversation.participants.find(
    (person) => person._id === typingUser,
  );
  const isOnline =
    !conversation.isGroup && Boolean(other && onlineUsers.includes(other._id));
  return (
    <main className="chat-main">
      <header className="chat-header">
        <button className="chat-back-button" type="button" onClick={onBack}>
          Back
        </button>
        <Avatar
          user={conversationAvatar}
          online={isOnline}
          onImageClick={openImagePreview}
        />
        <div>
          <strong>{title}</strong>
          <span>
            {isOnline
              ? "Online"
              : conversation.isGroup
                ? `${conversation.participants.length} members`
                : other?.lastSeen
                  ? "NexTalk"
                  : "Conversation"}
          </span>
        </div>
        {conversation.isGroup && (
          <button type="button" className="group-details-button" onClick={() => setShowGroupDetails(true)}>
            Group details
          </button>
        )}
      </header>
      <MessageList
        messages={messages}
        isGroup={conversation.isGroup}
        onEdit={onEdit}
        onDeleteForMe={onDeleteForMe}
        onDeleteForEveryone={onDeleteForEveryone}
        onError={onError}
      />
      <TypingIndicator
        visible={Boolean(typingUser && typingUser !== user._id)}
        username={typingPerson?.username}
      />
      <MessageInput
        onSend={onSend}
        onUpload={onUpload}
        uploadProgress={uploadProgress}
        onTyping={onTyping}
        onError={onError}
      />
      {showGroupDetails && (
        <GroupDetails
          conversation={conversation}
          onClose={() => setShowGroupDetails(false)}
          onUpdated={onGroupUpdated}
          onError={onError}
        />
      )}
    </main>
  );
}
