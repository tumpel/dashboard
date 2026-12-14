import { CircleAlertIcon } from "lucide-react";
import type { Host, Session } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { cn } from "../lib";
import { Badge } from "./ui/badge";

export const HostStateBadge = ({ state }: { state: Host["state"] }) => {
  if (state === "Online") return <Badge variant="success">Online</Badge>;
  if (state === "Offline")
    return (
      <Badge variant="destructive">
        <CircleAlertIcon aria-hidden />
        Offline
      </Badge>
    );
  if (state === "Revoked") return <Badge variant="grey">Revoked</Badge>;
  return <Badge variant="outline">Enrolled</Badge>;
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
