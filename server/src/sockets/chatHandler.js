import mongoose from "mongoose";
import Conversation from "../models/Conversation.js";
import * as messageService from "../services/messageService.js";

function emitToConversationParticipants(
  io,
  conversationId,
  participants,
  event,
  payload,
) {
  let recipients = io.to(`conv:${conversationId}`);
  for (const participantId of participants) {
    recipients = recipients.to(`user:${participantId}`);
  }
  recipients.emit(event, payload);
}

export function registerChatHandlers(io, socket) {
  const userRoom = `user:${socket.user.id}`;
  const alreadyOnline = io.sockets.adapter.rooms.has(userRoom);
  socket.join(userRoom);
  if (!alreadyOnline) io.emit("presence:online", { userId: socket.user.id });
  const onlineUserIds = [...io.sockets.adapter.rooms.keys()]
    .filter((room) => room.startsWith("user:"))
    .map((room) => room.slice("user:".length));
  socket.emit("presence:list", { userIds: onlineUserIds });

  socket.on(
    "conversation:join",
    async (payload = {}, acknowledge = () => {}) => {
      const conversationId = payload?.conversationId;
      const reply = typeof acknowledge === "function" ? acknowledge : () => {};
      try {
        if (!mongoose.isValidObjectId(conversationId)) {
          return reply({ error: "Conversation not found" });
        }
        const conversation = await Conversation.findOne({
          _id: conversationId,
          participants: socket.user.id,
        })
          .select("participants")
          .lean();
        if (!conversation) return reply({ error: "Conversation not found" });
        const room = `conv:${conversationId}`;
        await socket.join(room);
        await messageService.markConversationRead(conversationId, socket.user.id);
        emitToConversationParticipants(
          io,
          conversationId,
          conversation.participants,
          "message:read",
          { conversationId, userId: socket.user.id },
        );
        reply({ ok: true });
      } catch (error) {
        console.error("Could not join conversation", error);
        reply({ error: "Could not join conversation" });
      }
    },
  );

  socket.on("conversation:leave", (payload = {}) => {
    const conversationId = payload?.conversationId;
    if (mongoose.isValidObjectId(conversationId)) {
      socket.leave(`conv:${conversationId}`);
    }
  });

  socket.on("message:send", async (payload = {}, acknowledge = () => {}) => {
    const reply = typeof acknowledge === "function" ? acknowledge : () => {};
    try {
      const message = await messageService.createMessage({
        conversationId: payload?.conversationId,
        senderId: socket.user.id,
        content: payload?.content,
      });
      const conversation = await Conversation.findById(payload.conversationId)
        .select("participants")
        .lean();
      let updatedMessage = message;
      for (const participantId of conversation.participants) {
        if (participantId.toString() === socket.user.id.toString()) continue;
        const participantSockets = await io
          .in(`user:${participantId}`)
          .fetchSockets();
        const isViewing = participantSockets.some((participantSocket) =>
          participantSocket.rooms.has(`conv:${payload.conversationId}`),
        );
        if (isViewing) {
          updatedMessage = await messageService.markMessageRead(
            message._id,
            participantId,
          );
        }
      }
      emitToConversationParticipants(
        io,
        payload.conversationId,
        conversation.participants,
        "message:new",
        updatedMessage,
      );
      reply({ ok: true, message: updatedMessage });
    } catch (error) {
      const isClientError = error.statusCode >= 400 && error.statusCode < 500;
      if (!isClientError) console.error("Could not send message", error);
      const message = isClientError ? error.message : "Could not send message";
      reply({ error: message });
      socket.emit("message:error", { message });
    }
  });

  socket.on("message:edit", async (payload = {}, acknowledge = () => {}) => {
    const reply = typeof acknowledge === "function" ? acknowledge : () => {};
    try {
      const message = await messageService.editMessage({
        messageId: payload?.messageId,
        userId: socket.user.id,
        content: payload?.content,
      });
      const conversation = await Conversation.findById(message.conversationId)
        .select("participants")
        .lean();
      emitToConversationParticipants(
        io,
        message.conversationId,
        conversation.participants,
        "message:updated",
        message,
      );
      reply({ ok: true, message });
    } catch (error) {
      if (!error.statusCode || error.statusCode >= 500) {
        console.error("Could not edit message", error);
      }
      reply({
        error: error.statusCode ? error.message : "Could not edit message",
      });
    }
  });

  socket.on(
    "message:delete-for-me",
    async (payload = {}, acknowledge = () => {}) => {
      const reply = typeof acknowledge === "function" ? acknowledge : () => {};
      try {
        const result = await messageService.deleteMessageForMe({
          messageId: payload?.messageId,
          userId: socket.user.id,
        });
        io.to(userRoom).emit("message:deleted-for-me", {
          ...result,
          userId: socket.user.id,
        });
        reply({ ok: true });
      } catch (error) {
        if (!error.statusCode || error.statusCode >= 500) {
          console.error("Could not delete message for me", error);
        }
        reply({
          error: error.statusCode
            ? error.message
            : "Could not delete message",
        });
      }
    },
  );

  socket.on(
    "message:delete-for-everyone",
    async (payload = {}, acknowledge = () => {}) => {
      const reply = typeof acknowledge === "function" ? acknowledge : () => {};
      try {
        const message = await messageService.deleteMessageForEveryone({
          messageId: payload?.messageId,
          userId: socket.user.id,
        });
        const conversation = await Conversation.findById(message.conversationId)
          .select("participants")
          .lean();
        emitToConversationParticipants(
          io,
          message.conversationId,
          conversation.participants,
          "message:updated",
          message,
        );
        reply({ ok: true, message });
      } catch (error) {
        if (!error.statusCode || error.statusCode >= 500) {
          console.error("Could not delete message for everyone", error);
        }
        reply({
          error: error.statusCode
            ? error.message
            : "Could not delete message",
        });
      }
    },
  );

  for (const event of ["typing:start", "typing:stop"]) {
    socket.on(event, (payload = {}) => {
      const conversationId = payload?.conversationId;
      const room = `conv:${conversationId}`;
      if (!mongoose.isValidObjectId(conversationId) || !socket.rooms.has(room))
        return;
      socket.to(room).emit("typing:update", {
        conversationId,
        userId: socket.user.id,
        isTyping: event === "typing:start",
      });
    });
  }

  socket.on("disconnecting", () => {
    const sockets = io.sockets.adapter.rooms.get(userRoom);
    if (sockets?.size === 1) {
      socket.broadcast.emit("presence:offline", { userId: socket.user.id });
    }
  });
}
