import type { Persona, PersonaSummary } from "../api/port";

export const personaSummary = (persona: Persona): PersonaSummary => ({
  ...persona,
  files: persona.files.flatMap((file) =>
    file.source === "Unrecognised"
      ? []
      : [
          {
            source: file.source,
            path: file.path,
            mediaType: file.mediaType,
            digest: file.digest,
            sizeBytes: file.sizeBytes,
            createdAt: file.createdAt,
            updatedAt: file.updatedAt,
          },
        ],
  ),
});
