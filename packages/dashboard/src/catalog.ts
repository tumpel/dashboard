import type { EffectiveHarnessVersion, HarnessCatalogEntry, PersonaSummary } from "./api/port";
import { UNRECOGNISED_LABEL } from "./api/wording.ts";

export const HARNESS_LABELS: Record<HarnessCatalogEntry["harness"], string> = {
  ClaudeCode: "Claude Code",
  Codex: "Codex",
  OpenCode: "OpenCode",
  PiDev: "Pi.dev",
  MistralAgent: "Mistral Vibe",
  Gemini: "Gemini CLI",
  Antigravity: "Antigravity",
  Unrecognised: UNRECOGNISED_LABEL,
};

export const catalogEntryOf = (
  catalog: readonly HarnessCatalogEntry[],
  versions: readonly EffectiveHarnessVersion[],
  harness: PersonaSummary["harness"],
): HarnessCatalogEntry | undefined => {
  const runs = versions.find((version) => version.harness === harness)?.harnessVersion;
  return catalog.find((entry) => entry.harness === harness && entry.harnessVersion === runs);
};
