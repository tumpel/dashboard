import { PERSONA_FILE_MEDIA_TYPE } from "./api/port.ts";

const UTF8_APPLICATION_TYPES: ReadonlySet<string> = new Set([
  "application/javascript",
  "application/ecmascript",
  "application/yaml",
  "application/toml",
  "application/csv",
  "application/x-www-form-urlencoded",
]);

const strictDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export const selectsUtf8 = (mediaType: string): boolean => {
  const [type = "", subtype = ""] = mediaType.toLowerCase().split("/");
  return (
    type === "text" ||
    subtype === "json" ||
    subtype === "xml" ||
    subtype.endsWith("+json") ||
    subtype.endsWith("+xml") ||
    UTF8_APPLICATION_TYPES.has(`${type}/${subtype}`)
  );
};

const isUtf8 = (bytes: Uint8Array<ArrayBuffer>): boolean => {
  try {
    strictDecoder.decode(bytes);
    return true;
  } catch {
    return false;
  }
};

export const mediaTypeKeeping = (mediaType: string, bytes: Uint8Array<ArrayBuffer>): string =>
  selectsUtf8(mediaType) && !isUtf8(bytes) ? PERSONA_FILE_MEDIA_TYPE : mediaType;

export const contentOf = (mediaType: string, bytes: Uint8Array<ArrayBuffer>): string =>
  selectsUtf8(mediaType)
    ? strictDecoder.decode(bytes)
    : btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));

export const bytesOf = (mediaType: string, content: string): Uint8Array<ArrayBuffer> =>
  selectsUtf8(mediaType)
    ? new Uint8Array(new TextEncoder().encode(content))
    : Uint8Array.from(atob(content), (character) => character.charCodeAt(0));
