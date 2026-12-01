import * as authService from "../services/authService.js";
import {
  authCookieOptions,
  clearLoginChallengeCookie,
  setAuthCookie,
  setLoginChallengeCookie,
} from "../utils/generateToken.js";

export async function signup(req, res) {
  await authService.cancelLoginChallenge(req.cookies?.loginChallenge);
  const result = await authService.signup(req.body);
  clearLoginChallengeCookie(res);
  setAuthCookie(res, result.token);
  res.status(201).json({ user: result.user });
}

export async function login(req, res) {
  await authService.cancelLoginChallenge(req.cookies?.loginChallenge);
  const result = await authService.login(req.body);
  if (result.twoFactorRequired) {
    setLoginChallengeCookie(res, result.challengeToken);
    return res.status(202).json({ twoFactorRequired: true });
  }
  clearLoginChallengeCookie(res);
  setAuthCookie(res, result.token);
  res.json({ user: result.user });
}

export async function googleLogin(req, res) {
  await authService.cancelLoginChallenge(req.cookies?.loginChallenge);
  const result = await authService.googleLogin(req.body?.idToken);
  if (result.twoFactorRequired) {
    setLoginChallengeCookie(res, result.challengeToken);
    return res.status(202).json({ twoFactorRequired: true });
  }
  clearLoginChallengeCookie(res);
  setAuthCookie(res, result.token);
  res.json({ user: result.user });
}

export async function verifyLoginTwoFactor(req, res) {
  const result = await authService.verifyLoginChallenge(
    req.cookies?.loginChallenge,
    req.body?.code,
  );
  clearLoginChallengeCookie(res);
  setAuthCookie(res, result.token);
  res.json({ user: result.user });
}

export async function cancelLoginTwoFactor(req, res) {
  await authService.cancelLoginChallenge(req.cookies?.loginChallenge);
  clearLoginChallengeCookie(res);
  res.json({ message: "Verification cancelled" });
}

export async function getTwoFactorStatus(req, res) {
  res.json({ twoFactor: await authService.getTwoFactorStatus(req.user.id) });
}

export async function beginTwoFactorSetup(req, res) {
  res.set("Cache-Control", "no-store");
  res.json(await authService.beginTwoFactorSetup(req.user.id));
}

export async function verifyTwoFactorSetup(req, res) {
  res.json(
    await authService.verifyTwoFactorSetup(req.user.id, req.body?.code),
  );
}

export async function disableTwoFactor(req, res) {
  res.json(await authService.disableTwoFactor(req.user.id, req.body?.code));
}

export async function logout(req, res) {
  await authService.cancelLoginChallenge(req.cookies?.loginChallenge);
  res.clearCookie("token", authCookieOptions);
  clearLoginChallengeCookie(res);
  res.json({ message: "Logged out" });
}

export async function getMe(req, res) {
  res.json({ user: await authService.getMe(req.user.id) });
}
