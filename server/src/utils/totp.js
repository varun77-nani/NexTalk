import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import ApiError from "./ApiError.js";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TOTP_PERIOD_SECONDS = 30;

export function encodeBase32(buffer) {
  let value = 0;
  let bits = 0;
  let encoded = "";

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      encoded += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) encoded += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return encoded;
}

function decodeBase32(secret) {
  let value = 0;
  let bits = 0;
  const decoded = [];

  for (const character of secret.toUpperCase().replace(/=+$/, "")) {
    const index = BASE32_ALPHABET.indexOf(character);
    if (index < 0) throw new Error("Stored TOTP secret is invalid");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      decoded.push((value >>> (bits - 8)) & 255);
      bits -= 8;
      value &= (1 << bits) - 1;
    }
  }
  return Buffer.from(decoded);
}

function parseEncryptionKey(value) {
  if (
    typeof value !== "string" ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(value)
  ) {
    return null;
  }
  const key = Buffer.from(value, "base64");
  if (
    key.length !== 32 ||
    key.toString("base64").replace(/=+$/, "") !== value.replace(/=+$/, "")
  ) {
    return null;
  }
  return key;
}

export function isValidTotpEncryptionKey(value) {
  return parseEncryptionKey(value) !== null;
}

function getEncryptionKey(value) {
  if (typeof value !== "string" || !value) {
    throw new ApiError(
      503,
      "Two-factor authentication is not configured. Set TOTP_ENCRYPTION_KEY to a Base64-encoded 32-byte key.",
      { expose: true },
    );
  }
  const key = parseEncryptionKey(value);
  if (!key) {
    throw new ApiError(
      503,
      "TOTP_ENCRYPTION_KEY must be a valid Base64-encoded 32-byte key.",
      { expose: true },
    );
  }
  return key;
}

export function generateTotpSecret() {
  return encodeBase32(randomBytes(20));
}

export function encryptTotpSecret(secret, keyValue) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(keyValue), iv);
  const ciphertext = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(":");
}

export function decryptTotpSecret(encryptedSecret, keyValue) {
  const [version, encodedIv, encodedTag, encodedCiphertext, ...extra] =
    encryptedSecret.split(":");
  if (
    version !== "v1" ||
    !encodedIv ||
    !encodedTag ||
    !encodedCiphertext ||
    extra.length
  ) {
    throw new ApiError(500, "Stored two-factor secret is invalid");
  }

  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      getEncryptionKey(keyValue),
      Buffer.from(encodedIv, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(encodedTag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(encodedCiphertext, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(500, "Stored two-factor secret cannot be decrypted");
  }
}

export function generateTotpCode(secret, counter) {
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", decodeBase32(secret))
    .update(counterBuffer)
    .digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

export function findTotpCounter(secret, code, now = Date.now()) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return null;
  const currentCounter = Math.floor(now / 1000 / TOTP_PERIOD_SECONDS);
  for (const counter of [
    currentCounter,
    currentCounter - 1,
    currentCounter + 1,
  ]) {
    if (counter < 0) continue;
    const expected = Buffer.from(generateTotpCode(secret, counter));
    const supplied = Buffer.from(code);
    if (timingSafeEqual(expected, supplied)) return counter;
  }
  return null;
}

export function createTotpUri(secret, email) {
  const issuer = "NexTalk";
  const label = encodeURIComponent(`${issuer}:${email}`);
  const parameters = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${parameters.toString()}`;
}

export { TOTP_PERIOD_SECONDS };
