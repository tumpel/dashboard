import type { PrebuildConfiguration, Prebuild as PrebuildRead, SessionPrebuildLayer } from "../../api/port";

export type {
  Prebuild,
  PrebuildConfiguration,
  PrebuildFailure,
  PrebuildPreview,
  PrebuildSettings,
  PrebuildTemplatePullRequest,
  SessionPrebuildLayer,
} from "../../api/port";

export type PrebuildConfigurationStatus = PrebuildConfiguration["status"];
export type PrebuildState = PrebuildConfigurationStatus["state"];
export type BrokenStatus = Extract<PrebuildConfigurationStatus, { state: "Failing" | "Failed" }>;
export type PrebuildFailingReason = Extract<PrebuildConfigurationStatus, { state: "Failing" }>["reason"];
export type PrebuildKey = BrokenStatus["failedKey"] & {};
export type PrebuildBuildState = PrebuildRead["status"]["state"];
export type PrebuildStartedBy = PrebuildRead["startedBy"];
export type PrebuildLayerAbsence = Extract<SessionPrebuildLayer, { layer: "None" }>["reason"];

export const isBroken = (status: PrebuildConfigurationStatus): status is BrokenStatus =>
  status.state === "Failing" || status.state === "Failed";

export const shortDigest = (digest: string): string => `sha256:${digest.slice(0, 12)}`;

export const repositoryName = (url: string): string => url.replace("https://github.com/", "");

export const logSessionId = (logUrl: string): string | null =>
  /\/v1\/sessions\/([^/]+)\/transcript$/.exec(new URL(logUrl).pathname)?.[1] ?? null;
