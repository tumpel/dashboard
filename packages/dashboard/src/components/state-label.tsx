import {
  ArchiveIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleDotDashedIcon,
  CircleDotIcon,
  CirclePauseIcon,
  CircleQuestionMarkIcon,
  CircleStopIcon,
  MoonIcon,
} from "lucide-react";
import type { Session, SubscriptionState, TurnSummary } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { cn } from "../lib";

export type LabelledState = Session["state"] | TurnSummary["state"] | SubscriptionState;

const STATES: Record<LabelledState, { tint: string; icon: typeof CircleDotIcon }> = {
  Queued: { tint: "[--c:var(--fabric-accent)]", icon: CircleDashedIcon },
  Offered: { tint: "[--c:var(--fabric-accent)]", icon: CircleDashedIcon },
  Starting: { tint: "[--c:var(--fabric-live)]", icon: CircleDotDashedIcon },
  Running: { tint: "[--c:var(--fabric-live)]", icon: CircleDotIcon },
  Active: { tint: "[--c:var(--fabric-live)]", icon: CircleDotIcon },
  Idle: { tint: "[--c:var(--fabric-faint)]", icon: CirclePauseIcon },
  Paused: { tint: "[--c:var(--fabric-warn)]", icon: CirclePauseIcon },
  Suspended: { tint: "[--c:var(--fabric-faint)]", icon: MoonIcon },
  Stopping: { tint: "[--c:var(--fabric-warn)]", icon: CircleStopIcon },
  Stopped: { tint: "[--c:var(--fabric-faint)]", icon: CircleStopIcon },
  Ended: { tint: "[--c:var(--fabric-faint)]", icon: CircleStopIcon },
  Archived: { tint: "[--c:var(--fabric-faint)]", icon: ArchiveIcon },
  Completed: { tint: "[--c:var(--fabric-good)]", icon: CircleCheckIcon },
  Failed: { tint: "[--c:var(--fabric-bad)]", icon: CircleAlertIcon },
  Unknown: { tint: "[--c:var(--fabric-warn)]", icon: CircleQuestionMarkIcon },
  Unrecognised: { tint: "[--c:var(--fabric-warn)]", icon: CircleQuestionMarkIcon },
};

export const StateLabel = ({
  state,
  text = state === "Unrecognised" ? UNRECOGNISED_LABEL : state,
  className,
}: {
  state: LabelledState;
  text?: string;
  className?: string;
}) => {
  const { tint, icon: Icon } = STATES[state];
  return (
    <span
      className={cn("tint inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-xs", tint, className)}
    >
      <Icon className={cn("size-3.5", state === "Running" && "motion-safe:animate-pulse")} aria-hidden />
      {text}
    </span>
  );
};
