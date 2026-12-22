import type {
  PrebuildConfiguration,
  PrebuildConfigurationPatch,
  Prebuild as PrebuildRead,
  SessionPrebuildLayer,
} from "../../api/port";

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

interface SecretSetEdit {
  kind: "SecretSet";
  secretSetId: string;
  attached: boolean;
}

export type ConfigurationEdit =
  | SecretSetEdit
  | { kind: "Fields"; patch: Omit<PrebuildConfigurationPatch, "secretSetIds"> };

export const withSecretSet = (secretSetIds: readonly string[], edit: SecretSetEdit): string[] => {
  const others = secretSetIds.filter((secretSetId) => secretSetId !== edit.secretSetId);
  return edit.attached ? [...others, edit.secretSetId] : others;
};

export const withEdit = (configuration: PrebuildConfiguration, edit: ConfigurationEdit): PrebuildConfiguration =>
  edit.kind === "SecretSet"
    ? { ...configuration, secretSetIds: withSecretSet(configuration.secretSetIds, edit) }
    : { ...configuration, ...edit.patch };

export const isBroken = (status: PrebuildConfigurationStatus): status is BrokenStatus =>
  status.state === "Failing" || status.state === "Failed";

export const shortDigest = (digest: string): string => `sha256:${digest.slice(0, 12)}`;

export const repositoryName = (url: string): string => url.replace("https://github.com/", "");

export const logSessionId = (logUrl: string): string | null =>
  /\/v1\/sessions\/([^/]+)\/transcript$/.exec(new URL(logUrl).pathname)?.[1] ?? null;
