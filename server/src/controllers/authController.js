import * as authService from "../services/authService.js";
import { authCookieOptions, setAuthCookie } from "../utils/generateToken.js";

export async function signup(req, res) {
  const result = await authService.signup(req.body);
  setAuthCookie(res, result.token);
  res.status(201).json({ user: result.user });
}

export async function login(req, res) {
  const result = await authService.login(req.body);
  setAuthCookie(res, result.token);
  res.json({ user: result.user });
}

export async function googleLogin(req, res) {
  const result = await authService.googleLogin(req.body?.idToken);
  setAuthCookie(res, result.token);
  res.json({ user: result.user });
}

export function logout(_req, res) {
  res.clearCookie("token", authCookieOptions);
  res.json({ message: "Logged out" });
}

export async function getMe(req, res) {
  res.json({ user: await authService.getMe(req.user.id) });
}
