import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import {
  encodeBase32,
  encryptTotpSecret,
  generateTotpCode,
} from "../src/utils/totp.js";

process.env.MONGO_URI ||= "mongodb://127.0.0.1:27017/nextalk-auth-tests";
process.env.JWT_SECRET = "test-only-jwt-secret-with-at-least-32-characters";
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 0x31).toString("base64");

const [
  { default: User },
  { default: LoginChallenge },
  authService,
  authController,
] = await Promise.all([
  import("../src/models/User.js"),
  import("../src/models/LoginChallenge.js"),
  import("../src/services/authService.js"),
  import("../src/controllers/authController.js"),
]);

async function passwordHash() {
  return bcrypt.hash("correct horse battery staple", 4);
}

function fakeUser(twoFactorEnabled) {
  return {
    _id: "507f1f77bcf86cd799439011",
    username: "Test User",
    email: "test@example.com",
    avatarUrl: "",
    lastSeen: new Date("2026-01-01T00:00:00.000Z"),
    passwordHash: null,
    twoFactor: { enabled: twoFactorEnabled },
  };
}

function mockUserLookup(t, user) {
  t.mock.method(User, "findOne", () => ({
    select: async (projection) => {
      assert.equal(projection, "+passwordHash +twoFactor");
      return user;
    },
  }));
}

