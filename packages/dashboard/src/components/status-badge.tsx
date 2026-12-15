import { CircleAlertIcon, LoaderCircleIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { ConnectionSummary, Host, Prebuild, Session, Snapshot } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { cn } from "../lib";

const HOST_STATE_TINT: Partial<Record<Host["state"], string>> = {
  Online: "[--c:var(--fabric-live)]",
  Offline: "[--c:var(--fabric-bad)]",
  Enrolled: "[--c:var(--fabric-accent)]",
  Revoked: "[--c:var(--fabric-faint)]",
};

const PREBUILD_STATE_TINT: Partial<Record<Prebuild["status"]["state"], string>> = {
  Done: "[--c:var(--fabric-good)]",
  Failed: "[--c:var(--fabric-bad)]",
  Dispatched: "[--c:var(--fabric-accent)]",
  Building: "[--c:var(--fabric-live)]",
  Converting: "[--c:var(--fabric-live)]",
};

const CONNECTION_STATE_TINT: Partial<Record<ConnectionSummary["state"], string>> = {
  Connected: "[--c:var(--fabric-good)]",
  NotConnected: "[--c:var(--fabric-faint)]",
  NotConfigured: "[--c:var(--fabric-warn)]",
};

const CONNECTION_STATE_LABEL: Partial<Record<ConnectionSummary["state"], string>> = {
  NotConnected: "Not connected",
  NotConfigured: "Not configured",
};

const SESSION_STATE_TINT: Partial<Record<Session["state"], string>> = {
  Queued: "[--c:var(--fabric-accent)]",
  Starting: "[--c:var(--fabric-live)]",
  Idle: "[--c:var(--fabric-good)]",
  Running: "[--c:var(--fabric-live)]",
  Stopping: "[--c:var(--fabric-warn)]",
  Suspended: "[--c:var(--fabric-warn)]",
  Stopped: "[--c:var(--fabric-faint)]",
  Failed: "[--c:var(--fabric-bad)]",
  Archived: "[--c:var(--fabric-faint)]",
};

const SNAPSHOT_OUTCOME_TINT: Partial<Record<Snapshot["outcome"]["state"], string>> = {
  Stored: "[--c:var(--fabric-good)]",
  Failed: "[--c:var(--fabric-bad)]",
};

type StateBadgeProps<S extends string> = {
  state: S;
  tint: Partial<Record<S, string>>;
  fallback: string;
  icon?: ReactNode;
  labels?: Partial<Record<S, string>>;
};

const StateBadge = <S extends string>({ state, tint, fallback, icon, labels }: StateBadgeProps<S>) => (
  <span
    className={cn(
      "tint inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-dense font-label",
      tint[state] ?? fallback,
    )}
  >
    {icon}
    {state === "Unrecognised" ? UNRECOGNISED_LABEL : (labels?.[state] ?? state)}
  </span>
);

export const HostStateBadge = ({ state }: { state: Host["state"] }) => (
  <StateBadge
    state={state}
    tint={HOST_STATE_TINT}
    fallback="[--c:var(--fabric-warn)]"
    icon={state === "Offline" ? <CircleAlertIcon className="size-3" aria-hidden /> : undefined}
  />
);

export const ConnectionStateBadge = ({ state }: { state: ConnectionSummary["state"] }) => (
  <StateBadge
    state={state}
    tint={CONNECTION_STATE_TINT}
    fallback="[--c:var(--fabric-warn)]"
    labels={CONNECTION_STATE_LABEL}
  />
);

export const SnapshotOutcomeBadge = ({ state }: { state: Snapshot["outcome"]["state"] }) => (
  <StateBadge
    state={state}
    tint={SNAPSHOT_OUTCOME_TINT}
    fallback="[--c:var(--fabric-warn)]"
    icon={state === "Failed" ? <CircleAlertIcon className="size-3" aria-hidden /> : undefined}
  />
);

export const SessionStateBadge = ({ state }: { state: Session["state"] }) => (
  <StateBadge
    state={state}
    tint={SESSION_STATE_TINT}
    fallback="[--c:var(--fabric-accent)]"
    icon={state === "Failed" ? <CircleAlertIcon aria-hidden /> : undefined}
  />
);

export const PrebuildStateBadge = ({ state }: { state: Prebuild["status"]["state"] }) => (
  <StateBadge
    state={state}
    tint={PREBUILD_STATE_TINT}
    fallback="[--c:var(--fabric-warn)]"
    icon={
      state !== "Done" && state !== "Failed" && state !== "Unrecognised" ? (
        <LoaderCircleIcon className="size-3 animate-spin" aria-hidden />
      ) : undefined
    }
  />
);
