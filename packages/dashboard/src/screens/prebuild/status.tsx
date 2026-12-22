import { CircleAlertIcon } from "lucide-react";
import { StateBadge } from "../../components/status-badge";
import type { BrokenStatus, PrebuildBuildState, PrebuildFailingReason, PrebuildKey, PrebuildState } from "./model";
import { shortDigest } from "./model";

const STATUS_TINT: Partial<Record<PrebuildState, string>> = {
  Pending: "[--c:var(--fabric-accent)]",
  Active: "[--c:var(--fabric-good)]",
  Inactive: "[--c:var(--fabric-faint)]",
  Failing: "[--c:var(--fabric-warn)]",
  Failed: "[--c:var(--fabric-bad)]",
};

const BUILD_TINT: Partial<Record<PrebuildBuildState, string>> = {
  Dispatched: "[--c:var(--fabric-accent)]",
  Building: "[--c:var(--fabric-live)]",
  Converting: "[--c:var(--fabric-live)]",
  Done: "[--c:var(--fabric-good)]",
  Failed: "[--c:var(--fabric-bad)]",
};

export const PrebuildStatusBadge = ({ state }: { state: PrebuildState }) => (
  <StateBadge
    state={state}
    tint={STATUS_TINT}
    fallback="[--c:var(--fabric-warn)]"
    icon={state === "Failing" || state === "Failed" ? <CircleAlertIcon className="size-3" aria-hidden /> : undefined}
  />
);

export const BuildStateBadge = ({ state }: { state: PrebuildBuildState }) => (
  <StateBadge
    state={state}
    tint={BUILD_TINT}
    fallback="[--c:var(--fabric-warn)]"
    labels={{ Dispatched: "Waiting for a host" }}
  />
);

const STATUS_MEANING: Partial<Record<PrebuildState, string>> = {
  Pending: "The first build is running. Sessions start on the plain base image until it is done.",
  Active: "Sessions start from the newest prebuild. A merge that changes the key files builds a new one.",
  Inactive: "Tumpel builds nothing and sessions start on the plain base image. The newest prebuild is kept.",
  Failing: "New sessions are refused until a build succeeds. Start without prebuild to fix the cause.",
  Failed: "Builds failed too often in a row, so Tumpel stopped building. New sessions are refused.",
};

export const statusMeaning = (state: PrebuildState): string =>
  STATUS_MEANING[state] ?? "This dashboard does not recognise this status. Reload the page; an update likely fixes it.";

const REASON_TITLE: Partial<Record<PrebuildFailingReason, string>> = {
  BuildFailed: "The build failed",
  ConfigInvalid: "The devcontainer config cannot build",
  ConfigRemoved: "The devcontainer config is gone",
  CacheKeyMissing: "The cache key is missing",
  BaseImageGone: "The base image is no longer kept",
};

export const KeyDigests = ({ prebuildKey }: { prebuildKey: PrebuildKey }) => (
  <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[8rem_minmax(0,1fr)]">
    <dt className="text-muted-foreground">Key files</dt>
    <dd className="min-w-0 font-mono text-[13px] break-all">{shortDigest(prebuildKey.inputDigest)}</dd>
    <dt className="text-muted-foreground">Base image</dt>
    <dd className="min-w-0 font-mono text-[13px] break-all">{shortDigest(prebuildKey.guestImageDigest)}</dd>
  </dl>
);

export const FailureSummary = ({ status, failureLimit }: { status: BrokenStatus; failureLimit: number }) => (
  <div className="grid gap-3">
    <div className="grid gap-1">
      <h3 className="font-semibold">
        {status.state === "Failed" ? "Builds stopped" : (REASON_TITLE[status.reason] ?? "The prebuild is failing")}
      </h3>
      <p className="text-sm wrap-anywhere">{status.detail}</p>
      <p className="text-sm text-muted-foreground">
        {status.failedBuilds} of {failureLimit} failed builds in a row.
        {status.state === "Failing" && " Reaching the limit stops automatic builds."}
      </p>
    </div>
    {status.failedKey !== null && (
      <div className="grid gap-1">
        <h4 className="text-sm font-medium">Failed key</h4>
        <p className="text-xs text-muted-foreground">A merge with these key files starts no build until they change.</p>
        <KeyDigests prebuildKey={status.failedKey} />
      </div>
    )}
  </div>
);
