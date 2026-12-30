import { Link, useParams } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { CalendarClockIcon } from "lucide-react";
import { useMemo } from "react";
import type { TriggerSummary } from "../api/port";
import { EmptyState } from "../components/empty-state";
import { ListPagination } from "../components/list-pagination";
import { ListTable } from "../components/list-table";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { PersonaLink, RepositoryLink, TEXT_LINK, TriggerFilter, TriggerSourceLabel } from "../components/references";
import { RunState } from "../components/run-state";
import { ScheduleStateBadge, ScheduleTarget } from "../components/schedule-state";
import { SessionLink } from "../components/session-link";
import { Button } from "../components/ui/button";
import { useTenantApi } from "../context";
import { formatMinute } from "../fleet";
import { bySoonest, byText, byTime, useListPage, useListSearch } from "../list-search";
import { triggerKeys, useConnectors, useOwner, useRefusedStarts, useSessions } from "../queries";
import { eventLabel, isSchedule, lastRunText, runsOf, scheduleWhenText } from "../triggers";

const EventSource = ({ tenantId, trigger }: { tenantId: string; trigger: TriggerSummary }) => {
  const connectors = useConnectors(tenantId);
  return <TriggerSourceLabel tenantId={tenantId} source={trigger.source} connectors={connectors.data ?? []} />;
};

const LastEventRun = ({ tenantId, trigger }: { tenantId: string; trigger: TriggerSummary }) => {
  const sessions = useSessions(tenantId);
  const refused = useRefusedStarts(tenantId, null);
  const { triggerId, lastRunAt } = trigger;
  const runs = runsOf(triggerId, sessions.data ?? [], refused.data ?? []);
  const last = lastRunAt === undefined ? runs[0] : runs.find((run) => run.at === lastRunAt);
  const ranAt = lastRunAt ?? last?.at;
  if (ranAt === undefined) return <span className="block whitespace-normal text-muted-foreground sm:w-24">Never</span>;
  const at = formatMinute(ranAt);
  return (
    <div className="grid justify-items-start gap-0.5 whitespace-normal sm:w-24">
      {last !== undefined && <RunState run={last} />}
      {last?.kind === "Session" ? (
        <Link
          to="/t/$tenantId/sessions/$sessionId"
          params={{ tenantId, sessionId: last.session.sessionId }}
          className={`text-xs ${TEXT_LINK}`}
        >
          {at}
        </Link>
      ) : (
        <span className="text-xs text-muted-foreground">{at}</span>
      )}
    </div>
  );
};

const EventReads = ({ tenantId }: { tenantId: string }) => {
  const connectors = useConnectors(tenantId);
  const sessions = useSessions(tenantId);
  const refused = useRefusedStarts(tenantId, null);
  return (
    <>
      {connectors.isError && <ProblemBlock error={connectors.error} onRetry={() => void connectors.refetch()} />}
      {sessions.isLoadingError && <ProblemBlock error={sessions.error} onRetry={() => void sessions.refetch()} />}
      {refused.isError && <ProblemBlock error={refused.error} onRetry={() => void refused.refetch()} />}
      <ListPagination list={sessions} label="Load older runs" />
    </>
  );
};

const column = createColumnHelper<TriggerSummary>();

const SORTS = {
  name: byText("Name", "Trigger"),
  next: bySoonest("NextRun", "Next run"),
  last: byTime("LastRun", "Last run"),
  updated: byTime("Updated", "Updated"),
};

