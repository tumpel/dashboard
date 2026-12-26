import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { PauseIcon, PlayIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Trigger } from "../api/port";
import { ListPagination } from "../components/list-pagination";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { PersonaLink, RepositoryLink, TriggerFilter, TriggerSourceLabel } from "../components/references";
import { RunState } from "../components/run-state";
import { ScheduleStateBadge, ScheduleTarget } from "../components/schedule-state";
import { TableSkeleton } from "../components/table-skeleton";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { useTenantApi } from "../context";
import { formatTime, repositoryLabel } from "../fleet";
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
  isSchedule,
  lastRunText,
  nextRunText,
  runsOf,
  type ScheduleTrigger,
  scheduleWhenText,
  shortDelivery,
} from "../triggers";
import { DeleteTriggerDialog } from "./trigger-form";

const ROUTE = "/t/$tenantId/triggers/$triggerId";

const modelText = ({ model, sessionId }: Pick<Trigger, "model" | "sessionId">): string =>
  sessionId === undefined ? (model ?? "model follows the persona") : "model follows the session";

const Status = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid content-start gap-1">
    <span className="text-xs font-medium text-muted-foreground">{label}</span>
    <div className="text-sm">{children}</div>
  </div>
);

const ScheduleSummary = ({ tenantId, trigger }: { tenantId: string; trigger: ScheduleTrigger }) => {
  const { when, state, lastRun } = trigger.source;
  return (
    <Card role="region" className="mb-4" aria-label="Schedule status">
      <CardHeader>
        <CardTitle>Schedule</CardTitle>
      </CardHeader>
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
          <PersonaLink tenantId={tenantId} personaId={trigger.personaId} /> · {modelText(trigger)}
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

const DetailSkeleton = () => (
  <Card aria-busy>
    <CardHeader>
      <Skeleton className="h-6 w-28" />
    </CardHeader>
    <CardContent className="grid gap-4 sm:grid-cols-3">
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-24 w-full sm:col-span-3" />
    </CardContent>
  </Card>
);

export const TriggerScreen = () => {
  const { tenantId, triggerId } = useParams({ from: ROUTE });
  const owner = useOwner(tenantId);
  const trigger = useTrigger(tenantId, triggerId);
  const personas = usePersonas(tenantId);
  const connectors = useConnectors(tenantId);
  const sessions = useSessions(tenantId, { triggerId });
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
      <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
        <Table>
          <TableHeader>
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
                <TableCell data-label="Started">{formatTime(run.at)}</TableCell>
                {schedule === null ? (
                  <TableCell data-label="Delivery" className="font-mono text-xs break-all" title={run.deliveryId}>
                    {shortDelivery(run.deliveryId)}
                  </TableCell>
                ) : (
                  <TableCell data-label="Due">{formatTime(Date.parse(run.deliveryId))}</TableCell>
                )}
                <TableCell data-mobile="primary">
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
                <TableCell data-mobile="summary">
                  <RunState run={run} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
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
                  <Button
                    variant="outline"
                    render={<Link to="/t/$tenantId/triggers/$triggerId/edit" params={{ tenantId, triggerId }} />}
                  >
                    Edit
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
                <Button variant="destructive" render={<Link to="." hash="delete" />}>
                  Delete
                </Button>
              </>
            )
          ) : (
            <>
              {owner && data.sessionId === undefined && (
                <Button
                  variant="outline"
                  render={<Link to="/t/$tenantId/triggers/$triggerId/edit" params={{ tenantId, triggerId }} />}
                >
                  Edit
                </Button>
              )}
              <Button
                variant="outline"
                render={
                  <Link to="/t/$tenantId/triggers/$triggerId/edit" params={{ tenantId, triggerId }} hash="test" />
                }
              >
                Test
              </Button>
            </>
          )
        }
      />
      {toggle.isError && <ProblemBlock className="mb-4" error={toggle.error} />}
      {schedule !== null ? (
        <ScheduleSummary tenantId={tenantId} trigger={schedule} />
      ) : (
        <p className="mb-4 text-sm break-words text-muted-foreground">
          <TriggerSourceLabel tenantId={tenantId} source={data.source} connectors={connectors.data ?? []} /> ·{" "}
          <span className="font-mono break-all">{eventLabel(data.source)}</span> ·{" "}
          <TriggerFilter source={data.source} /> · <PersonaLink tenantId={tenantId} personaId={data.personaId} /> ·{" "}
          {modelText(data)}
          {data.source.kind === "Connector" && data.source.repository !== undefined && (
            <>
              {" "}
              · starts on <RepositoryLink repository={data.source.repository} />
            </>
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
      )}
      {personas.isError && (
        <ProblemBlock className="mb-4" error={personas.error} onRetry={() => void personas.refetch()} />
      )}
      <h2 className="mb-2 font-semibold">Runs</h2>
      <div className="grid gap-3">
        {sessions.isLoadingError && <ProblemBlock error={sessions.error} onRetry={() => void sessions.refetch()} />}
        {refused.isError && <ProblemBlock error={refused.error} onRetry={() => void refused.refetch()} />}
        {runs()}
        <ListPagination list={sessions} />
        <p className="text-xs text-muted-foreground">
          Newest first. Refused starts show for 7 days.
          {schedule?.sessionId !== undefined && " The turns this schedule sends show in its session."}
        </p>
      </div>
      {schedule !== null && owner && <DeleteTriggerDialog tenantId={tenantId} trigger={schedule} />}
    </>
  );
};
