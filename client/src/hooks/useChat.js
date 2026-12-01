import { useCallback, useEffect, useState } from "react";
import * as conversationApi from "../api/conversationApi.js";
import { useSocket } from "./useSocket.js";
import { useAuth } from "./useAuth.js";

const idOf = (value) => (typeof value === "string" ? value : value?._id);

function mergeMessages(current, items) {
  const currentById = new Map(current.map((message) => [message._id, message]));
  const historyIds = new Set(items.map((message) => message._id));
  return [
    ...items.map((message) => currentById.get(message._id) || message),
    ...current.filter((message) => !historyIds.has(message._id)),
  ];
}

export function useChat() {
  const { socket } = useSocket();
  const { user, refreshUser } = useAuth();
  const [conversations, setConversations] = useState([]);
  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [typingUser, setTypingUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [incomingNotification, setIncomingNotification] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(null);

  const loadConversations = useCallback(async () => {
    try {
      setConversations(await conversationApi.getConversations());
      setError("");
    } catch (requestError) {
      setError(
        requestError.response?.data?.message || "Could not load conversations",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!incomingNotification) return undefined;
    const timer = window.setTimeout(() => setIncomingNotification(null), 6000);
    return () => window.clearTimeout(timer);
  }, [incomingNotification]);

  useEffect(() => {
    const openConversation = (event) => {
      const conversationId = event.detail?.conversationId;
      const conversation = conversations.find((item) => item._id === conversationId);
      if (conversation) setActiveConversation(conversation);
    };
    window.addEventListener("nextalk:open-conversation", openConversation);
    return () => window.removeEventListener("nextalk:open-conversation", openConversation);
  }, [conversations]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!activeConversation) {
      setMessages([]);
      return undefined;
    }
    let active = true;
    const conversationId = activeConversation._id;
    setMessages([]);
    conversationApi
      .getMessages(conversationId)
      .then((items) => {
        if (!active) return;
        setMessages((current) => mergeMessages(current, items));
      })
      .catch((requestError) => {
        if (active)
          setError(
            requestError.response?.data?.message || "Could not load messages",
          );
      });
    const joinConversation = () => {
      socket.emit("conversation:join", { conversationId }, (result) => {
        if (result?.error && active) setError(result.error);
        else if (!result?.error && !active) {
          socket.emit("conversation:leave", { conversationId });
        } else if (!result?.error) {
          conversationApi
            .getMessages(conversationId)
            .then((items) => {
              if (active) setMessages((current) => mergeMessages(current, items));
            })
            .catch((requestError) => {
              if (active)
                setError(
                  requestError.response?.data?.message ||
                    "Could not refresh messages",
                );
            });
        }
      });
    };
    const onTyping = (event) => {
      if (event.conversationId === conversationId)
        setTypingUser(event.isTyping ? event.userId : null);
    };
    socket.on("typing:update", onTyping);
    socket.on("connect", joinConversation);
    if (socket.connected) joinConversation();
    return () => {
      active = false;
      socket.off("connect", joinConversation);
      if (socket.connected)
        socket.emit("conversation:leave", { conversationId });
      socket.off("typing:update", onTyping);
      setTypingUser(null);
    };
  }, [activeConversation, socket, loadConversations]);

  useEffect(() => {
    const onConversationUpdated = (conversation) => {
      setConversations((current) => {
        const found = current.some((item) => item._id === conversation._id);
        return found
          ? current.map((item) => item._id === conversation._id ? { ...item, ...conversation } : item)
          : [conversation, ...current];
      });
      setActiveConversation((current) =>
        current?._id === conversation._id ? { ...current, ...conversation } : current,
      );
    };
    const onConversationRemoved = ({ conversationId }) => {
      setConversations((current) => current.filter((item) => item._id !== conversationId));
      setActiveConversation((current) => current?._id === conversationId ? null : current);
    };
    const onUserUpdated = (profile) => {
      const updatePerson = (person) =>
        idOf(person) === profile._id
          ? { ...(typeof person === "object" ? person : {}), ...profile }
          : person;
      const updateConversation = (conversation) => ({
        ...conversation,
        participants: (conversation.participants || []).map(updatePerson),
        groupAdmins: (conversation.groupAdmins || []).map(updatePerson),
        lastMessage: conversation.lastMessage
          ? { ...conversation.lastMessage, senderId: updatePerson(conversation.lastMessage.senderId) }
          : conversation.lastMessage,
      });
      setConversations((current) => current.map(updateConversation));
      setActiveConversation((current) =>
        current && (current.participants || []).some((person) => idOf(person) === profile._id)
          ? updateConversation(current)
          : current,
      );
      setMessages((current) =>
        current.map((message) =>
          idOf(message.senderId) === profile._id
            ? { ...message, senderId: updatePerson(message.senderId) }
            : message,
        ),
      );
      if (profile._id === user?._id) refreshUser();
    };
    const onNewMessage = (message) => {
      const conversationId = idOf(message.conversationId);
      const senderId = idOf(message.senderId);
      if (message.conversationId === activeConversation?._id) {
        setMessages((current) => {
          const existingIndex = current.findIndex(
            (item) => item._id === message._id,
          );
          if (existingIndex < 0) return [...current, message];
          return current.map((item, index) =>
            index === existingIndex ? { ...item, ...message } : item,
          );
        });
      }
      const isAnotherUser = senderId !== user?._id;
      const isCurrentConversation = conversationId === activeConversation?._id;
      if (isAnotherUser && (!isCurrentConversation || document.hidden)) {
        const conversation = conversations.find((item) => item._id === conversationId);
        const groupName = conversation?.isGroup ? conversation.groupName : "";
        const senderName = typeof message.senderId === "object"
          ? message.senderId?.username
          : conversation?.participants?.find((person) => person._id === senderId)?.username;
        const title = groupName || senderName || "New message";
        const preview = message.deletedForEveryone
          ? "This message was deleted"
          : message.content || "Sent an attachment";
        if (!isCurrentConversation) {
          setIncomingNotification({
            conversationId,
            title: groupName && senderName ? `${senderName} · ${groupName}` : title,
            preview: groupName && senderName ? `${senderName}: ${preview}` : preview,
          });
        }
        if (window.Notification?.permission === "granted" && document.hidden) {
          const browserNotification = new window.Notification(title, {
            body: groupName && senderName ? `${senderName}: ${preview}` : preview,
            tag: `nextalk-${conversationId}`,
          });
          browserNotification.onclick = () => {
            window.focus();
            window.dispatchEvent(new CustomEvent("nextalk:open-conversation", { detail: { conversationId } }));
            browserNotification.close();
          };
        }
      }
      loadConversations();
    };
    const onMessageUpdated = (message) => {
      if (message.conversationId === activeConversation?._id) {
        setMessages((current) =>
          current.map((item) =>
            item._id === message._id ? { ...item, ...message } : item,
          ),
        );
      }
      loadConversations();
    };
    const onDeletedForMe = ({ messageId, conversationId, userId }) => {
      if (userId === user?._id && conversationId === activeConversation?._id) {
        setMessages((current) =>
          current.filter((message) => message._id !== messageId),
        );
      }
      loadConversations();
    };
    const onMessageRead = ({ conversationId, userId }) => {
      if (conversationId === activeConversation?._id) {
        setMessages((current) =>
          current.map((message) => {
            if (idOf(message.senderId) === userId) return message;
            const readBy = (message.readBy || []).map(idOf);
            return readBy.includes(userId)
              ? message
              : { ...message, readBy: [...(message.readBy || []), userId] };
          }),
        );
      }
      loadConversations();
    };
    socket.on("message:new", onNewMessage);
    socket.on("message:updated", onMessageUpdated);
    socket.on("message:deleted-for-me", onDeletedForMe);
    socket.on("message:read", onMessageRead);
    socket.on("conversation:updated", onConversationUpdated);
    socket.on("conversation:removed", onConversationRemoved);
    socket.on("user:updated", onUserUpdated);
    return () => {
      socket.off("message:new", onNewMessage);
      socket.off("message:updated", onMessageUpdated);
      socket.off("message:deleted-for-me", onDeletedForMe);
      socket.off("message:read", onMessageRead);
      socket.off("conversation:updated", onConversationUpdated);
      socket.off("conversation:removed", onConversationRemoved);
      socket.off("user:updated", onUserUpdated);
    };
  }, [activeConversation, conversations, loadConversations, refreshUser, socket, user]);

  const sendMessage = useCallback(
    (content) =>
      new Promise((resolve, reject) => {
        if (!activeConversation)
          return reject(new Error("Choose a conversation first"));
        socket.emit(
          "message:send",
          { conversationId: activeConversation._id, content },
          (result) => {
            if (result?.error) reject(new Error(result.error));
            else if (!result?.message?._id)
              reject(new Error("Could not send message"));
            else {
              setMessages((current) =>
                current.some((item) => item._id === result.message._id)
                  ? current
                  : [...current, result.message],
              );
              resolve(result.message);
            }
          },
        );
      }),
    [activeConversation, socket],
  );

  const sendFile = useCallback(
    async (file) => {
      if (!activeConversation) throw new Error("Choose a conversation first");
      setUploadProgress(0);
      try {
        const message = await conversationApi.uploadMessageFile(
          activeConversation._id,
          file,
          setUploadProgress,
        );
        setMessages((current) =>
          current.some((item) => item._id === message._id)
            ? current
            : [...current, message],
        );
        setUploadProgress(100);
        window.setTimeout(() => setUploadProgress(null), 900);
        return message;
      } catch (requestError) {
        setUploadProgress(null);
        throw new Error(
          requestError.response?.data?.message || "Could not upload file",
        );
      }
    },
    [activeConversation],
  );

  const updateTyping = useCallback(
    (isTyping) => {
      if (!activeConversation) return;
      socket.emit(isTyping ? "typing:start" : "typing:stop", {
        conversationId: activeConversation._id,
      });
    },
    [activeConversation, socket],
  );

  const openConversation = useCallback(async (conversation) => {
    setActiveConversation(conversation);
    if (conversation) {
      setConversations((current) =>
        current.map((item) =>
          item._id === conversation._id ? { ...item, unreadCount: 0 } : item,
        ),
      );
    }
    setError("");
  }, []);

  const updateMessage = useCallback(
    (event, payload) =>
      new Promise((resolve, reject) => {
        socket.emit(event, payload, (result) => {
          if (result?.error) return reject(new Error(result.error));
          if (result?.message) {
            setMessages((current) =>
              current.map((message) =>
                message._id === result.message._id
                  ? { ...message, ...result.message }
                  : message,
              ),
            );
          } else if (event === "message:delete-for-me") {
            setMessages((current) =>
              current.filter((message) => message._id !== payload.messageId),
            );
          }
          loadConversations();
          resolve(result);
        });
      }),
    [loadConversations, socket],
  );

  return {
    conversations,
    activeConversation,
    messages,
    typingUser,
    loading,
    error,
    incomingNotification,
    uploadProgress,
    dismissNotification: () => setIncomingNotification(null),
    setActiveConversation: openConversation,
    sendMessage,
    sendFile,
    updateMessage,
    updateTyping,
    loadConversations,
  };
}
