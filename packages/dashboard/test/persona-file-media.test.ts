import assert from "node:assert/strict";
import { test } from "node:test";
import { bytesOf, contentOf, mediaTypeFor, selectsUtf8 } from "../src/persona-file-media.ts";

test("a text file with a byte order mark keeps every byte through the wire text", () => {
  const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0x68, 0x69, 0x0a]);
  const mediaType = mediaTypeFor("CLAUDE.md", bytes);
  assert.equal(mediaType, "text/markdown");
  assert.deepEqual(bytesOf(mediaType, contentOf(mediaType, bytes)), bytes);
});

test("a binary file travels as base64 and comes back unchanged", () => {
  const bytes = new Uint8Array([0xff, 0xfe, 0x00, 0x01]);
  const mediaType = mediaTypeFor("tool.bin", bytes);
  assert.equal(selectsUtf8(mediaType), false);
  assert.equal(contentOf(mediaType, bytes), "//4AAQ==");
  assert.deepEqual(bytesOf(mediaType, contentOf(mediaType, bytes)), bytes);
});