function fakeResponse() {
  return {
    body: null,
    cookies: [],
    statusCode: 200,
    cookie(name, value, options) {
      this.cookies.push({ action: "set", name, value, options });
      return this;
    },
    clearCookie(name, options) {
      this.cookies.push({ action: "clear", name, options });
      return this;
    },
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test("password login creates a normal session when two-factor is disabled", async (t) => {
  const user = fakeUser(false);
  user.passwordHash = await passwordHash();
  mockUserLookup(t, user);

  const result = await authService.login({
    email: user.email,
    password: "correct horse battery staple",
  });

  assert.equal(result.twoFactorRequired, undefined);
  assert.equal(result.user.email, user.email);
  assert.equal(result.user.twoFactor, undefined);
  assert.equal(jwt.verify(result.token, process.env.JWT_SECRET).userId, user._id);
});

test("password login creates only a hashed, temporary challenge when two-factor is enabled", async (t) => {
  const user = fakeUser(true);
  user.passwordHash = await passwordHash();
  let storedChallenge;
  mockUserLookup(t, user);
  t.mock.method(LoginChallenge, "deleteMany", async () => ({ deletedCount: 0 }));
  t.mock.method(LoginChallenge, "create", async (challenge) => {
    storedChallenge = challenge;
    return challenge;
  });

  const result = await authService.login({
    email: user.email,
    password: "correct horse battery staple",
  });

  assert.deepEqual(Object.keys(result).sort(), [
    "challengeToken",
    "twoFactorRequired",
  ]);
  assert.equal(result.twoFactorRequired, true);
  assert.equal(typeof result.challengeToken, "string");
  assert.equal("token" in result, false);
  assert.equal("user" in result, false);
  assert.equal(
    storedChallenge.tokenHash,
    createHash("sha256").update(result.challengeToken).digest("hex"),
  );
  assert.notEqual(storedChallenge.tokenHash, result.challengeToken);
  assert.ok(storedChallenge.expiresAt.getTime() <= Date.now() + 5 * 60 * 1000);
});

test("Google login also requires a challenge when the app account has two-factor enabled", async (t) => {
  const user = fakeUser(true);
  user.firebaseUid = "firebase-google-user";
  const decodedToken = {
    uid: user.firebaseUid,
    email: user.email,
    email_verified: true,
    firebase: { sign_in_provider: "google.com" },
  };
  let storedChallenge;
  t.mock.method(User, "findOne", (filter) => ({
    select: async (projection) => {
      assert.equal(filter.firebaseUid, user.firebaseUid);
      assert.equal(projection, "+firebaseUid +twoFactor");
      return user;
    },
  }));
  t.mock.method(LoginChallenge, "deleteMany", async () => ({ deletedCount: 0 }));
  t.mock.method(LoginChallenge, "create", async (challenge) => {
    storedChallenge = challenge;
    return challenge;
  });

  const result = await authService.googleLogin(
    "firebase-id-token",
    () => ({
      verifyIdToken: async (token) => {
        assert.equal(token, "firebase-id-token");
        return decodedToken;
      },
    }),
  );

  assert.equal(result.twoFactorRequired, true);
  assert.equal("token" in result, false);
  assert.equal("user" in result, false);
  assert.equal(storedChallenge.userId, user._id);
});

test("incorrect password does not create a two-factor challenge", async (t) => {
  const user = fakeUser(true);
  user.passwordHash = await passwordHash();
  mockUserLookup(t, user);
  t.mock.method(LoginChallenge, "deleteMany", async () => ({ deletedCount: 0 }));
  const createChallenge = t.mock.method(LoginChallenge, "create", async () => {
    assert.fail("A challenge must not be created for an incorrect password");
  });

  await assert.rejects(
    authService.login({ email: user.email, password: "wrong password" }),
    { statusCode: 401, message: "Invalid email or password" },
  );
  assert.equal(createChallenge.mock.callCount(), 0);
});

test("the login controller does not issue the session cookie before TOTP verification", async (t) => {
  const user = fakeUser(true);
  user.passwordHash = await passwordHash();
  mockUserLookup(t, user);
  t.mock.method(LoginChallenge, "deleteMany", async () => ({ deletedCount: 0 }));
  t.mock.method(LoginChallenge, "create", async (challenge) => challenge);
  const response = fakeResponse();

  await authController.login(
    {
      body: {
        email: user.email,
        password: "correct horse battery staple",
      },
      cookies: {},
    },
    response,
  );

  assert.equal(response.statusCode, 202);
  assert.deepEqual(response.body, { twoFactorRequired: true });
  assert.ok(response.cookies.some((cookie) => cookie.name === "loginChallenge"));
  assert.ok(response.cookies.every((cookie) => cookie.name !== "token"));
});

test("the login controller issues a session cookie directly when TOTP is disabled", async (t) => {
  const user = fakeUser(false);
  user.passwordHash = await passwordHash();
  mockUserLookup(t, user);
  const response = fakeResponse();

  await authController.login(
    {
      body: {
        email: user.email,
        password: "correct horse battery staple",
      },
      cookies: {},
    },
    response,
  );

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.user.email, user.email);
  assert.ok(response.cookies.some((cookie) => cookie.name === "token"));
  assert.ok(response.cookies.some((cookie) => cookie.action === "clear" && cookie.name === "loginChallenge"));
});

test("the final session is issued only after a valid one-time TOTP challenge", async (t) => {
  const now = Date.now();
  const counter = Math.floor(now / 1000 / 30) + 1;
  const secret = encodeBase32(Buffer.alloc(20, 0x5c));
  const encryptedSecret = encryptTotpSecret(
    secret,
    process.env.TOTP_ENCRYPTION_KEY,
  );
  const user = fakeUser(true);
  user.twoFactor = {
    enabled: true,
    secretEncrypted: encryptedSecret,
    lastUsedCounter: counter - 2,
    failedAttempts: 0,
    lockedUntil: null,
  };
  const challenge = {
    _id: "507f1f77bcf86cd799439012",
    userId: user._id,
    attempts: 0,
    expiresAt: new Date(now + 60_000),
  };
  const rawChallenge = "one-time-random-challenge";

  t.mock.method(LoginChallenge, "findOne", (filter) => {
    assert.equal(
      filter.tokenHash,
      createHash("sha256").update(rawChallenge).digest("hex"),
    );
    return challenge;
  });
  t.mock.method(User, "findById", () => ({
    select: async () => user,
  }));
  t.mock.method(LoginChallenge, "findOneAndDelete", async (filter) => {
    assert.equal(filter._id, challenge._id);
    return challenge;
  });
  t.mock.method(User, "findOneAndUpdate", (filter, update) => ({
    select: async () => {
      assert.equal(filter["twoFactor.lastUsedCounter"].$lt, counter);
      assert.equal(update.$set["twoFactor.lastUsedCounter"], counter);
      return user;
    },
  }));

  const result = await authService.verifyLoginChallenge(
    rawChallenge,
    generateTotpCode(secret, counter),
  );

  assert.equal(result.user.email, user.email);
  assert.equal(result.user.twoFactor, undefined);
  assert.equal(jwt.verify(result.token, process.env.JWT_SECRET).userId, user._id);
});

test("enrollment stores an encrypted secret and enables only after code verification", async (t) => {
  const user = fakeUser(false);
  user.twoFactor = {
    enabled: false,
    pendingSecretEncrypted: null,
    setupExpiresAt: null,
    pendingAttempts: 0,
    lastUsedCounter: -1,
    failedAttempts: 0,
    lockedUntil: null,
  };
  user.save = async () => {};
  t.mock.method(User, "findById", () => ({
    select: async () => user,
  }));

  const setup = await authService.beginTwoFactorSetup(user._id);
  assert.match(setup.secret, /^[A-Z2-7]+$/);
  assert.match(setup.qrCode, /^data:image\/png;base64,/);
  assert.notEqual(user.twoFactor.pendingSecretEncrypted, setup.secret);

  const counter = Math.floor(Date.now() / 1000 / 30) + 1;
  const activatedUser = {
    ...user,
    twoFactor: { ...user.twoFactor, enabled: true },
  };
  t.mock.method(User, "findOneAndUpdate", (filter, update) => ({
    select: async () => {
      assert.equal(filter["twoFactor.enabled"], false);
      assert.equal(update.$set["twoFactor.enabled"], true);
      assert.equal(update.$set["twoFactor.lastUsedCounter"], counter);
      return activatedUser;
    },
  }));

  const result = await authService.verifyTwoFactorSetup(
    user._id,
    generateTotpCode(setup.secret, counter),
  );
  assert.deepEqual(result, { enabled: true });
});

test("disabling two-factor requires and consumes a fresh authenticator code", async (t) => {
  const counter = Math.floor(Date.now() / 1000 / 30) + 1;
  const secret = encodeBase32(Buffer.alloc(20, 0x67));
  const encryptedSecret = encryptTotpSecret(
    secret,
    process.env.TOTP_ENCRYPTION_KEY,
  );
  const user = fakeUser(true);
  user.twoFactor = {
    enabled: true,
    secretEncrypted: encryptedSecret,
    lastUsedCounter: counter - 2,
    failedAttempts: 0,
    lockedUntil: null,
  };
  const disabledUser = {
    ...user,
    twoFactor: { ...user.twoFactor, enabled: false },
  };
  t.mock.method(User, "findById", () => ({
    select: async () => user,
  }));
  t.mock.method(User, "findOneAndUpdate", (filter, update) => ({
    select: async () => {
      assert.equal(filter["twoFactor.enabled"], true);
      assert.equal(filter["twoFactor.lastUsedCounter"].$lt, counter);
      assert.equal(update.$set["twoFactor.enabled"], false);
      return disabledUser;
    },
  }));

  const result = await authService.disableTwoFactor(
    user._id,
    generateTotpCode(secret, counter),
  );
  assert.deepEqual(result, { enabled: false });
});
