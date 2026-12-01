import { useEffect, useRef } from "react";
import { useAuth } from "../../hooks/useAuth.js";
import { useImagePreview } from "../../context/ImagePreviewContext.jsx";
import Avatar from "../common/Avatar.jsx";
import MessageBubble from "./MessageBubble.jsx";

const idOf = (value) => (typeof value === "string" ? value : value?._id);

export default function MessageList({
  messages,
  isGroup,
  onEdit,
  onDeleteForMe,
  onDeleteForEveryone,
  onError,
}) {
  const { user } = useAuth();
  const { openImagePreview } = useImagePreview();
  const bottomRef = useRef(null);
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);
  return (
    <div className="message-list">
      {messages.map((message, index) => {
        const senderId = idOf(message.senderId);
        const sender = message.senderId && typeof message.senderId === "object"
          ? message.senderId
          : { username: "Group member" };
        const own = senderId === user._id;
        const showSender =
          isGroup && (index === 0 || idOf(messages[index - 1].senderId) !== senderId);

        return (
          <div
            className={[
              "message-row",
              own ? "own" : "",
              isGroup ? "group-message-row" : "",
            ].filter(Boolean).join(" ")}
            key={message._id}
          >
            {isGroup && !own && (
              showSender ? (
                <Avatar
                  user={sender}
                  size="small"
                  className="group-message-avatar"
                  onImageClick={openImagePreview}
                />
              ) : (
                <span className="group-message-avatar-spacer" aria-hidden="true" />
              )
            )}
            <div className={isGroup ? "group-message-content" : undefined}>
              {showSender && (
                <span className={`group-sender-name ${own ? "own" : ""}`}>
                  {sender.username || "Group member"}
                </span>
              )}
              <MessageBubble
                message={message}
                own={own}
                onEdit={onEdit}
                onDeleteForMe={onDeleteForMe}
                onDeleteForEveryone={onDeleteForEveryone}
                onError={onError}
              />
            </div>
            {isGroup && own && (
              showSender ? (
                <Avatar
                  user={sender}
                  size="small"
                  className="group-message-avatar"
                  onImageClick={openImagePreview}
                />
              ) : (
                <span className="group-message-avatar-spacer" aria-hidden="true" />
              )
            )}
          </div>
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
}
