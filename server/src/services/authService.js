import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { env } from "../config/env.js";
import { getFirebaseAuth } from "../config/firebaseAdmin.js";
import User from "../models/User.js";
import LoginChallenge from "../models/LoginChallenge.js";
import ApiError from "../utils/ApiError.js";
import { generateToken } from "../utils/generateToken.js";
import {
  createTotpUri,
  decryptTotpSecret,
  encryptTotpSecret,
  findTotpCounter,
  generateTotpSecret,
} from "../utils/totp.js";

const LOGIN_CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MAX_LOGIN_CHALLENGE_ATTEMPTS = 5;
const MAX_TOTP_FAILURES = 5;
const TOTP_LOCK_MS = 15 * 60 * 1000;

const publicUser = (user) => ({
  _id: user._id,
  username: user.username,
  email: user.email,
  avatarUrl: user.avatarUrl,
  lastSeen: user.lastSeen,
});

function challengeHash(token) {
  return createHash("sha256").update(token).digest("hex");
}

function isTotpLocked(twoFactor, now = Date.now()) {
  return Boolean(twoFactor?.lockedUntil && twoFactor.lockedUntil.getTime() > now);
}

function assertTotpUnlocked(twoFactor, now = Date.now()) {
  if (isTotpLocked(twoFactor, now)) {
    throw new ApiError(429, "Too many verification attempts. Try again later.");
  }
}

async function recordTotpFailure(userId, now = Date.now()) {
  const unlocked = {
    $or: [
      { "twoFactor.lockedUntil": null },
      { "twoFactor.lockedUntil": { $lte: new Date(now) } },
    ],
  };
  const user = await User.findOneAndUpdate(
    { _id: userId, ...unlocked },
    { $inc: { "twoFactor.failedAttempts": 1 } },
    { new: true },
  ).select("+twoFactor");
  if (!user) {
    throw new ApiError(429, "Too many verification attempts. Try again later.");
  }

  if (user.twoFactor.failedAttempts >= MAX_TOTP_FAILURES) {
    await User.findOneAndUpdate(
      {
        _id: userId,
        "twoFactor.failedAttempts": { $gte: MAX_TOTP_FAILURES },
        ...unlocked,
      },
      {
        $set: {
          "twoFactor.failedAttempts": 0,
          "twoFactor.lockedUntil": new Date(now + TOTP_LOCK_MS),
        },
      },
    );
    throw new ApiError(429, "Too many verification attempts. Try again later.");
  }
}

async function createLoginChallenge(userId) {
  const token = randomBytes(32).toString("base64url");
  await LoginChallenge.deleteMany({ userId });
  await LoginChallenge.create({
    userId,
    tokenHash: challengeHash(token),
    expiresAt: new Date(Date.now() + LOGIN_CHALLENGE_TTL_MS),
  });
  return token;
}

async function completeLogin(user) {
  if (user.twoFactor?.enabled) {
    return {
      twoFactorRequired: true,
      challengeToken: await createLoginChallenge(user._id),
    };
  }
  return { user: publicUser(user), token: generateToken(user._id) };
}

export async function signup(details = {}) {
  const { username, email, password } = details ?? {};
  if (
    typeof username !== "string" ||
    typeof email !== "string" ||
    typeof password !== "string" ||
    !username.trim() ||
    !email.trim() ||
    !password
  ) {
    throw new ApiError(400, "Username, email, and password are required");
  }
  const normalizedUsername = username.trim();
  if (normalizedUsername.length < 2 || normalizedUsername.length > 30) {
    throw new ApiError(400, "Username must be between 2 and 30 characters");
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (
    normalizedEmail.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
  ) {
    throw new ApiError(400, "A valid email address is required");
  }
  if (password.length < 8)
    throw new ApiError(400, "Password must be at least 8 characters");
  if (Buffer.byteLength(password, "utf8") > 72) {
    throw new ApiError(400, "Password must not exceed 72 bytes");
  }

  if (await User.exists({ email: normalizedEmail })) {
    throw new ApiError(409, "An account with this email already exists");
  }

  const passwordHash = await bcrypt.hash(password, 12);
  let user;
  try {
    user = await User.create({
      username: normalizedUsername,
      email: normalizedEmail,
      passwordHash,
    });
  } catch (error) {
    if (error.code === 11000)
      throw new ApiError(409, "An account with this email already exists");
    throw error;
  }
  return { user: publicUser(user), token: generateToken(user._id) };
}

export async function login(credentials = {}) {
  const { email, password } = credentials ?? {};
  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    !email.trim() ||
    !password
  ) {
    throw new ApiError(400, "Email and password are required");
  }
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select(
    "+passwordHash +twoFactor",
  );
  if (
    !user?.passwordHash ||
    !(await bcrypt.compare(password, user.passwordHash))
  ) {
    throw new ApiError(401, "Invalid email or password");
  }
  return completeLogin(user);
}

