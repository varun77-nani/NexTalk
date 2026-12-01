import assert from "node:assert/strict";
import test from "node:test";
import { MAX_UPLOAD_SIZE, validateUpload } from "../src/services/mediaService.js";

test("validates image file signatures and normalizes path-like filenames", () => {
  const result = validateUpload({
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00]),
    filename: "C:\\fakepath\\photo.jpg",
    mimeType: "image/jpeg",
  });
  assert.equal(result.filename, "photo.jpg");
  assert.equal(result.type, "image");
  assert.equal(result.mimeType, "image/jpeg");
});

test("accepts supported document formats and plain UTF-8 text", () => {
  const pdf = validateUpload({
    buffer: Buffer.from("%PDF-1.7"),
    filename: "brief.pdf",
    mimeType: "application/pdf",
  });
  const text = validateUpload({
    buffer: Buffer.from("notes for the group"),
    filename: "notes.txt",
    mimeType: "text/plain",
  });
  assert.equal(pdf.type, "file");
  assert.equal(text.type, "file");
});

test("validates video signatures and reports video messages", () => {
  const buffer = Buffer.alloc(12);
  buffer.write("ftyp", 4, "ascii");
  const result = validateUpload({
    buffer,
    filename: "clip.mp4",
    mimeType: "video/mp4",
  });
  assert.equal(result.type, "video");
  assert.equal(result.mimeType, "video/mp4");
});

test("rejects empty, oversized, unsupported, or mismatched uploads", () => {
  assert.throws(
    () => validateUpload({ buffer: Buffer.alloc(0), filename: "empty.txt" }),
    /non-empty/,
  );
  assert.throws(
    () => validateUpload({ buffer: Buffer.alloc(MAX_UPLOAD_SIZE + 1), filename: "large.pdf" }),
    /10 MB/,
  );
  assert.throws(
    () => validateUpload({ buffer: Buffer.from("data"), filename: "script.svg" }),
    /not supported/,
  );
  assert.throws(
    () => validateUpload({
      buffer: Buffer.from("%PDF-1.7"),
      filename: "brief.pdf",
      mimeType: "image/png",
    }),
    /does not match/,
  );
});

test("rejects content with a file extension that does not match its signature", () => {
  assert.throws(
    () => validateUpload({
      buffer: Buffer.from("<script>alert(1)</script>"),
      filename: "photo.png",
      mimeType: "image/png",
    }),
    /contents do not match/,
  );
});
