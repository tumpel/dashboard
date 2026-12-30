import { CircleAlertIcon, CircleCheckIcon, CircleDashedIcon, CircleQuestionMarkIcon } from "lucide-react";
import { useState } from "react";
import type { SubscriptionSummary, WorkProgress, WorkTask } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { ProblemBlock } from "../components/problem-block";
import { Button } from "../components/ui/button";
import { WorkItemLink } from "../components/work-item";
import { useClock } from "../context";
import { useWorkItem } from "../crew-queries";
import { orderTasks, progressParts, progressText, visibleTasks } from "../crew-work";
import { relativeTime } from "../fleet";
import { cn } from "../lib";
import { RowsSkeleton } from "./crews";

const TASK_STATES: Record<WorkTask["state"], { icon: typeof CircleCheckIcon; color: string }> = {
  Blocked: { icon: CircleAlertIcon, color: "text-destructive" },
  Open: { icon: CircleDashedIcon, color: "text-faint" },
  Done: { icon: CircleCheckIcon, color: "text-success" },
  Unrecognised: { icon: CircleQuestionMarkIcon, color: "text-warning" },
};

export const ProgressCounts = ({
  progress,
  className,
  doneClassName,
}: {
  progress: WorkProgress;
  className?: string;
  doneClassName?: string;
}) => {
  const { done, blocked } = progressParts(progress);
  return (
    <span className={className}>
      {doneClassName === undefined ? done : <span className={doneClassName}>{done}</span>}
      {blocked !== undefined && <span className="text-destructive">{blocked}</span>}
    </span>
  );
};

export const Progress = ({ progress }: { progress: WorkProgress }) => {
  const now = useClock();
  const { done, total, blocked, reportedAt } = progress;
  const share = (count: number) => ({ width: `${(count / Math.max(1, total)) * 100}%` });
  return (
    <div className="grid gap-2">
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums">
        <ProgressCounts progress={progress} doneClassName="font-label" />
        <span className="text-xs text-faint">reported {relativeTime(Date.parse(reportedAt), now())}</span>
      </p>
      <div
        role="progressbar"
        aria-label={progressText(progress)}
        aria-valuenow={done}
        aria-valuemin={0}
        aria-valuemax={total}
        className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-muted"
      >
        <span className="bg-success" style={share(done)} />
        <span className="bg-destructive" style={share(blocked)} />
      </div>
    </div>
  );
};

const TaskRow = ({ task: { title, state, note, url } }: { task: WorkTask }) => {
  const { icon: Icon, color } = TASK_STATES[state];
  const label = state === "Unrecognised" ? UNRECOGNISED_LABEL : state;
  return (
    <li className="flex gap-2.5 py-2 text-sm">
      <Icon className={cn("mt-0.5 size-4 shrink-0", color)} aria-label={label} />
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5">
        <span className={cn("leading-snug text-pretty wrap-anywhere", state === "Done" && "text-muted-foreground")}>
          {title}
        </span>
        {note !== undefined && (
          <span
            className={cn(
              "text-xs text-pretty wrap-anywhere",
              state === "Blocked" ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {note}
          </span>
        )}
        {url !== undefined && <WorkItemLink address={url} className="justify-self-start text-xs max-sm:-my-2" />}
      </div>
    </li>
  );
};

export const ReportedTasks = ({ tenantId, work }: { tenantId: string; work: SubscriptionSummary }) => {
  const [all, setAll] = useState(false);
  const full = useWorkItem(tenantId, work.subscriptionId);
  if (full.isPending) return <RowsSkeleton />;
  if (full.data === undefined) return <ProblemBlock error={full.error} onRetry={() => void full.refetch()} />;
  const tasks = orderTasks(full.data.report?.tasks ?? []);
  if (tasks.length === 0) return null;
  const { shown, hidden } = all ? { shown: tasks, hidden: 0 } : visibleTasks(tasks, work.state === "Ended");
  return (
    <div className="grid grid-cols-[minmax(0,1fr)]">
      {shown.length > 0 && (
        <ul aria-label="Tasks" className="-my-2 grid grid-cols-[minmax(0,1fr)]">
          {shown.map((task) => (
            <TaskRow key={`${task.state}:${task.title}:${task.url ?? ""}`} task={task} />
          ))}
        </ul>
      )}
      {hidden > 0 && (
        <Button
          variant="ghost"
          size="xs"
          className={cn("-ml-2 justify-self-start text-muted-foreground", shown.length > 0 && "mt-1.5")}
          onClick={() => setAll(true)}
        >
          Show {hidden} {shown.length === 0 ? "tasks" : "more done"}
        </Button>
      )}
    </div>
  );
};
