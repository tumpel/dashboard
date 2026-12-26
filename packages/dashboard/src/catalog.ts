import type { HarnessCatalogEntry, PersonaSummary } from "./api/port";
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

export const PROVIDER_LABELS: Record<HarnessCatalogEntry["credentials"][number]["provider"], string> = {
  Anthropic: "Anthropic",
  OpenAi: "OpenAI",
  Mistral: "Mistral",
  Google: "Google",
  OpenRouter: "OpenRouter",
  TypeSafe: "TypeSafe",
  Unrecognised: UNRECOGNISED_LABEL,
};

export const catalogEntryOf = (
  catalog: readonly HarnessCatalogEntry[],
  harness: PersonaSummary["harness"],
): HarnessCatalogEntry | undefined => catalog.find((entry) => entry.harness === harness);
