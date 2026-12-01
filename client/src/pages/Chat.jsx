import { useState } from "react";
import Sidebar from "../components/chat/Sidebar.jsx";
import ChatWindow from "../components/chat/ChatWindow.jsx";
import Loader from "../components/common/Loader.jsx";
import { ImagePreviewProvider } from "../context/ImagePreviewContext.jsx";
import { useChat } from "../hooks/useChat.js";

export default function Chat() {
  const chat = useChat();
  const [pageError, setPageError] = useState("");
  if (chat.loading) return <Loader label="Loading your chats..." />;
  return (
    <ImagePreviewProvider>
      <main
        className={`chat-layout ${chat.activeConversation ? "has-active-conversation" : ""}`}
      >
        <Sidebar
          conversations={chat.conversations}
          activeConversation={chat.activeConversation}
          onSelect={chat.setActiveConversation}
          onRefresh={chat.loadConversations}
          onError={setPageError}
        />
        <ChatWindow
          conversation={chat.activeConversation}
          messages={chat.messages}
          typingUser={chat.typingUser}
          onSend={chat.sendMessage}
          onUpload={chat.sendFile}
          uploadProgress={chat.uploadProgress}
          onTyping={chat.updateTyping}
          onBack={() => chat.setActiveConversation(null)}
          onError={setPageError}
          onEdit={(messageId, content) =>
            chat.updateMessage("message:edit", { messageId, content })
          }
          onDeleteForMe={(messageId) =>
            chat.updateMessage("message:delete-for-me", { messageId })
          }
          onDeleteForEveryone={(messageId) =>
            chat.updateMessage("message:delete-for-everyone", { messageId })
          }
          onGroupUpdated={(conversation) => {
            chat.setActiveConversation(conversation);
            chat.loadConversations();
          }}
        />
        {(pageError || chat.error) && (
          <div className="toast" role="alert">
            {pageError || chat.error}
          </div>
        )}
        {chat.incomingNotification && (
          <button
            type="button"
            className="toast incoming-notification"
            onClick={() => {
              const conversation = chat.conversations.find(
                (item) => item._id === chat.incomingNotification.conversationId,
              );
              if (conversation) chat.setActiveConversation(conversation);
              chat.dismissNotification();
            }}
          >
            <strong>{chat.incomingNotification.title}</strong>
            <span>{chat.incomingNotification.preview}</span>
          </button>
        )}
      </main>
    </ImagePreviewProvider>
  );
}
