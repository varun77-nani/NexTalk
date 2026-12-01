import api from "./axios.js";

export const getMe = async () => (await api.get("/auth/me")).data.user;
export const login = async (credentials) =>
  (await api.post("/auth/login", credentials)).data;
export const signup = async (details) =>
  (await api.post("/auth/signup", details)).data.user;
export const googleLogin = async (idToken) =>
  (await api.post("/auth/google", { idToken })).data;
export const verifyLoginTwoFactor = async (code) =>
  (await api.post("/auth/2fa/login/verify", { code })).data.user;
export const cancelLoginTwoFactor = async () =>
  api.post("/auth/2fa/login/cancel");
export const logout = async () => api.post("/auth/logout");