const columnsFor = (tenantId: string) => [
  column.display({
    id: "name",
    header: "Trigger",
    enableHiding: false,
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/triggers/$triggerId"
        params={{ tenantId, triggerId: row.original.triggerId }}
        className="block font-medium whitespace-normal wrap-anywhere hover:underline sm:w-36"
      >
        {row.original.name}
      </Link>
    ),
  }),
  column.display({
    id: "starts",
    header: "Starts on",
    cell: ({ row: { original: trigger } }) =>
      isSchedule(trigger) ? (
        <span className="grid justify-items-start gap-0.5 whitespace-normal sm:w-44">
          <span className="inline-flex items-center gap-1.5">
            <CalendarClockIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="font-mono text-xs break-all">{scheduleWhenText(trigger.source.when)}</span>
          </span>
          {trigger.source.when.kind === "Cron" && (
            <span className="text-xs text-muted-foreground wrap-anywhere">{trigger.source.when.timeZone}</span>
          )}
        </span>
      ) : (
        <span className="grid justify-items-start gap-0.5 whitespace-normal sm:w-44">
          <span>
            <EventSource tenantId={tenantId} trigger={trigger} />{" "}
            <span className="font-mono text-xs break-all">{eventLabel(trigger.source)}</span>
          </span>
          <span className="text-xs text-muted-foreground wrap-anywhere">
            <TriggerFilter source={trigger.source} />
          </span>
        </span>
      ),
  }),
  column.display({
    id: "persona",
    header: "Persona",
    cell: ({ row }) => (
      <span className="block whitespace-normal sm:w-28">
        <PersonaLink tenantId={tenantId} personaId={row.original.personaId} />
      </span>
    ),
  }),
  column.display({
    id: "target",
    header: "Target",
    cell: ({ row: { original: trigger } }) => (
      <span className="block whitespace-normal wrap-anywhere sm:w-32">
        {isSchedule(trigger) ? (
          <ScheduleTarget tenantId={tenantId} trigger={trigger} />
        ) : trigger.sessionId !== undefined ? (
          <SessionLink tenantId={tenantId} sessionId={trigger.sessionId} />
        ) : trigger.source.kind === "Connector" && trigger.source.repository !== undefined ? (
          <>
            New session on <RepositoryLink repository={trigger.source.repository} />
          </>
        ) : (
          "New session"
        )}
      </span>
    ),
  }),
  column.display({
    id: "next",
    header: "Next run",
    cell: ({ row: { original: trigger } }) => {
      if (!isSchedule(trigger))
        return <span className="block whitespace-normal text-muted-foreground sm:w-22">On the event</span>;
      const { state } = trigger.source;
      if (state.kind !== "Armed") return <ScheduleStateBadge state={state} />;
      return <span className="block whitespace-normal sm:w-22">{formatMinute(Date.parse(state.nextRunAt))}</span>;
    },
  }),
  column.display({
    id: "last",
    header: "Last run",
    cell: ({ row: { original: trigger } }) => {
      if (!isSchedule(trigger)) return <LastEventRun tenantId={tenantId} trigger={trigger} />;
      const { lastRun } = trigger.source;
      return (
        <span className="block whitespace-normal sm:w-22">
          {lastRun.kind === "Ran" ? formatMinute(Date.parse(lastRun.firedAt)) : lastRunText(lastRun)}
        </span>
      );
    },
  }),
  column.display({
    id: "updated",
    header: "Updated",
    cell: ({ row }) => <span className="block whitespace-normal sm:w-22">{formatMinute(row.original.updatedAt)}</span>,
  }),
];

export const TriggersListScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/triggers" });
  const owner = useOwner(tenantId);
  const list = useListSearch(SORTS, "UpdatedDescending");
  const triggers = useListPage(triggerKeys.list(tenantId), list.query, useTenantApi(tenantId).listTriggerPage, list);
  const columns = useMemo(() => columnsFor(tenantId), [tenantId]);
  const create = owner ? (
    <Button render={<Link to="/t/$tenantId/triggers/new" params={{ tenantId }} />}>New trigger</Button>
  ) : null;
  const body = () => {
    if (triggers.isError) return <ProblemBlock error={triggers.error} onRetry={() => void triggers.refetch()} />;
    if (triggers.isEmpty) {
      return (
        <EmptyState
          title="No triggers yet"
          detail={
            owner
              ? "A trigger starts a session when a GitHub or connector event matches its conditions, such as a merged pull request, or on a schedule."
              : "A trigger starts a session when a GitHub or connector event matches its conditions, or on a schedule. An Owner creates them."
          }
          action={create}
        />
      );
    }
    return (
      <div className="grid gap-3">
        <ListTable
          list={list}
          page={triggers.data}
          refreshing={triggers.isPlaceholderData}
          columns={columns}
          keyOf={({ triggerId }) => triggerId}
          mobileCell={{ name: "primary" }}
          noun="trigger"
          hint="Search name"
        />
        {triggers.data?.items.some((trigger) => !isSchedule(trigger)) && <EventReads tenantId={tenantId} />}
      </div>
    );
  };
  return (
    <>
      <PageHeader title="Triggers" actions={triggers.isEmpty ? undefined : (create ?? undefined)} />
      {body()}
    </>
  );
};
