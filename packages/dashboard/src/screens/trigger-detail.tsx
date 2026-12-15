import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { PauseIcon, PlayIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Persona } from "../api/port";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { RunState } from "../components/run-state";
import { ScheduleStateBadge, ScheduleTarget } from "../components/schedule-state";
import { SessionListPagination } from "../components/session-list-pagination";
import { TableSkeleton } from "../components/table-skeleton";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader } from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { useTenantApi } from "../context";
import { formatTime, personaName, repositoryLabel } from "../fleet";
import {
  triggerKeys,
  useConnectors,
  useOwner,
  usePersonas,
  useRefusedStarts,
  useSessions,
  useTrigger,
} from "../queries";
import {
  eventLabel,
  filterSummary,
  isSchedule,
  lastRunText,
  nextRunText,
  runsOf,
  type ScheduleTrigger,
  scheduleWhenText,
  shortDelivery,
  sourceLabel,
} from "../triggers";
import { DeleteTriggerDialog } from "./trigger-form";

const ROUTE = "/t/$tenantId/triggers/$triggerId";

const Status = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid content-start gap-1">
    <span className="text-xs font-medium text-muted-foreground">{label}</span>
    <div className="text-sm wrap-anywhere">{children}</div>
  </div>
);

const DetailSkeleton = () => (
  <div className="grid gap-6" aria-busy>
    <Card>
      <CardHeader>
        <Skeleton className="h-6 w-32" />
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-3">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full sm:col-span-3" />
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <Skeleton className="h-6 w-16" />
      </CardHeader>
      <CardContent className="grid gap-2">
        <Skeleton className="h-7 w-full" />
        <Skeleton className="h-7 w-full" />
        <Skeleton className="h-7 w-5/6" />
      </CardContent>
    </Card>
  </div>
);

const ScheduleSummary = ({
  tenantId,
  trigger,
  personas,
}: {
  tenantId: string;
  trigger: ScheduleTrigger;
  personas: Persona[];
}) => {
  const { when, state, lastRun } = trigger.source;
  return (
    <Card className="mb-4" aria-label="Schedule status">
      <CardContent className="grid gap-4 sm:grid-cols-3">
        <Status label="State">
          <div aria-live="polite">
            <ScheduleStateBadge state={state} />
          </div>
        </Status>
        <Status label="Next run">{nextRunText(state)}</Status>
        <Status label="Last run">{lastRunText(lastRun)}</Status>
        <Status label="Schedule">
          <span className="font-mono break-all">{scheduleWhenText(when)}</span>
          {when.kind === "Cron" && <> · {when.timeZone}</>}
        </Status>
        <Status label="Target">
          <ScheduleTarget tenantId={tenantId} trigger={trigger} />
        </Status>
        <Status label="Persona and model">
          {personaName(personas, trigger.personaId)} · {trigger.model}
        </Status>
        <div className="sm:col-span-3">
          <Status label="Prompt">
            <p className="max-w-2xl whitespace-pre-wrap break-words">{trigger.prompt}</p>
          </Status>
        </div>
      </CardContent>
    </Card>
  );
};

