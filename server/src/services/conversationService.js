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
    .populate("groupAdmins", "username")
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

export async function createGroupConversation(userId, { name, description, memberIds }) {
  const groupName = typeof name === "string" ? name.trim() : "";
  if (!groupName || groupName.length > 80) {
    throw new ApiError(400, "Group name must be between 1 and 80 characters");
  }
  if (description !== undefined && (typeof description !== "string" || description.trim().length > 500)) {
    throw new ApiError(400, "Group description cannot exceed 500 characters");
  }
  if (!Array.isArray(memberIds) || memberIds.length < 1 || memberIds.length > 99) {
    throw new ApiError(400, "Choose between 1 and 99 group members");
  }
  const ids = [...new Set(memberIds.map((id) => String(id).toLowerCase()))];
  if (
    ids.length !== memberIds.length ||
    ids.some(
      (id) =>
        !mongoose.isValidObjectId(id) ||
        id === userId.toString().toLowerCase(),
    )
  ) {
    throw new ApiError(400, "Group members must be valid, unique users other than yourself");
  }
  const users = await User.find({ _id: { $in: ids } }).select("_id").lean();
  if (users.length !== ids.length) throw new ApiError(404, "One or more users were not found");
  const conversation = await Conversation.create({
    participants: [userId, ...ids],
    isGroup: true,
    groupName,
    groupDescription: description?.trim() || "",
    groupAdmins: [userId],
  });
  return conversation.populate([
    { path: "participants", select: "username avatarUrl lastSeen" },
    { path: "groupAdmins", select: "username" },
  ]);
}

async function requireGroupAdmin(conversationId, userId) {
  if (!mongoose.isValidObjectId(conversationId)) throw new ApiError(400, "Invalid conversation ID");
  const conversation = await Conversation.findOne({
    _id: conversationId,
    isGroup: true,
    participants: userId,
  });
  if (!conversation) throw new ApiError(404, "Group not found");
  if (!conversation.groupAdmins.some((id) => id.toString() === userId.toString())) {
    throw new ApiError(403, "Only group admins can manage this group");
  }
  return conversation;
}

export async function updateGroupConversation(userId, conversationId, { name, description }) {
  const conversation = await requireGroupAdmin(conversationId, userId);
  if (name !== undefined) {
    if (typeof name !== "string" || !name.trim() || name.trim().length > 80) {
      throw new ApiError(400, "Group name must be between 1 and 80 characters");
    }
    conversation.groupName = name.trim();
  }
  if (description !== undefined) {
    if (typeof description !== "string" || description.trim().length > 500) {
      throw new ApiError(400, "Group description cannot exceed 500 characters");
    }
    conversation.groupDescription = description.trim();
  }
  await conversation.save();
  return conversation.populate([
    { path: "participants", select: "username avatarUrl lastSeen" },
    { path: "groupAdmins", select: "username" },
  ]);
}

export async function updateGroupAvatar(userId, conversationId, avatarUrl) {
  const conversation = await requireGroupAdmin(conversationId, userId);
  if (typeof avatarUrl !== "string") {
    throw new ApiError(400, "A valid group picture is required");
  }
  conversation.groupAvatarUrl = avatarUrl;
  await conversation.save();
  return conversation.populate([
    { path: "participants", select: "username avatarUrl lastSeen" },
    { path: "groupAdmins", select: "username" },
  ]);
}

export async function addGroupMembers(userId, conversationId, memberIds) {
  const conversation = await requireGroupAdmin(conversationId, userId);
  if (!Array.isArray(memberIds) || memberIds.length < 1 || memberIds.length > 99) {
    throw new ApiError(400, "Choose between 1 and 99 members");
  }
  const ids = [...new Set(memberIds.map((id) => String(id).toLowerCase()))];
  if (ids.length !== memberIds.length || ids.some((id) => !mongoose.isValidObjectId(id))) {
    throw new ApiError(400, "Member IDs must be valid and unique");
  }
  const existing = new Set(conversation.participants.map((id) => id.toString()));
  if (ids.some((id) => existing.has(id))) throw new ApiError(400, "A selected user is already in this group");
  if (existing.size + ids.length > 100) throw new ApiError(400, "Groups cannot have more than 100 members");
  const users = await User.find({ _id: { $in: ids } }).select("_id").lean();
  if (users.length !== ids.length) throw new ApiError(404, "One or more users were not found");
  conversation.participants.push(...users.map(({ _id }) => _id));
  await conversation.save();
  return conversation.populate([
    { path: "participants", select: "username avatarUrl lastSeen" },
    { path: "groupAdmins", select: "username" },
  ]);
}

export async function removeGroupMember(userId, conversationId, memberId) {
  if (!mongoose.isValidObjectId(conversationId)) throw new ApiError(400, "Invalid conversation ID");
  const conversation = await Conversation.findOne({
    _id: conversationId,
    isGroup: true,
    participants: userId,
  });
  if (!conversation) throw new ApiError(404, "Group not found");
  if (!mongoose.isValidObjectId(memberId)) throw new ApiError(400, "Invalid member ID");
  memberId = memberId.toLowerCase();
  const isSelf = memberId === userId.toString();
  const isAdmin = conversation.groupAdmins.some((id) => id.toString() === userId.toString());
  if (!isSelf && !isAdmin) throw new ApiError(403, "Only group admins can remove other members");
  if (!conversation.participants.some((id) => id.toString() === memberId)) {
    throw new ApiError(404, "Member not found in this group");
  }
  conversation.participants = conversation.participants.filter((id) => id.toString() !== memberId);
  conversation.groupAdmins = conversation.groupAdmins.filter((id) => id.toString() !== memberId);
  if (conversation.participants.length && !conversation.groupAdmins.length) {
    conversation.groupAdmins = [conversation.participants[0]];
  }
  await conversation.save();
  return conversation.populate([
    { path: "participants", select: "username avatarUrl lastSeen" },
    { path: "groupAdmins", select: "username" },
  ]);
}
