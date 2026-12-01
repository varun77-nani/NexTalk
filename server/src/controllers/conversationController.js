import * as conversationService from "../services/conversationService.js";
import * as messageService from "../services/messageService.js";
import * as mediaService from "../services/mediaService.js";
import ApiError from "../utils/ApiError.js";

export async function getConversations(req, res) {
  res.json({
    conversations: await conversationService.listConversations(req.user.id),
  });
}

export async function createConversation(req, res) {
  const conversation = await conversationService.findOrCreateConversation(
    req.user.id,
    req.body?.participantId,
  );
  res.status(200).json({ conversation });
}

function emitGroupUpdate(req, conversation) {
  const io = req.app.get("io");
  if (!io) return;
  for (const participant of conversation.participants) {
    const userId = participant._id?.toString() || participant.toString();
    io.to(`user:${userId}`).emit("conversation:updated", conversation);
  }
}

export async function createGroup(req, res) {
  const conversation = await conversationService.createGroupConversation(
    req.user.id,
    req.body || {},
  );
  emitGroupUpdate(req, conversation);
  res.status(201).json({ conversation });
}

export async function updateGroup(req, res) {
  const conversation = await conversationService.updateGroupConversation(
    req.user.id,
    req.params.conversationId,
    req.body || {},
  );
  emitGroupUpdate(req, conversation);
  res.json({ conversation });
}

export async function updateGroupAvatar(req, res) {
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
    throw new ApiError(415, "Group pictures must be images");
  }
  const fileId = await mediaService.storeGroupAvatar({
    buffer: req.body,
    filename: validated.filename,
    mimeType: validated.mimeType,
    conversationId: req.params.conversationId,
    uploaderId: req.user.id,
  });
  let conversation;
  try {
    conversation = await conversationService.updateGroupAvatar(
      req.user.id,
      req.params.conversationId,
      fileId.toString(),
    );
  } catch (error) {
    try {
      await mediaService.deleteStoredFile(fileId);
    } catch (cleanupError) {
      console.error("Could not remove an unused group picture upload", cleanupError);
    }
    throw error;
  }
  emitGroupUpdate(req, conversation);
  res.json({ conversation });
}

export async function removeGroupAvatar(req, res) {
  const conversation = await conversationService.updateGroupAvatar(
    req.user.id,
    req.params.conversationId,
    "",
  );
  emitGroupUpdate(req, conversation);
  res.json({ conversation });
}

export async function addGroupMembers(req, res) {
  const conversation = await conversationService.addGroupMembers(
    req.user.id,
    req.params.conversationId,
    req.body?.memberIds,
  );
  emitGroupUpdate(req, conversation);
  res.json({ conversation });
}

export async function removeGroupMember(req, res) {
  const conversation = await conversationService.removeGroupMember(
    req.user.id,
    req.params.conversationId,
    req.params.memberId,
  );
  emitGroupUpdate(req, conversation);
  req.app.get("io")?.to(`user:${req.params.memberId}`).emit("conversation:removed", {
    conversationId: req.params.conversationId,
  });
  res.json({ conversation });
}

export async function getMessages(req, res) {
  const messages = await messageService.getMessages({
    conversationId: req.params.conversationId,
    userId: req.user.id,
    limit: req.query.limit,
    before: req.query.before,
  });
  res.json({ messages });
}
