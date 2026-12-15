import { CircleAlertIcon } from "lucide-react";
import type { Host, Session } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { cn } from "../lib";
import { Badge } from "./ui/badge";

const HOST_STATE_TINT: Partial<Record<Host["state"], string>> = {
  Online: "[--c:var(--fabric-live)]",
  Offline: "[--c:var(--fabric-bad)]",
  Enrolled: "[--c:var(--fabric-accent)]",
  Revoked: "[--c:var(--fabric-faint)]",
};

export const HostStateBadge = ({ state }: { state: Host["state"] }) => (
  <span
    className={cn(
      "tint inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium",
      HOST_STATE_TINT[state] ?? "[--c:var(--fabric-warn)]",
    )}
  >
    {state === "Offline" && <CircleAlertIcon aria-hidden />}
    {state === "Unrecognised" ? UNRECOGNISED_LABEL : state}
  </span>
);

export const SessionStateBadge = ({ state }: { state: Session["state"] }) => {
  if (state === "Running") return <Badge variant="primary">Running</Badge>;
  if (state === "Stopping") return <Badge variant="warning">Stopping</Badge>;
  if (state === "Archived") return <Badge variant="grey">Archived</Badge>;
  if (state === "Failed")
    return (
      <Badge variant="destructive">
        <CircleAlertIcon aria-hidden />
        Failed
      </Badge>
    );
  return <Badge variant="outline">{state === "Unrecognised" ? UNRECOGNISED_LABEL : state}</Badge>;
};
