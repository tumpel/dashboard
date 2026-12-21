const BY_EXTENSION: Record<string, string> = {
  md: "text/markdown",
  txt: "text/plain",
  json: "application/json",
  yaml: "application/yaml",
  yml: "application/yaml",
  toml: "application/toml",
  csv: "application/csv",
  xml: "application/xml",
  js: "application/javascript",
  sh: "text/x-shellscript",
};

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

const utf8Text = (bytes: Uint8Array<ArrayBuffer>): string | null => {
  try {
    return strictDecoder.decode(bytes);
  } catch {
    return null;
  }
};

export const mediaTypeFor = (path: string, bytes: Uint8Array<ArrayBuffer>): string => {
  const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  const named = path.includes(".") ? BY_EXTENSION[extension] : undefined;
  const candidate = named ?? "text/plain";
  return selectsUtf8(candidate) && utf8Text(bytes) !== null ? candidate : "application/octet-stream";
};

export const contentOf = (mediaType: string, bytes: Uint8Array<ArrayBuffer>): string =>
  selectsUtf8(mediaType)
    ? strictDecoder.decode(bytes)
    : btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));

export const bytesOf = (mediaType: string, content: string): Uint8Array<ArrayBuffer> =>
  selectsUtf8(mediaType)
    ? new Uint8Array(new TextEncoder().encode(content))
    : Uint8Array.from(atob(content), (character) => character.charCodeAt(0));
