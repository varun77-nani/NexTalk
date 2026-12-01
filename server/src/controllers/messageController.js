import * as messageService from "../services/messageService.js";
import * as mediaService from "../services/mediaService.js";
import Conversation from "../models/Conversation.js";
import ApiError from "../utils/ApiError.js";
import { emitToConversationParticipants } from "../sockets/conversationEmitter.js";

export async function sendMessage(req, res) {
  const message = await messageService.createMessage({
    conversationId: req.params.conversationId,
    senderId: req.user.id,
    content: req.body?.content,
  });
  res.status(201).json({ message });
}

export async function uploadFile(req, res) {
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
  const fileId = await mediaService.storeUpload({
    buffer: req.body,
    filename: validated.filename,
    mimeType: validated.mimeType,
    conversationId: req.params.conversationId,
    uploaderId: req.user.id,
  });
  let message;
  try {
    message = await messageService.createMediaMessage({
      conversationId: req.params.conversationId,
      senderId: req.user.id,
      attachment: {
        fileId,
        filename: validated.filename,
        mimeType: validated.mimeType,
        size: validated.size,
        type: validated.type,
      },
    });
  } catch (error) {
    await mediaService.deleteStoredFile(fileId);
    throw error;
  }
  const conversation = await Conversation.findById(req.params.conversationId)
    .select("participants")
    .lean();
  const io = req.app.get("io");
  let deliveredMessage = message;
  if (io) {
    for (const participantId of conversation.participants) {
      if (participantId.toString() === req.user.id.toString()) continue;
      const participantSockets = await io
        .in(`user:${participantId}`)
        .fetchSockets();
      const isViewing = participantSockets.some((participantSocket) =>
        participantSocket.rooms.has(`conv:${req.params.conversationId}`),
      );
      if (isViewing) {
        deliveredMessage = await messageService.markMessageRead(
          message._id,
          participantId,
        );
      }
    }
    emitToConversationParticipants(
      io,
      req.params.conversationId,
      conversation.participants,
      "message:new",
      deliveredMessage,
    );
  }
  res.status(201).json({ message: deliveredMessage });
}

export async function getMedia(req, res, next) {
  const { file, stream } = await mediaService.openAuthorizedFile(
    req.params.fileId,
    req.user.id,
  );
  const filename = file.filename;
  const disposition = req.path.endsWith("/download") ? "attachment" : "inline";
  res.set({
    "Content-Type": file.metadata?.mimeType || file.contentType || "application/octet-stream",
    "Content-Length": file.length,
    "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(filename)}`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  stream.on("error", (error) => {
    if (res.headersSent) res.destroy(error);
    else next(error);
  });
  stream.pipe(res);
}