export const TriggerScreen = () => {
  const { tenantId, triggerId } = useParams({ from: ROUTE });
  const owner = useOwner(tenantId);
  const trigger = useTrigger(tenantId, triggerId);
  const personas = usePersonas(tenantId);
  const connectors = useConnectors(tenantId);
  const sessions = useSessions(tenantId, triggerId);
  const refused = useRefusedStarts(tenantId, triggerId);
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const toggle = useMutation({
    mutationFn: (paused: boolean) => (paused ? api.resumeTrigger(triggerId) : api.pauseTrigger(triggerId)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: triggerKeys.trigger(tenantId, triggerId), exact: true }),
        queryClient.invalidateQueries({ queryKey: triggerKeys.list(tenantId), exact: true }),
      ]),
  });
  const crumb = (
    <Link to="/t/$tenantId/triggers" params={{ tenantId }} className="hover:underline">
      Triggers /
    </Link>
  );
  if (trigger.isError) {
    return (
      <>
        <PageHeader title="Trigger" crumb={crumb} />
        <ProblemBlock error={trigger.error} onRetry={() => void trigger.refetch()} />
      </>
    );
  }
  if (trigger.isPending) {
    return (
      <>
        <PageHeader title="Trigger" crumb={crumb} />
        <DetailSkeleton />
      </>
    );
  }
  const data = trigger.data;
  const schedule = isSchedule(data) ? data : null;
  const runs = () => {
    if (sessions.isPending || refused.isPending) return <TableSkeleton rows={3} />;
    const rows = runsOf(triggerId, sessions.data ?? [], refused.data ?? []);
    if (rows.length === 0 && !sessions.isLoadingError && !refused.isError) {
      return (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          {schedule === null
            ? `No run yet. A run appears here when a matching ${eventLabel(data.source)} event arrives.`
            : schedule.sessionId === undefined
              ? "No session started and no refused run yet."
              : "No refused run yet."}
        </p>
      );
    }
    return (
      <Table mobile wrapClassName="sm:max-h-[70dvh] sm:overflow-y-auto">
        <TableHeader className="sticky top-0 z-10">
          <TableRow>
            <TableHead>Started</TableHead>
            <TableHead>{schedule === null ? "Delivery" : "Due"}</TableHead>
            <TableHead>Session</TableHead>
            <TableHead>State</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((run) => (
            <TableRow key={`${run.kind}-${run.deliveryId}`}>
              <TableCell label="Started">{formatTime(run.at)}</TableCell>
              {schedule === null ? (
                <TableCell label="Delivery" className="font-mono text-xs break-all" title={run.deliveryId}>
                  {shortDelivery(run.deliveryId)}
                </TableCell>
              ) : (
                <TableCell label="Due" className="whitespace-nowrap">
                  {formatTime(Date.parse(run.deliveryId))}
                </TableCell>
              )}
              <TableCell mobile="primary">
                {run.kind === "Session" ? (
                  <Link
                    to="/t/$tenantId/sessions/$sessionId"
                    params={{ tenantId, sessionId: run.session.sessionId }}
                    className="font-medium wrap-anywhere hover:underline"
                  >
                    {repositoryLabel(run.session.repository)}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">None</span>
                )}
              </TableCell>
              <TableCell mobile="summary">
                <RunState run={run} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  };
  return (
    <>
      <PageHeader
        title={data.name}
        crumb={crumb}
        actions={
          schedule !== null ? (
            owner && (
              <>
                {schedule.sessionId === undefined && schedule.handover === undefined && (
                  <Button variant="outline" asChild>
                    <Link to="/t/$tenantId/triggers/$triggerId/edit" params={{ tenantId, triggerId }}>
                      Edit
                    </Link>
                  </Button>
                )}
                {schedule.source.state.kind !== "Unrecognised" && (
                  <Button
                    variant="outline"
                    disabled={toggle.isPending}
                    onClick={() => toggle.mutate(schedule.source.state.kind === "Paused")}
                  >
                    {schedule.source.state.kind === "Paused" ? <PlayIcon aria-hidden /> : <PauseIcon aria-hidden />}
                    {schedule.source.state.kind === "Paused" ? "Resume schedule" : "Pause schedule"}
                  </Button>
                )}
                <Button variant="destructive" asChild>
                  <Link to="." hash="delete">
                    Delete
                  </Link>
                </Button>
              </>
            )
          ) : (
            <>
              {owner && data.sessionId === undefined && (
                <Button variant="outline" asChild>
                  <Link to="/t/$tenantId/triggers/$triggerId/edit" params={{ tenantId, triggerId }}>
                    Edit
                  </Link>
                </Button>
              )}
              <Button variant="outline" asChild>
                <Link to="/t/$tenantId/triggers/$triggerId/edit" params={{ tenantId, triggerId }} hash="test">
                  Test
                </Link>
              </Button>
            </>
          )
        }
      />
      {toggle.isError && <ProblemBlock className="mb-4" error={toggle.error} />}
      {schedule !== null ? (
        <ScheduleSummary tenantId={tenantId} trigger={schedule} personas={personas.data ?? []} />
      ) : (
        <Card className="mb-4">
          <CardContent>
            <p className="text-sm break-words text-muted-foreground">
              {sourceLabel(data.source, connectors.data ?? [])} ·{" "}
              <span className="font-mono break-all">{eventLabel(data.source)}</span> · {filterSummary(data.source)} ·{" "}
              {personaName(personas.data ?? [], data.personaId)} · {data.model}
              {data.source.kind === "Connector" && data.source.repository !== undefined && (
                <> · starts on {repositoryLabel(data.source.repository)}</>
              )}
              {data.sessionId !== undefined && (
                <>
                  {" "}
                  · sends one turn to{" "}
                  <Link
                    to="/t/$tenantId/sessions/$sessionId"
                    params={{ tenantId, sessionId: data.sessionId }}
                    className="font-mono break-all hover:underline"
                  >
                    {data.sessionId}
                  </Link>
                </>
              )}
            </p>
          </CardContent>
        </Card>
      )}
      {personas.isError && (
        <ProblemBlock className="mb-4" error={personas.error} onRetry={() => void personas.refetch()} />
      )}
      <h2 className="mb-2 font-semibold">Runs</h2>
      <div className="grid gap-3">
        {sessions.isLoadingError && <ProblemBlock error={sessions.error} onRetry={() => void sessions.refetch()} />}
        {refused.isError && <ProblemBlock error={refused.error} onRetry={() => void refused.refetch()} />}
        {runs()}
        <SessionListPagination sessions={sessions} />
        <p className="text-xs text-muted-foreground">
          Newest first. Refused starts show for 7 days.
          {schedule?.sessionId !== undefined && " The turns this schedule sends show in its session."}
        </p>
      </div>
      {schedule !== null && owner && <DeleteTriggerDialog tenantId={tenantId} trigger={schedule} />}
    </>
  );
};
