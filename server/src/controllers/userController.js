import Conversation from "../models/Conversation.js";
import User from "../models/User.js";
import * as mediaService from "../services/mediaService.js";
import ApiError from "../utils/ApiError.js";

async function emitUserUpdate(req, user) {
  const io = req.app.get("io");
  if (!io) return;
  const publicProfile = {
    _id: user._id.toString(),
    username: user.username,
    avatarUrl: user.avatarUrl,
  };
  io.to(`user:${publicProfile._id}`).emit("user:updated", publicProfile);
  const conversations = await Conversation.find({ participants: user._id })
    .select("participants")
    .lean();
  const recipients = new Set(
    conversations.flatMap((conversation) =>
      conversation.participants.map((participantId) => participantId.toString()),
    ),
  );
  for (const recipientId of recipients) {
    if (recipientId !== publicProfile._id) {
      io.to(`user:${recipientId}`).emit("user:updated", publicProfile);
    }
  }
}

export async function searchUsers(req, res) {
  const rawSearch = req.query.search;
  if (rawSearch !== undefined && typeof rawSearch !== "string") {
    throw new ApiError(400, "Search must be a string");
  }
  const search = rawSearch?.trim();
  if (!search) return res.json({ users: [] });
  if (search.length > 100)
    throw new ApiError(400, "Search must not exceed 100 characters");
  const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const users = await User.find({
    _id: { $ne: req.user.id },
    $or: [
      { username: { $regex: escapedSearch, $options: "i" } },
      { email: { $regex: escapedSearch, $options: "i" } },
    ],
  })
    .select("username avatarUrl lastSeen")
    .limit(20);
  res.json({ users });
}

export async function updateProfile(req, res) {
  const body =
    req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
  const updates = {};
  if (body.username !== undefined) {
    if (
      typeof body.username !== "string" ||
      body.username.trim().length < 2 ||
      body.username.trim().length > 30
    ) {
      throw new ApiError(400, "Display name must be between 2 and 30 characters");
    }
    updates.username = body.username.trim();
  }
  if (body.avatarUrl !== undefined && typeof body.avatarUrl !== "string") {
    throw new ApiError(400, "A valid profile picture is required");
  }
  if (typeof body.avatarUrl === "string")
    updates.avatarUrl = body.avatarUrl.trim();
  if (!Object.keys(updates).length)
    throw new ApiError(400, "No valid profile fields provided");
  const user = await User.findByIdAndUpdate(req.user.id, updates, {
    new: true,
    runValidators: true,
  }).select("username email avatarUrl lastSeen");
  if (!user) throw new ApiError(404, "User not found");
  await emitUserUpdate(req, user);
  res.json({ user });
}

export async function uploadProfileAvatar(req, res) {
  let username;
  try {
    username = decodeURIComponent(req.get("x-profile-username") || "").trim();
  } catch {
    throw new ApiError(400, "Display name is invalid");
  }
  if (!username || username.length < 2 || username.length > 30) {
    throw new ApiError(400, "Display name must be between 2 and 30 characters");
  }
  let filename;
  try {
    filename = decodeURIComponent(req.get("x-file-name") || "");
  } catch {
    throw new ApiError(400, "The filename is invalid");
  }
  const validated = mediaService.validateUpload({
    buffer: req.body,
    filename,
    mimeType: req.get("content-type")?.split(";")[0],
  });
  if (validated.type !== "image") {
    throw new ApiError(415, "Profile pictures must be images");
  }
  const fileId = await mediaService.storeUserAvatar({
    buffer: req.body,
    filename: validated.filename,
    mimeType: validated.mimeType,
    userId: req.user.id,
  });
  let user;
  try {
    user = await User.findByIdAndUpdate(
      req.user.id,
      { username, avatarUrl: fileId.toString() },
      { new: true, runValidators: true },
    ).select("username email avatarUrl lastSeen");
    if (!user) throw new ApiError(404, "User not found");
  } catch (error) {
    try {
      await mediaService.deleteStoredFile(fileId);
    } catch (cleanupError) {
      console.error("Could not remove an unused profile picture upload", cleanupError);
    }
    throw error;
  }
  await emitUserUpdate(req, user);
  res.json({ user });
}