async function findGoogleAccount(decodedToken, email) {
  const accountByUid = await User.findOne({
    firebaseUid: decodedToken.uid,
  }).select("+firebaseUid +twoFactor");
  if (accountByUid) return accountByUid;

  const accountByEmail = await User.findOne({ email }).select(
    "+firebaseUid +twoFactor",
  );
  if (accountByEmail) {
    if (
      accountByEmail.firebaseUid &&
      accountByEmail.firebaseUid !== decodedToken.uid
    ) {
      throw new ApiError(409, "This email is linked to a different Google account");
    }
    accountByEmail.firebaseUid = decodedToken.uid;
    try {
      await accountByEmail.save();
      return accountByEmail;
    } catch (error) {
      if (error.code !== 11000) throw error;
      const linkedAccount = await User.findOne({
        firebaseUid: decodedToken.uid,
      }).select("+firebaseUid +twoFactor");
      if (linkedAccount) return linkedAccount;
      throw new ApiError(409, "This email is linked to a different Google account");
    }
  }

  const displayName =
    typeof decodedToken.name === "string" ? decodedToken.name.trim() : "";
  const suggestedUsername =
    displayName.length >= 2 ? displayName : email.split("@")[0];
  const username =
    suggestedUsername.length >= 2
      ? suggestedUsername.slice(0, 30)
      : "Google User";
  try {
    return await User.create({
      username,
      email,
      firebaseUid: decodedToken.uid,
      avatarUrl:
        typeof decodedToken.picture === "string" ? decodedToken.picture : "",
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const linkedAccount = await User.findOne({
      firebaseUid: decodedToken.uid,
    }).select("+firebaseUid +twoFactor");
    if (linkedAccount) return linkedAccount;
    throw new ApiError(409, "An account with this email already exists");
  }
}

export async function googleLogin(idToken, firebaseAuthProvider = getFirebaseAuth) {
  if (typeof idToken !== "string" || !idToken.trim()) {
    throw new ApiError(400, "A Firebase ID token is required");
  }

  let decodedToken;
  try {
    decodedToken = await firebaseAuthProvider().verifyIdToken(idToken);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (
      [
        "auth/argument-error",
        "auth/id-token-expired",
        "auth/invalid-id-token",
      ].includes(error.code)
    ) {
      throw new ApiError(401, "Google sign-in token is invalid or expired");
    }
    throw error;
  }

  if (
    decodedToken.firebase?.sign_in_provider !== "google.com" ||
    decodedToken.email_verified !== true ||
    typeof decodedToken.email !== "string"
  ) {
    throw new ApiError(401, "A verified Google account is required");
  }

  const email = decodedToken.email.trim().toLowerCase();
  const user = await findGoogleAccount(decodedToken, email);
  return completeLogin(user);
}

export async function getTwoFactorStatus(userId) {
  const user = await User.findById(userId).select("+twoFactor");
  if (!user) throw new ApiError(404, "User not found");
  return { enabled: Boolean(user.twoFactor?.enabled) };
}

export async function beginTwoFactorSetup(userId) {
  const user = await User.findById(userId).select("+twoFactor");
  if (!user) throw new ApiError(404, "User not found");
  if (user.twoFactor?.enabled) {
    throw new ApiError(409, "Two-factor authentication is already enabled");
  }

  const secret = generateTotpSecret();
  const encryptedSecret = encryptTotpSecret(secret, env.totpEncryptionKey);
  const qrCode = await QRCode.toDataURL(createTotpUri(secret, user.email), {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 240,
  });
  user.twoFactor.pendingSecretEncrypted = encryptedSecret;
  user.twoFactor.setupExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
  user.twoFactor.pendingAttempts = 0;
  user.twoFactor.failedAttempts = 0;
  user.twoFactor.lockedUntil = null;
  await user.save();

  return { secret, qrCode };
}

export async function verifyTwoFactorSetup(userId, code) {
  const user = await User.findById(userId).select("+twoFactor");
  if (!user) throw new ApiError(404, "User not found");
  const twoFactor = user.twoFactor;
  if (
    twoFactor?.enabled ||
    !twoFactor?.pendingSecretEncrypted ||
    !twoFactor.setupExpiresAt ||
    twoFactor.setupExpiresAt.getTime() <= Date.now() ||
    twoFactor.pendingAttempts >= MAX_LOGIN_CHALLENGE_ATTEMPTS
  ) {
    throw new ApiError(410, "Two-factor setup expired. Start setup again.");
  }
  assertTotpUnlocked(twoFactor);

  const secret = decryptTotpSecret(
    twoFactor.pendingSecretEncrypted,
    env.totpEncryptionKey,
  );
  const counter = findTotpCounter(secret, code);
  if (counter === null) {
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: userId,
        "twoFactor.enabled": false,
        "twoFactor.pendingSecretEncrypted": twoFactor.pendingSecretEncrypted,
        "twoFactor.pendingAttempts": { $lt: MAX_LOGIN_CHALLENGE_ATTEMPTS },
      },
      { $inc: { "twoFactor.pendingAttempts": 1 } },
      { new: true },
    ).select("+twoFactor");
    if (updatedUser?.twoFactor.pendingAttempts >= MAX_LOGIN_CHALLENGE_ATTEMPTS) {
      await User.findOneAndUpdate(
        {
          _id: userId,
          "twoFactor.pendingSecretEncrypted": twoFactor.pendingSecretEncrypted,
          "twoFactor.pendingAttempts": { $gte: MAX_LOGIN_CHALLENGE_ATTEMPTS },
        },
        {
          $set: {
            "twoFactor.pendingSecretEncrypted": null,
            "twoFactor.setupExpiresAt": null,
            "twoFactor.pendingAttempts": 0,
          },
        },
      );
      throw new ApiError(429, "Too many attempts. Start two-factor setup again.");
    }
    await recordTotpFailure(userId);
    throw new ApiError(401, "The verification code is invalid");
  }

  const activatedUser = await User.findOneAndUpdate(
    {
      _id: userId,
      "twoFactor.enabled": false,
      "twoFactor.pendingSecretEncrypted": twoFactor.pendingSecretEncrypted,
      "twoFactor.setupExpiresAt": { $gt: new Date() },
      "twoFactor.pendingAttempts": { $lt: MAX_LOGIN_CHALLENGE_ATTEMPTS },
      "twoFactor.lastUsedCounter": { $lt: counter },
    },
    {
      $set: {
        "twoFactor.enabled": true,
        "twoFactor.secretEncrypted": twoFactor.pendingSecretEncrypted,
        "twoFactor.pendingSecretEncrypted": null,
        "twoFactor.setupExpiresAt": null,
        "twoFactor.pendingAttempts": 0,
        "twoFactor.lastUsedCounter": counter,
        "twoFactor.failedAttempts": 0,
        "twoFactor.lockedUntil": null,
      },
    },
    { new: true },
  ).select("+twoFactor");
  if (!activatedUser) {
    throw new ApiError(410, "Two-factor setup expired. Start setup again.");
  }
  return { enabled: true };
}

