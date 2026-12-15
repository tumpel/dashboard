import { Link, useParams } from "@tanstack/react-router";
import {
  type ColumnDef,
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { CalendarClockIcon } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import type { Connector, Persona, Session, Trigger, TriggerStartRefused } from "../api/port";
import { ColumnsMenu } from "../components/columns-menu";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { RunState } from "../components/run-state";
import { ScheduleStateBadge, ScheduleTarget } from "../components/schedule-state";
import { SessionListPagination } from "../components/session-list-pagination";
import { TableSkeleton } from "../components/table-skeleton";
import { Button } from "../components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { formatTime, personaName, repositoryLabel } from "../fleet";
import { useConnectors, useOwner, usePersonas, useRefusedStarts, useSessions, useTriggers } from "../queries";
import {
  eventLabel,
  filterSummary,
  isSchedule,
  lastRunText,
  nextRunText,
  runsOf,
  type ScheduleTrigger,
  scheduleWhenText,
  sourceLabel,
} from "../triggers";

type MobileCell = "primary" | "summary" | undefined;

const DataTable = <T,>({
  rows,
  columns,
  mobile,
  count,
  rowKey,
  footer,
}: {
  rows: T[];
  columns: ColumnDef<T, unknown>[];
  mobile: Record<string, MobileCell>;
  count: ReactNode;
  rowKey: (row: T) => string;
  footer?: ReactNode;
}) => {
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const table = useReactTable({
    data: rows,
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
  });
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">{count}</span>
        <ColumnsMenu table={table} />
      </div>
      <Table mobile wrapClassName="sm:max-h-[70dvh] sm:overflow-y-auto">
        <TableHeader className="sticky top-0 z-10">
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => (
                <TableHead key={header.id}>{flexRender(header.column.columnDef.header, header.getContext())}</TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={rowKey(row.original)}>
              {row.getVisibleCells().map((cell) => (
                <TableCell
                  key={cell.id}
                  label={typeof cell.column.columnDef.header === "string" ? cell.column.columnDef.header : undefined}
                  mobile={mobile[cell.column.id]}
                >
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {footer}
    </div>
  );
};

const LastRun = ({
  triggerId,
  sessions,
  refusals,
  hasMore,
}: {
  triggerId: string;
  sessions: Session[];
  refusals: TriggerStartRefused[];
  hasMore: boolean;
}) => {
  const last = runsOf(triggerId, sessions, refusals)[0];
  if (last === undefined)
    return <span className="text-muted-foreground">{hasMore ? "No run in loaded sessions" : "Never"}</span>;
  return (
    <div className="grid justify-items-start gap-0.5">
      <RunState run={last} />
      <span className="text-xs text-muted-foreground">{formatTime(last.at)}</span>
    </div>
  );
};

interface ScheduleRow {
  trigger: ScheduleTrigger;
}

const scheduleColumn = createColumnHelper<ScheduleRow>();

const SCHEDULE_MOBILE: Record<string, MobileCell> = { name: "primary", state: "summary" };

const scheduleColumnsFor = (tenantId: string): ColumnDef<ScheduleRow, unknown>[] => [
  scheduleColumn.display({
    id: "name",
    header: "Name",
    enableHiding: false,
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/triggers/$triggerId"
        params={{ tenantId, triggerId: row.original.trigger.triggerId }}
        className="font-medium wrap-anywhere hover:underline"
      >
        {row.original.trigger.name}
      </Link>
    ),
  }),
  scheduleColumn.display({
    id: "schedule",
    header: "Schedule",
    cell: ({ row }) => {
      const { when } = row.original.trigger.source;
      return (
        <div className="grid justify-items-start gap-0.5">
          <span className="inline-flex items-center gap-1.5">
            <CalendarClockIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="font-mono text-xs break-all">{scheduleWhenText(when)}</span>
          </span>
          {when.kind === "Cron" && <span className="text-xs text-muted-foreground">{when.timeZone}</span>}
        </div>
      );
    },
  }),
  scheduleColumn.display({
    id: "state",
    header: "State",
    cell: ({ row }) => <ScheduleStateBadge state={row.original.trigger.source.state} />,
  }),
  scheduleColumn.display({
    id: "nextRun",
    header: "Next run",
    cell: ({ row }) => <span className="whitespace-nowrap">{nextRunText(row.original.trigger.source.state)}</span>,
  }),
  scheduleColumn.display({
    id: "lastRun",
    header: "Last run",
    cell: ({ row }) => <span className="whitespace-nowrap">{lastRunText(row.original.trigger.source.lastRun)}</span>,
  }),
  scheduleColumn.display({
    id: "target",
    header: "Target",
    cell: ({ row }) => (
      <span className="inline-block max-w-64 whitespace-normal break-words">
        <ScheduleTarget tenantId={tenantId} trigger={row.original.trigger} />
      </span>
    ),
  }),
];

const ScheduleTable = ({ tenantId, schedules }: { tenantId: string; schedules: ScheduleTrigger[] }) => {
  const columns = useMemo(() => scheduleColumnsFor(tenantId), [tenantId]);
  const rows = useMemo(() => schedules.map((trigger) => ({ trigger })), [schedules]);
  return (
    <DataTable
      rows={rows}
      columns={columns}
      mobile={SCHEDULE_MOBILE}
      count={`${schedules.length} ${schedules.length === 1 ? "schedule" : "schedules"}`}
      rowKey={(row) => row.trigger.triggerId}
    />
  );
};

interface EventContext {
  sessions: Session[];
  hasMore: boolean;
  personas: readonly Persona[];
  connectors: readonly Connector[];
}

interface EventRow {
  trigger: Trigger;
  refusals: TriggerStartRefused[];
  context: EventContext;
}

const eventColumn = createColumnHelper<EventRow>();

const EVENT_MOBILE: Record<string, MobileCell> = { name: "primary", lastRun: "summary" };

const eventColumnsFor = (tenantId: string): ColumnDef<EventRow, unknown>[] => [
  eventColumn.display({
    id: "name",
    header: "Name",
    enableHiding: false,
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/triggers/$triggerId"
        params={{ tenantId, triggerId: row.original.trigger.triggerId }}
        className="font-medium wrap-anywhere hover:underline"
      >
        {row.original.trigger.name}
      </Link>
    ),
  }),
  eventColumn.display({
    id: "source",
    header: "Source",
    cell: ({ row }) => (
      <span className="whitespace-normal break-words">
        {sourceLabel(row.original.trigger.source, row.original.context.connectors)}
      </span>
    ),
  }),
  eventColumn.display({
    id: "event",
    header: "Event",
    cell: ({ row }) => <span className="font-mono text-xs break-all">{eventLabel(row.original.trigger.source)}</span>,
  }),
  eventColumn.display({
    id: "filter",
    header: "Filter",
    cell: ({ row }) => (
      <span className="inline-block max-w-80 whitespace-normal break-words">
        {filterSummary(row.original.trigger.source)}
      </span>
    ),
  }),
  eventColumn.display({
    id: "persona",
    header: "Persona",
    cell: ({ row }) => (
      <span className="whitespace-normal break-words">
        {personaName(row.original.context.personas, row.original.trigger.personaId)}
      </span>
    ),
  }),
  eventColumn.display({
    id: "target",
    header: "Target",
    cell: ({ row }) => {
      const { trigger } = row.original;
      if (trigger.sessionId === undefined) {
        return (
          <span className="whitespace-normal break-words">
            {trigger.source.kind === "Connector" && trigger.source.repository !== undefined
              ? `New session on ${repositoryLabel(trigger.source.repository)}`
              : "New session"}
          </span>
        );
      }
      return (
        <Link
          to="/t/$tenantId/sessions/$sessionId"
          params={{ tenantId, sessionId: trigger.sessionId }}
          className="font-mono text-xs break-all hover:underline"
        >
          {trigger.sessionId}
        </Link>
      );
    },
  }),
  eventColumn.display({
    id: "lastRun",
    header: "Last run",
    cell: ({ row }) => (
      <LastRun
        triggerId={row.original.trigger.triggerId}
        sessions={row.original.context.sessions}
        hasMore={row.original.context.hasMore}
        refusals={row.original.refusals}
      />
    ),
  }),
];

const EventTable = ({ tenantId, events }: { tenantId: string; events: Trigger[] }) => {
  const personas = usePersonas(tenantId);
  const connectors = useConnectors(tenantId);
  const sessions = useSessions(tenantId);
  const refused = useRefusedStarts(tenantId, null);
  const refusalsOf = useMemo(() => Map.groupBy(refused.data ?? [], (event) => event.triggerId), [refused.data]);
  const columns = useMemo(() => eventColumnsFor(tenantId), [tenantId]);
  const context = useMemo<EventContext>(
    () => ({
      sessions: sessions.data ?? [],
      hasMore: sessions.hasNextPage,
      personas: personas.data ?? [],
      connectors: connectors.data ?? [],
    }),
    [sessions.data, sessions.hasNextPage, personas.data, connectors.data],
  );
  const rows = useMemo(
    () => events.map((trigger) => ({ trigger, refusals: refusalsOf.get(trigger.triggerId) ?? [], context })),
    [events, refusalsOf, context],
  );
  return (
    <>
      {personas.isError && <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />}
      {connectors.isError && <ProblemBlock error={connectors.error} onRetry={() => void connectors.refetch()} />}
      {sessions.isLoadingError && <ProblemBlock error={sessions.error} onRetry={() => void sessions.refetch()} />}
      {refused.isError && <ProblemBlock error={refused.error} onRetry={() => void refused.refetch()} />}
      <DataTable
        rows={rows}
        columns={columns}
        mobile={EVENT_MOBILE}
        count={`${events.length} ${events.length === 1 ? "event trigger" : "event triggers"}`}
        rowKey={(row) => row.trigger.triggerId}
        footer={<SessionListPagination sessions={sessions} />}
      />
    </>
  );
};

export const TriggersListScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/triggers" });
  const owner = useOwner(tenantId);
  const triggers = useTriggers(tenantId);
  const create = owner ? (
    <Button asChild>
      <Link to="/t/$tenantId/triggers/new" params={{ tenantId }}>
        New trigger
      </Link>
    </Button>
  ) : null;
  const body = () => {
    if (triggers.isPending) return <TableSkeleton rows={3} />;
    if (triggers.isError) return <ProblemBlock error={triggers.error} onRetry={() => void triggers.refetch()} />;
    if (triggers.data.length === 0) {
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
    const schedules = triggers.data.filter(isSchedule);
    const events = triggers.data.filter((trigger) => !isSchedule(trigger));
    return (
      <div className="grid gap-6">
        {schedules.length > 0 && <ScheduleTable tenantId={tenantId} schedules={schedules} />}
        {events.length > 0 && <EventTable tenantId={tenantId} events={events} />}
      </div>
    );
  };
  return (
    <>
      <PageHeader
        title="Triggers"
        actions={triggers.isSuccess && triggers.data.length === 0 ? undefined : (create ?? undefined)}
      />
      {body()}
    </>
  );
};
