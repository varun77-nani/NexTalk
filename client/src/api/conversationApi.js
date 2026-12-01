import api from "./axios.js";

export const getConversations = async () =>
  (await api.get("/conversations")).data.conversations;
export const createConversation = async (participantId) =>
  (await api.post("/conversations", { participantId })).data.conversation;
export const createGroup = async (payload) =>
  (await api.post("/conversations/groups", payload)).data.conversation;
export const updateGroup = async (conversationId, payload) =>
  (await api.patch(`/conversations/${conversationId}/group`, payload)).data.conversation;
export const uploadGroupAvatar = async (conversationId, file) =>
  (await api.put(`/conversations/${conversationId}/avatar`, file, {
    headers: {
      "Content-Type": file.type || "application/octet-stream",
      "X-File-Name": encodeURIComponent(file.name),
    },
  })).data.conversation;
export const removeGroupAvatar = async (conversationId) =>
  (await api.delete(`/conversations/${conversationId}/avatar`)).data.conversation;
export const addGroupMembers = async (conversationId, memberIds) =>
  (await api.post(`/conversations/${conversationId}/members`, { memberIds })).data.conversation;
export const removeGroupMember = async (conversationId, memberId) =>
  (await api.delete(`/conversations/${conversationId}/members/${memberId}`)).data.conversation;
export const getMessages = async (conversationId, params = {}) =>
  (await api.get(`/messages/${conversationId}`, { params })).data.messages;

export async function uploadMessageFile(conversationId, file, onProgress) {
  const { data } = await api.post(
    `/messages/${conversationId}/files`,
    file,
    {
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "X-File-Name": encodeURIComponent(file.name),
      },
      onUploadProgress: (event) => {
        if (event.total) onProgress(Math.round((event.loaded / event.total) * 100));
      },
    },
  );
  return data.message;
}

export function getMediaUrl(fileId, download = false) {
  const base = api.defaults.baseURL || "/api";
  const mediaPath = `${base.replace(/\/$/, "")}/media/${fileId}${download ? "/download" : ""}`;
  return new URL(mediaPath, window.location.origin).toString();
}
