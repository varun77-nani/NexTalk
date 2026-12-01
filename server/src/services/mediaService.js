import mongoose from "mongoose";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import User from "../models/User.js";
import ApiError from "../utils/ApiError.js";

const { GridFSBucket, ObjectId } = mongoose.mongo;
export const MAX_UPLOAD_SIZE = 10 * 1024 * 1024;

const fileTypes = {
  ".jpg": { mimeType: "image/jpeg", type: "image", signature: "jpeg" },
  ".jpeg": { mimeType: "image/jpeg", type: "image", signature: "jpeg" },
  ".png": { mimeType: "image/png", type: "image", signature: "png" },
  ".gif": { mimeType: "image/gif", type: "image", signature: "gif" },
  ".webp": { mimeType: "image/webp", type: "image", signature: "webp" },
  ".mp4": { mimeType: "video/mp4", type: "video", signature: "mp4" },
  ".webm": { mimeType: "video/webm", type: "video", signature: "webm" },
  ".pdf": { mimeType: "application/pdf", type: "file", signature: "pdf" },
  ".txt": { mimeType: "text/plain", type: "file", signature: "text" },
  ".csv": { mimeType: "text/csv", type: "file", signature: "text" },
  ".doc": { mimeType: "application/msword", type: "file", signature: "ole" },
  ".docx": {
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    type: "file",
    signature: "zip",
  },
  ".xlsx": {
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    type: "file",
    signature: "zip",
  },
  ".pptx": {
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    type: "file",
    signature: "zip",
  },
};

function bucket() {
  return new GridFSBucket(mongoose.connection.db, { bucketName: "media" });
}

function hasSignature(buffer, signature) {
  switch (signature) {
    case "jpeg":
      return (
        buffer.length >= 3 &&
        buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
      );
    case "png":
      return (
        buffer.length >= 8 &&
        buffer
          .subarray(0, 8)
          .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      );
    case "gif":
      return buffer.length >= 6 && ["GIF87a", "GIF89a"].includes(buffer.toString("ascii", 0, 6));
    case "webp":
      return (
        buffer.length >= 12 &&
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP"
      );
    case "mp4":
      return buffer.length >= 12 && buffer.toString("ascii", 4, 8) === "ftyp";
    case "webm":
      return buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    case "pdf":
      return buffer.length >= 5 && buffer.toString("ascii", 0, 5) === "%PDF-";
    case "ole":
      return (
        buffer.length >= 8 &&
        buffer
          .subarray(0, 8)
          .equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))
      );
    case "zip":
      return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && [0x03, 0x05, 0x07].includes(buffer[2]) && [0x04, 0x06, 0x08].includes(buffer[3]);
    case "text":
      return !buffer.includes(0) && Buffer.from(buffer.toString("utf8"), "utf8").equals(buffer);
    default:
      return false;
  }
}

export function validateUpload({ buffer, filename, mimeType }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new ApiError(400, "Choose a non-empty file to upload");
  }
  if (buffer.length > MAX_UPLOAD_SIZE) {
    throw new ApiError(413, "Files cannot exceed 10 MB");
  }
  if (typeof filename !== "string" || !filename.trim()) {
    throw new ApiError(400, "A filename is required");
  }
  const safeFilename = filename.replace(/^.*[\\/]/, "").trim();
  if (
    !safeFilename ||
    safeFilename.length > 180 ||
    /[\u0000-\u001f\u007f]/.test(safeFilename)
  ) {
    throw new ApiError(400, "The filename is invalid");
  }
  const extension = safeFilename.slice(safeFilename.lastIndexOf(".")).toLowerCase();
  const fileType = fileTypes[extension];
  if (!fileType) throw new ApiError(415, "This file type is not supported");
  if (
    mimeType &&
    mimeType !== "application/octet-stream" &&
    mimeType !== fileType.mimeType
  ) {
    throw new ApiError(415, "The file type does not match its filename");
  }
  if (!hasSignature(buffer, fileType.signature)) {
    throw new ApiError(415, "The file contents do not match the selected file type");
  }
  return { filename: safeFilename, ...fileType, size: buffer.length };
}

