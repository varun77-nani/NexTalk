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
  const { user } = useAuth();
  const [conversations, setConversations] = useState([]);
  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [typingUser, setTypingUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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
    const onNewMessage = (message) => {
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
    return () => {
      socket.off("message:new", onNewMessage);
      socket.off("message:updated", onMessageUpdated);
      socket.off("message:deleted-for-me", onDeletedForMe);
      socket.off("message:read", onMessageRead);
    };
  }, [activeConversation, loadConversations, socket, user]);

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
    setActiveConversation: openConversation,
    sendMessage,
    updateMessage,
    updateTyping,
    loadConversations,
  };
}
