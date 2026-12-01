export function emitToConversationParticipants(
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