export async function storeUpload({
  buffer,
  filename,
  mimeType,
  conversationId,
  uploaderId,
}) {
  if (!mongoose.isValidObjectId(conversationId)) {
    throw new ApiError(400, "Invalid conversation ID");
  }
  const isParticipant = await Conversation.exists({
    _id: conversationId,
    participants: uploaderId,
  });
  if (!isParticipant) throw new ApiError(404, "Conversation not found");
  const file = bucket().openUploadStream(filename, {
    contentType: mimeType,
    metadata: {
      scope: "message",
      conversationId: new ObjectId(conversationId),
      uploaderId: new ObjectId(uploaderId),
      mimeType,
      size: buffer.length,
    },
  });
  await pipeline(Readable.from([buffer]), file);
  return file.id;
}

async function storeAvatar({ buffer, filename, mimeType, metadata }) {
  const file = bucket().openUploadStream(filename, {
    contentType: mimeType,
    metadata: { ...metadata, mimeType, size: buffer.length },
  });
  await pipeline(Readable.from([buffer]), file);
  return file.id;
}

export async function storeUserAvatar({ buffer, filename, mimeType, userId }) {
  return storeAvatar({
    buffer,
    filename,
    mimeType,
    metadata: { scope: "user-avatar", ownerId: new ObjectId(userId) },
  });
}

export async function storeGroupAvatar({
  buffer,
  filename,
  mimeType,
  conversationId,
  uploaderId,
}) {
  if (!mongoose.isValidObjectId(conversationId)) {
    throw new ApiError(400, "Invalid conversation ID");
  }
  const conversation = await Conversation.findOne({
    _id: conversationId,
    isGroup: true,
    participants: uploaderId,
  }).select("groupAdmins");
  if (!conversation) throw new ApiError(404, "Group not found");
  if (!conversation.groupAdmins.some((adminId) => adminId.toString() === uploaderId.toString())) {
    throw new ApiError(403, "Only group admins can manage this group");
  }
  return storeAvatar({
    buffer,
    filename,
    mimeType,
    metadata: {
      scope: "group-avatar",
      conversationId: new ObjectId(conversationId),
      uploaderId: new ObjectId(uploaderId),
    },
  });
}

export async function deleteStoredFile(fileId) {
  await bucket().delete(fileId);
}

export async function openAuthorizedFile(fileId, userId) {
  if (!mongoose.isValidObjectId(fileId)) throw new ApiError(400, "Invalid file ID");
  const id = new ObjectId(fileId);
  const file = await bucket().find({ _id: id }).next();
  if (!file) throw new ApiError(404, "File not found");
  if (file.metadata?.scope === "user-avatar") {
    const isCurrentAvatar = await User.exists({
      _id: file.metadata.ownerId,
      avatarUrl: id.toString(),
    });
    if (!isCurrentAvatar) throw new ApiError(404, "File not found");
    return { file, stream: bucket().openDownloadStream(id) };
  }
  if (file.metadata?.scope === "group-avatar") {
    const isCurrentGroupAvatar = await Conversation.exists({
      _id: file.metadata.conversationId,
      isGroup: true,
      participants: userId,
      groupAvatarUrl: id.toString(),
    });
    if (!isCurrentGroupAvatar) throw new ApiError(404, "File not found");
    return { file, stream: bucket().openDownloadStream(id) };
  }
  const conversationId = file.metadata?.conversationId;
  if (
    !conversationId ||
    !(await Conversation.exists({ _id: conversationId, participants: userId }))
  ) {
    throw new ApiError(404, "File not found");
  }
  const isVisible = await Message.exists({
    "attachment.fileId": id,
    conversationId,
    deletedFor: { $ne: userId },
    deletedForEveryone: { $ne: true },
  });
  if (!isVisible) throw new ApiError(404, "File not found");
  return { file, stream: bucket().openDownloadStream(id) };
}
