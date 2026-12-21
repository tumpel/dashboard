import assert from "node:assert/strict";
import { test } from "node:test";
import { bytesOf, contentOf, mediaTypeKeeping } from "../src/persona-file-media.ts";

const bytes = (text: string): Uint8Array<ArrayBuffer> => new Uint8Array(new TextEncoder().encode(text));

test("an edited text/plain file is sent as plain text, not as base64", () => {
  assert.equal(contentOf("text/plain", bytes("abcd")), "abcd");
  assert.equal(contentOf("application/json", bytes('{"a":1}')), '{"a":1}');
});

test("a download of a plain text file returns its own bytes and a binary file decodes base64", () => {
  assert.deepEqual(bytesOf("text/plain", "abcd"), new Uint8Array([0x61, 0x62, 0x63, 0x64]));
  assert.deepEqual(bytesOf("application/octet-stream", "YWJjZA=="), new Uint8Array([0x61, 0x62, 0x63, 0x64]));
});

test("a byte order mark and binary bytes survive the wire form of their media type", () => {
  const withMark = new Uint8Array([0xef, 0xbb, 0xbf, 0x68, 0x69]);
  assert.deepEqual(bytesOf("text/plain", contentOf("text/plain", withMark)), withMark);
  const binary = new Uint8Array([0xff, 0xfe, 0x00, 0x01]);
  assert.deepEqual(bytesOf("application/octet-stream", contentOf("application/octet-stream", binary)), binary);
});

test("a text media type falls back to binary when the new bytes are not UTF-8", () => {
  assert.equal(mediaTypeKeeping("text/plain", new Uint8Array([0xff, 0xfe])), "application/octet-stream");
  assert.equal(mediaTypeKeeping("text/plain", bytes("fine")), "text/plain");
});
