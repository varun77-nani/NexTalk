import assert from "node:assert/strict";
import test from "node:test";
import { errorHandler } from "../src/middleware/errorHandler.js";
import ApiError from "../src/utils/ApiError.js";

function responseStub() {
  return {
    statusCode: null,
    body: null,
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

test("returns explicitly safe configuration errors to the client", () => {
  const response = responseStub();

  const originalError = console.error;
  console.error = () => {};
  try {
    errorHandler(
      new ApiError(
        503,
        "Set TOTP_ENCRYPTION_KEY to a Base64-encoded 32-byte key.",
        { expose: true },
      ),
      {},
      response,
      () => {},
    );
  } finally {
    console.error = originalError;
  }

  assert.equal(response.statusCode, 503);
  assert.deepEqual(response.body, {
    message: "Set TOTP_ENCRYPTION_KEY to a Base64-encoded 32-byte key.",
  });
});

test("keeps unexpected server errors hidden from clients", () => {
  const response = responseStub();
  const originalError = console.error;
  console.error = () => {};
  try {
    errorHandler(new Error("sensitive internal details"), {}, response, () => {});
  } finally {
    console.error = originalError;
  }

  assert.equal(response.statusCode, 500);
  assert.deepEqual(response.body, { message: "Internal server error" });
});
