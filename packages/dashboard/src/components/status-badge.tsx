import { CircleAlertIcon, LoaderCircleIcon } from "lucide-react";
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

export const HostStateBadge = ({ state }: { state: Host["state"] }) => (
  <span
    className={cn(
      "tint inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium",
      HOST_STATE_TINT[state] ?? "[--c:var(--fabric-warn)]",
    )}
  >
    {state === "Offline" && <CircleAlertIcon className="size-3" aria-hidden />}
    {state === "Unrecognised" ? UNRECOGNISED_LABEL : state}
  </span>
);

export const ConnectionStateBadge = ({ state }: { state: ConnectionSummary["state"] }) => (
  <span
    className={cn(
      "tint inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium",
      CONNECTION_STATE_TINT[state] ?? "[--c:var(--fabric-warn)]",
    )}
  >
    {state === "Unrecognised" ? UNRECOGNISED_LABEL : (CONNECTION_STATE_LABEL[state] ?? state)}
  </span>
);

const SNAPSHOT_OUTCOME_TINT: Partial<Record<Snapshot["outcome"]["state"], string>> = {
  Stored: "[--c:var(--fabric-good)]",
  Failed: "[--c:var(--fabric-bad)]",
};

export const SnapshotOutcomeBadge = ({ state }: { state: Snapshot["outcome"]["state"] }) => (
  <span
    className={cn(
      "tint inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium",
      SNAPSHOT_OUTCOME_TINT[state] ?? "[--c:var(--fabric-warn)]",
    )}
  >
    {state === "Failed" && <CircleAlertIcon className="size-3" aria-hidden />}
    {state === "Unrecognised" ? UNRECOGNISED_LABEL : state}
  </span>
);

export const SessionStateBadge = ({ state }: { state: Session["state"] }) => (
  <span
    className={cn(
      "tint inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium",
      SESSION_STATE_TINT[state] ?? "[--c:var(--fabric-accent)]",
    )}
  >
    {state === "Failed" && <CircleAlertIcon aria-hidden />}
    {state === "Unrecognised" ? UNRECOGNISED_LABEL : state}
  </span>
);

export const PrebuildStateBadge = ({ state }: { state: Prebuild["status"]["state"] }) => (
  <span
    className={cn(
      "tint inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium",
      PREBUILD_STATE_TINT[state] ?? "[--c:var(--fabric-warn)]",
    )}
  >
    {state === "Failed" && <CircleAlertIcon className="size-3" aria-hidden />}
    {state !== "Done" && state !== "Failed" && state !== "Unrecognised" && (
      <LoaderCircleIcon className="size-3 animate-spin" aria-hidden />
    )}
    {state === "Unrecognised" ? UNRECOGNISED_LABEL : state}
  </span>
);
