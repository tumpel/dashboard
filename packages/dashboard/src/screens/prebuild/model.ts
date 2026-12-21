export interface PrebuildKey {
  inputDigest: string;
  guestImageDigest: string;
}

export type PrebuildFailingReason =
  | "BuildFailed"
  | "ConfigInvalid"
  | "ConfigRemoved"
  | "CacheKeyMissing"
  | "BaseImageGone";

export type PrebuildConfigurationStatus =
  | { state: "Pending"; prebuildId: string | null }
  | { state: "Active"; prebuildId: string | null }
  | { state: "Inactive"; prebuildId: string | null }
  | {
      state: "Failing";
      reason: PrebuildFailingReason;
      detail: string;
      failedKey: PrebuildKey | null;
      failedBuilds: number;
    }
  | { state: "Failed"; detail: string; failedKey: PrebuildKey; failedBuilds: number };

export type PrebuildState = PrebuildConfigurationStatus["state"];

export interface PrebuildConfiguration {
  prebuildConfigurationId: string;
  repository: string;
  branch: string;
  secretSetIds: string[];
  automaticBuilds: boolean;
  rebuildOnBaseImageChange: boolean;
  status: PrebuildConfigurationStatus;
  principalId: string;
  onboardedAt: string;
}

export type PrebuildStartedBy =
  | { kind: "Onboarding"; principalId: string }
  | { kind: "Person"; principalId: string }
  | { kind: "Merge"; deliveryId: string }
  | { kind: "BaseImageRelease"; releaseVersion: string };

export type PrebuildBuildState = "Dispatched" | "Building" | "Converting" | "Done" | "Failed";

export interface Prebuild {
  prebuildId: string;
  branch: string;
  headSha: string;
  key: PrebuildKey;
  state: PrebuildBuildState;
  startedBy: PrebuildStartedBy;
  startedAt: string;
  logUrl: string;
}

export interface PrebuildSettings {
  failureLimit: number;
  keptBaseImages: number;
  maxSecretSets: number;
}

export interface PrebuildFinding {
  code: string;
  field: string;
  detail: string;
  fix: string;
}

export interface PrebuildPreview {
  keyFiles: string[];
  commands: { label: string; command: string }[];
  findings: PrebuildFinding[];
}

export type PrebuildLayerAbsence =
  | "BuildsPrebuild"
  | "HostNotAmd64"
  | "HostOutdated"
  | "NotOnboarded"
  | "Pending"
  | "Inactive"
  | "Failing"
  | "Failed"
  | "NoPrebuildYet"
  | "NoPrebuildRequested";

export type SessionPrebuildLayer =
  | { layer: "Hit"; prebuildId: string; layerDigest: string }
  | { layer: "Miss"; prebuildId: string; layerDigest: string; inputDigest: string }
  | { layer: "None"; reason: PrebuildLayerAbsence; detail: string };

export const shortDigest = (digest: string): string => `sha256:${digest.slice(0, 12)}`;

export const repositoryName = (url: string): string => url.replace("https://github.com/", "");
