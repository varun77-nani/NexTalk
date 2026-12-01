import api from "./axios.js";

export const searchUsers = async (search) =>
  (await api.get("/users", { params: { search } })).data.users;
export const updateProfile = async (updates) =>
  (await api.patch("/users/me", updates)).data.user;

export async function uploadProfileAvatar(file, username) {
  const { data } = await api.put("/users/me/avatar", file, {
    headers: {
      "Content-Type": file.type || "application/octet-stream",
      "X-File-Name": encodeURIComponent(file.name),
      "X-Profile-Username": encodeURIComponent(username),
    },
  });
  return data.user;
}
