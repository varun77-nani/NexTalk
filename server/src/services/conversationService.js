import mongoose from "mongoose";
import Conversation from "../models/Conversation.js";
import User from "../models/User.js";
import Message from "../models/Message.js";
import ApiError from "../utils/ApiError.js";

async function findDirectConversation(userId, participantId, directKey) {
  const keyedConversation = await Conversation.findOne({
    isGroup: false,
    directKey,
  });
  if (keyedConversation) return keyedConversation;

  const legacyConversation = await Conversation.findOne({
    isGroup: false,
    directKey: { $exists: false },
    participants: { $all: [userId, participantId], $size: 2 },
  });
  if (!legacyConversation) return null;

  try {
    const claimedConversation = await Conversation.findOneAndUpdate(
      { _id: legacyConversation._id, directKey: { $exists: false } },
      { $set: { directKey } },
      { new: true },
    );
    return (
      claimedConversation ||
      Conversation.findOne({ isGroup: false, directKey })
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    return Conversation.findOne({ isGroup: false, directKey });
  }
}

export async function listConversations(userId) {
  const conversations = await Conversation.find({ participants: userId })
    .populate("participants", "username avatarUrl lastSeen")
    .populate({
      path: "lastMessage",
      match: { deletedFor: { $ne: userId } },
      populate: { path: "senderId", select: "username" },
    })
    .sort({ updatedAt: -1 });
  if (!conversations.length) return conversations;
  const userObjectId = new mongoose.Types.ObjectId(userId);
  const unreadCounts = await Message.aggregate([
    {
      $match: {
        conversationId: { $in: conversations.map(({ _id }) => _id) },
        senderId: { $ne: userObjectId },
        readBy: { $ne: userObjectId },
        deletedFor: { $ne: userObjectId },
        deletedForEveryone: { $ne: true },
      },
    },
    { $group: { _id: "$conversationId", count: { $sum: 1 } } },
  ]);
  const countsByConversation = new Map(
    unreadCounts.map(({ _id, count }) => [_id.toString(), count]),
  );
  return conversations.map((conversation) => ({
    ...conversation.toObject(),
    unreadCount: countsByConversation.get(conversation._id.toString()) || 0,
  }));
}

export async function findOrCreateConversation(userId, participantId) {
  if (
    !mongoose.isValidObjectId(participantId) ||
    userId.toString() === participantId.toString()
  ) {
    throw new ApiError(400, "A valid, different participant is required");
  }
  const participant = await User.exists({ _id: participantId });
  if (!participant) throw new ApiError(404, "User not found");

  const directKey = [userId.toString(), participantId.toString()]
    .sort()
    .join(":");
  let conversation = await findDirectConversation(
    userId,
    participantId,
    directKey,
  );
  if (!conversation) {
    try {
      conversation = await Conversation.create({
        participants: [userId, participantId],
        directKey,
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      conversation = await Conversation.findOne({
        isGroup: false,
        directKey,
      });
      if (!conversation) throw error;
    }
  }
  return conversation.populate("participants", "username avatarUrl lastSeen");
}
