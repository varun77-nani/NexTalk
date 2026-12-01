import mongoose from "mongoose";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import ApiError from "../utils/ApiError.js";

async function requireParticipant(conversationId, userId) {
  if (!mongoose.isValidObjectId(conversationId))
    throw new ApiError(400, "Invalid conversation ID");
  const conversation = await Conversation.findOne({
    _id: conversationId,
    participants: userId,
  });
  if (!conversation) throw new ApiError(404, "Conversation not found");
  return conversation;
}

export async function createMessage({ conversationId, senderId, content }) {
  if (typeof content !== "string" || !content.trim()) {
    throw new ApiError(400, "Message content is required");
  }
  const trimmedContent = content.trim();
  if (trimmedContent.length > 5000)
    throw new ApiError(400, "Message is too long");
  const conversation = await requireParticipant(conversationId, senderId);
  const message = await Message.create({
    conversationId,
    senderId,
    content: trimmedContent,
    type: "text",
    readBy: [senderId],
  });
  conversation.lastMessage = message._id;
  await conversation.save();
  return message.populate("senderId", "username avatarUrl");
}

export async function createMediaMessage({
  conversationId,
  senderId,
  attachment,
}) {
  const conversation = await requireParticipant(conversationId, senderId);
  const message = await Message.create({
    conversationId,
    senderId,
    content: attachment.filename,
    type: attachment.type,
    attachment: {
      fileId: attachment.fileId,
      filename: attachment.filename,
      mimeType: attachment.mimeType,
      size: attachment.size,
    },
    readBy: [senderId],
  });
  conversation.lastMessage = message._id;
  await conversation.save();
  return message.populate("senderId", "username avatarUrl");
}

export async function getMessages({
  conversationId,
  userId,
  limit = 50,
  before,
}) {
  await requireParticipant(conversationId, userId);
  const safeLimit = Math.min(
    Math.max(Number.parseInt(limit, 10) || 50, 1),
    100,
  );
  const filter = { conversationId, deletedFor: { $ne: userId } };
  if (before) {
    if (typeof before !== "string" || Number.isNaN(Date.parse(before))) {
      throw new ApiError(400, "Invalid message cursor");
    }
    filter.createdAt = { $lt: new Date(before) };
  }
  return Message.find(filter)
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .populate("senderId", "username avatarUrl")
    .then((messages) => messages.reverse());
}

export async function markConversationRead(conversationId, userId) {
  await requireParticipant(conversationId, userId);
  await Message.updateMany(
    {
      conversationId,
      senderId: { $ne: userId },
      readBy: { $ne: userId },
      deletedFor: { $ne: userId },
      deletedForEveryone: { $ne: true },
    },
    { $addToSet: { readBy: userId } },
  );
}

export async function markMessageRead(messageId, userId) {
  if (!mongoose.isValidObjectId(messageId))
    throw new ApiError(400, "Invalid message ID");
  const message = await Message.findById(messageId);
  if (!message) throw new ApiError(404, "Message not found");
  await requireParticipant(message.conversationId, userId);
  if (message.senderId.toString() === userId.toString()) return message;
  await Message.updateOne(
    { _id: messageId },
    { $addToSet: { readBy: userId } },
  );
  return Message.findById(messageId).populate("senderId", "username avatarUrl");
}

export async function editMessage({ messageId, userId, content }) {
  if (!mongoose.isValidObjectId(messageId))
    throw new ApiError(400, "Invalid message ID");
  if (typeof content !== "string" || !content.trim()) {
    throw new ApiError(400, "Message content is required");
  }
  const trimmedContent = content.trim();
  if (trimmedContent.length > 5000)
    throw new ApiError(400, "Message is too long");
  const message = await Message.findById(messageId);
  if (!message) throw new ApiError(404, "Message not found");
  await requireParticipant(message.conversationId, userId);
  if (message.senderId.toString() !== userId.toString()) {
    throw new ApiError(403, "You can only edit your own messages");
  }
  if (message.type !== "text") {
    throw new ApiError(400, "This message cannot be edited");
  }
  const updatedMessage = await Message.findOneAndUpdate(
    {
      _id: messageId,
      senderId: userId,
      type: "text",
      deletedForEveryone: { $ne: true },
    },
    { $set: { content: trimmedContent, editedAt: new Date() } },
    { new: true },
  ).populate("senderId", "username avatarUrl");
  if (!updatedMessage) {
    throw new ApiError(400, "This message cannot be edited");
  }
  return updatedMessage;
}

export async function deleteMessageForMe({ messageId, userId }) {
  if (!mongoose.isValidObjectId(messageId))
    throw new ApiError(400, "Invalid message ID");
  const message = await Message.findById(messageId);
  if (!message) throw new ApiError(404, "Message not found");
  await requireParticipant(message.conversationId, userId);
  await Message.updateOne(
    { _id: messageId },
    { $addToSet: { deletedFor: userId } },
  );
  return { messageId, conversationId: message.conversationId };
}

export async function deleteMessageForEveryone({ messageId, userId }) {
  if (!mongoose.isValidObjectId(messageId))
    throw new ApiError(400, "Invalid message ID");
  const message = await Message.findById(messageId);
  if (!message) throw new ApiError(404, "Message not found");
  await requireParticipant(message.conversationId, userId);
  if (message.senderId.toString() !== userId.toString()) {
    throw new ApiError(
      403,
      "You can only delete your own messages for everyone",
    );
  }
  const deletedMessage = await Message.findOneAndUpdate(
    { _id: messageId, deletedForEveryone: { $ne: true } },
    {
      $set: {
        content: "This message was deleted",
        deletedForEveryone: true,
      },
    },
    { new: true, runValidators: true },
  ).populate("senderId", "username avatarUrl");
  if (!deletedMessage) {
    throw new ApiError(400, "This message has already been deleted");
  }
  return deletedMessage;
}
