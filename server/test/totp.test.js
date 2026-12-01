import assert from "node:assert/strict";
import test from "node:test";
import {
  createTotpUri,
  decryptTotpSecret,
  encodeBase32,
  encryptTotpSecret,
  findTotpCounter,
  generateTotpCode,
  isValidTotpEncryptionKey,
} from "../src/utils/totp.js";

const encryptionKey = Buffer.alloc(32, 0x2a).toString("base64");
const rfcSecret = encodeBase32(Buffer.from("12345678901234567890"));

test("generates six-digit TOTP values from the RFC 6238 SHA-1 vectors", () => {
  const vectors = [
    [59, "287082"],
    [1111111109, "081804"],
    [1111111111, "050471"],
    [1234567890, "005924"],
    [2000000000, "279037"],
    [20000000000, "353130"],
  ];

  for (const [seconds, expected] of vectors) {
    assert.equal(
      generateTotpCode(rfcSecret, Math.floor(seconds / 30)),
      expected,
    );
  }
});

test("accepts only six-digit TOTP codes within the configured time window", () => {
  const currentTime = 1_700_000_000_000;
  const currentCounter = Math.floor(currentTime / 1000 / 30);
  const currentCode = generateTotpCode(rfcSecret, currentCounter);
  const previousCode = generateTotpCode(rfcSecret, currentCounter - 1);

  assert.equal(findTotpCounter(rfcSecret, currentCode, currentTime), currentCounter);
  assert.equal(findTotpCounter(rfcSecret, previousCode, currentTime), currentCounter - 1);
  assert.equal(findTotpCounter(rfcSecret, "12345", currentTime), null);
  assert.equal(findTotpCounter(rfcSecret, "abcdef", currentTime), null);
});

test("encrypts TOTP secrets with authenticated encryption", () => {
  const encrypted = encryptTotpSecret(rfcSecret, encryptionKey);

  assert.notEqual(encrypted, rfcSecret);
  assert.equal(decryptTotpSecret(encrypted, encryptionKey), rfcSecret);
  assert.throws(
    () => decryptTotpSecret(encrypted, Buffer.alloc(32, 0x2b).toString("base64")),
    /cannot be decrypted/,
  );
  assert.throws(
    () => encryptTotpSecret(rfcSecret, "not-a-32-byte-key"),
    /TOTP_ENCRYPTION_KEY must be a valid Base64-encoded 32-byte key/,
  );
  assert.throws(
    () => encryptTotpSecret(rfcSecret, ""),
    {
      statusCode: 503,
      expose: true,
      message: /Set TOTP_ENCRYPTION_KEY/,
    },
  );
});

test("accepts only canonical Base64 keys that decode to exactly 32 bytes", () => {
  assert.equal(isValidTotpEncryptionKey(encryptionKey), true);
  assert.equal(isValidTotpEncryptionKey(encryptionKey.replace(/=+$/, "")), true);
  assert.equal(isValidTotpEncryptionKey(undefined), false);
  assert.equal(isValidTotpEncryptionKey("generate-a-private-32-byte-base64-key"), false);
  assert.equal(isValidTotpEncryptionKey(Buffer.alloc(31).toString("base64")), false);
  assert.equal(isValidTotpEncryptionKey(Buffer.alloc(33).toString("base64")), false);
  assert.equal(isValidTotpEncryptionKey(`${encryptionKey} invalid`), false);
});

test("creates authenticator-compatible TOTP provisioning URIs", () => {
  const uri = new URL(createTotpUri(rfcSecret, "person@example.com"));

  assert.equal(uri.protocol, "otpauth:");
  assert.equal(uri.hostname, "totp");
  assert.equal(uri.searchParams.get("secret"), rfcSecret);
  assert.equal(uri.searchParams.get("issuer"), "NexTalk");
  assert.equal(uri.searchParams.get("algorithm"), "SHA1");
  assert.equal(uri.searchParams.get("digits"), "6");
  assert.equal(uri.searchParams.get("period"), "30");
});