export async function disableTwoFactor(userId, code) {
  const user = await User.findById(userId).select("+twoFactor");
  if (!user) throw new ApiError(404, "User not found");
  if (!user.twoFactor?.enabled || !user.twoFactor.secretEncrypted) {
    throw new ApiError(409, "Two-factor authentication is not enabled");
  }
  assertTotpUnlocked(user.twoFactor);

  const encryptedSecret = user.twoFactor.secretEncrypted;
  const secret = decryptTotpSecret(encryptedSecret, env.totpEncryptionKey);
  const counter = findTotpCounter(secret, code);
  if (counter === null) {
    await recordTotpFailure(userId);
    throw new ApiError(401, "The verification code is invalid");
  }

  const disabledUser = await User.findOneAndUpdate(
    {
      _id: userId,
      "twoFactor.enabled": true,
      "twoFactor.secretEncrypted": encryptedSecret,
      "twoFactor.lastUsedCounter": { $lt: counter },
      $or: [
        { "twoFactor.lockedUntil": null },
        { "twoFactor.lockedUntil": { $lte: new Date() } },
      ],
    },
    {
      $set: {
        "twoFactor.enabled": false,
        "twoFactor.secretEncrypted": null,
        "twoFactor.pendingSecretEncrypted": null,
        "twoFactor.setupExpiresAt": null,
        "twoFactor.pendingAttempts": 0,
        "twoFactor.lastUsedCounter": -1,
        "twoFactor.failedAttempts": 0,
        "twoFactor.lockedUntil": null,
      },
    },
    { new: true },
  ).select("+twoFactor");
  if (!disabledUser) {
    throw new ApiError(401, "The verification code is invalid or already used");
  }
  return { enabled: false };
}

export async function cancelLoginChallenge(token) {
  if (typeof token !== "string" || !token) return;
  await LoginChallenge.deleteOne({ tokenHash: challengeHash(token) });
}

export async function verifyLoginChallenge(token, code) {
  if (typeof token !== "string" || !token) {
    throw new ApiError(401, "The verification challenge expired. Sign in again.");
  }
  const now = new Date();
  const challenge = await LoginChallenge.findOne({
    tokenHash: challengeHash(token),
    expiresAt: { $gt: now },
    attempts: { $lt: MAX_LOGIN_CHALLENGE_ATTEMPTS },
  });
  if (!challenge) {
    throw new ApiError(401, "The verification challenge expired. Sign in again.");
  }

  const user = await User.findById(challenge.userId).select("+twoFactor");
  if (!user?.twoFactor?.enabled || !user.twoFactor.secretEncrypted) {
    await LoginChallenge.deleteOne({ _id: challenge._id });
    throw new ApiError(401, "The verification challenge expired. Sign in again.");
  }
  assertTotpUnlocked(user.twoFactor, now.getTime());

  const secret = decryptTotpSecret(
    user.twoFactor.secretEncrypted,
    env.totpEncryptionKey,
  );
  const counter = findTotpCounter(secret, code, now.getTime());
  if (counter === null) {
    const updatedChallenge = await LoginChallenge.findOneAndUpdate(
      {
        _id: challenge._id,
        attempts: { $lt: MAX_LOGIN_CHALLENGE_ATTEMPTS },
        expiresAt: { $gt: now },
      },
      { $inc: { attempts: 1 } },
      { new: true },
    );
    if (!updatedChallenge) {
      throw new ApiError(429, "Too many verification attempts. Sign in again.");
    }
    await recordTotpFailure(user._id, now.getTime());
    if (updatedChallenge.attempts >= MAX_LOGIN_CHALLENGE_ATTEMPTS) {
      throw new ApiError(429, "Too many verification attempts. Sign in again.");
    }
    throw new ApiError(401, "The verification code is invalid");
  }

  const consumedChallenge = await LoginChallenge.findOneAndDelete({
    _id: challenge._id,
    attempts: { $lt: MAX_LOGIN_CHALLENGE_ATTEMPTS },
    expiresAt: { $gt: now },
  });
  if (!consumedChallenge) {
    throw new ApiError(429, "The verification challenge has already been used");
  }

  const verifiedUser = await User.findOneAndUpdate(
    {
      _id: user._id,
      "twoFactor.enabled": true,
      "twoFactor.secretEncrypted": user.twoFactor.secretEncrypted,
      "twoFactor.lastUsedCounter": { $lt: counter },
      $or: [
        { "twoFactor.lockedUntil": null },
        { "twoFactor.lockedUntil": { $lte: now } },
      ],
    },
    {
      $set: {
        "twoFactor.lastUsedCounter": counter,
        "twoFactor.failedAttempts": 0,
        "twoFactor.lockedUntil": null,
      },
    },
    { new: true },
  ).select("+twoFactor");
  if (!verifiedUser) {
    await recordTotpFailure(user._id, now.getTime());
    throw new ApiError(401, "The verification code is invalid or already used");
  }

  return {
    user: publicUser(verifiedUser),
    token: generateToken(verifiedUser._id),
  };
}

export async function getMe(userId) {
  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, "User not found");
  return publicUser(user);
}
