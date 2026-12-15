import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { ArrowDownIcon, ArrowUpIcon, SearchIcon, XIcon } from "lucide-react";
import { type RefObject, useCallback, useMemo, useRef, useState } from "react";
import type { Host, Session } from "../api/port";
import { ColumnsMenu } from "../components/columns-menu";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { SessionListPagination } from "../components/session-list-pagination";
import { SessionId } from "../components/session-name";
import { StartedBy } from "../components/started-by";
import { SessionStateBadge } from "../components/status-badge";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import {
  formatTime,
  hostName,
  matchesSessionSearch,
  personaName,
  repositoryLabel,
  SESSION_STATES,
  sessionHostName,
  sessionLabel,
} from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { cn } from "../lib";
import { useHosts, useMembers, usePersonas, useSessions, useTriggers } from "../queries";
import {
  ARCHIVABLE,
  ArchiveSessionsDialog,
  type SessionAction,
  SessionActionDialogs,
  STOPPABLE,
} from "./session-actions";

const ROUTE = "/t/$tenantId/sessions";

const column = createColumnHelper<Session>();

const TableSkeleton = () => (
  <div aria-busy className="grid gap-2 rounded-lg border bg-card p-3">
    {[0, 1, 2, 3, 4].map((row) => (
      <Skeleton key={row} className="h-7 w-full" />
    ))}
  </div>
);

const RowActions = ({ session, onPick }: { session: Session; onPick: (hash: string) => void }) => (
  <div className="flex justify-end gap-2">
    {STOPPABLE.has(session.state) && (
      <Button size="sm" variant="outline" onClick={() => onPick(`stop-${session.sessionId}`)}>
        Stop
      </Button>
    )}
    {ARCHIVABLE.has(session.state) && (
      <Button size="sm" variant="outline" onClick={() => onPick(`archive-${session.sessionId}`)}>
        Archive
      </Button>
    )}
  </div>
);

const pendingAction = (hash: string): { action: SessionAction; sessionId: string } | null => {
  for (const action of ["stop", "archive"] as const) {
    if (hash.startsWith(`${action}-`)) return { action, sessionId: hash.slice(action.length + 1) };
  }
  return null;
};

interface SessionTableProps {
  tenantId: string;
  rows: Session[];
  selectable: Session[];
  hosts: readonly Host[] | undefined;
  personas: ReturnType<typeof usePersonas>["data"];
  members: ReturnType<typeof useMembers>["data"];
  triggers: ReturnType<typeof useTriggers>["data"];
  selectedRef: RefObject<ReadonlySet<string>>;
  select: (sessionIds: string[], on: boolean) => void;
  selectAll: (checked: boolean) => void;
  onPick: (hash: string) => void;
}

const NO_HOSTS: readonly Host[] = [];
const NO_PERSONAS: NonNullable<SessionTableProps["personas"]> = [];
const NO_MEMBERS: NonNullable<SessionTableProps["members"]> = [];
const NO_TRIGGERS: NonNullable<SessionTableProps["triggers"]> = [];

const MOBILE_CELL: Record<string, "primary" | "summary" | "action" | undefined> = {
  session: "primary",
  state: "summary",
  actions: "action",
};

const SessionTable = ({
  tenantId,
  rows,
  selectable,
  hosts,
  personas,
  members,
  triggers,
  selectedRef,
  select,
  selectAll,
  onPick,
}: SessionTableProps) => {
  const [sorting, setSorting] = useState<SortingState>([{ id: "updated", desc: true }]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const isSelected = useCallback((sessionId: string): boolean => selectedRef.current.has(sessionId), [selectedRef]);
  const allPicked = selectable.length > 0 && selectable.every((session) => isSelected(session.sessionId));
  const hostRows = hosts ?? NO_HOSTS;
  const personaRows = personas ?? NO_PERSONAS;
  const memberRows = members ?? NO_MEMBERS;
  const triggerRows = triggers ?? NO_TRIGGERS;
  const columns = useMemo(
    () => [
      column.display({
        id: "select",
        header: () => <span className="sr-only">Select</span>,
        cell: ({ row }) =>
          ARCHIVABLE.has(row.original.state) ? (
            <span className="inline-flex size-11 items-center justify-center sm:size-auto">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                aria-label={`Select ${sessionLabel(row.original)}`}
                checked={isSelected(row.original.sessionId)}
                onChange={(event) => select([row.original.sessionId], event.target.checked)}
              />
            </span>
          ) : null,
      }),
      column.display({
        id: "session",
        header: "Session",
        cell: ({ row }) => (
          <span className="flex flex-wrap items-baseline gap-x-2">
            <Link
              to="/t/$tenantId/sessions/$sessionId"
              params={{ tenantId, sessionId: row.original.sessionId }}
              className="font-medium wrap-anywhere hover:underline"
            >
              {sessionLabel(row.original)}
            </Link>
            <SessionId session={row.original} />
          </span>
        ),
      }),
      column.accessor((session) => repositoryLabel(session.repository), {
        id: "repository",
        header: "Repository",
        enableSorting: false,
      }),
      column.display({
        id: "persona",
        header: "Persona",
        cell: ({ row }) => personaName(personaRows, row.original.personaId),
      }),
      column.display({
        id: "startedBy",
        header: "Started by",
        cell: ({ row }) => (
          <StartedBy
            tenantId={tenantId}
            startedBy={row.original.startedBy}
            members={memberRows}
            triggers={triggerRows}
          />
        ),
      }),
      column.display({
        id: "state",
        header: "State",
        cell: ({ row }) => <SessionStateBadge state={row.original.state} />,
      }),
      column.display({
        id: "host",
        header: "Host",
        cell: ({ row }) => sessionHostName(hostRows, row.original),
      }),
      column.accessor((session) => session.updatedAt, {
        id: "updated",
        header: "Updated",
        cell: ({ row }) => formatTime(row.original.updatedAt),
        sortingFn: "basic",
      }),
      column.display({
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => <RowActions session={row.original} onPick={onPick} />,
      }),
    ],
    [tenantId, personaRows, memberRows, triggerRows, select, onPick, hostRows, isSelected],
  );
  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting, columnVisibility },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });
  const sortLabel = sorting[0]?.id === "updated" && !sorting[0].desc ? "Oldest first" : "Newest first";
  const toggleUpdated = (): void =>
    setSorting([{ id: "updated", desc: !(sorting[0]?.id === "updated" && sorting[0].desc) }]);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          aria-label="Select every session shown that can be archived"
          checked={allPicked}
          ref={(element) => {
            if (element !== null)
              element.indeterminate = !allPicked && selectable.some((session) => isSelected(session.sessionId));
          }}
          disabled={selectable.length === 0}
          onChange={(event) => selectAll(event.target.checked)}
        />
        <span className="text-sm text-muted-foreground">
          {rows.length} {rows.length === 1 ? "session" : "sessions"}
        </span>
        <Button
          variant="outline"
          size="sm"
          className="sm:hidden"
          aria-label={`Sort sessions, currently ${sortLabel.toLowerCase()}`}
          onClick={toggleUpdated}
        >
          {sortLabel}
        </Button>
        <ColumnsMenu table={table} />
      </div>
      <div
        data-mobile-table="true"
        className="w-full overflow-x-auto rounded-lg border bg-card sm:max-h-[70dvh] sm:overflow-y-auto"
      >
        <Table>
          <TableHeader className="sticky top-0 z-10">
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                {group.headers.map((header) => (
                  <TableHead key={header.id}>
                    {header.id === "updated" ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 max-sm:hidden"
                        onClick={toggleUpdated}
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {header.column.getIsSorted() === "asc" && <ArrowUpIcon className="size-3.5" aria-hidden />}
                        {header.column.getIsSorted() === "desc" && <ArrowDownIcon className="size-3.5" aria-hidden />}
                      </button>
                    ) : (
                      flexRender(header.column.columnDef.header, header.getContext())
                    )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.original.sessionId}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell
                    key={cell.id}
                    data-label={
                      typeof cell.column.columnDef.header === "string" ? cell.column.columnDef.header : "Select"
                    }
                    data-mobile={MOBILE_CELL[cell.column.id]}
                    className={cell.column.id === "actions" ? "text-right" : undefined}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};

export const SessionsListScreen = () => {
  const { tenantId } = useParams({ from: ROUTE });
  const {
    state: chosen,
    hostId: hostIds,
    tag: tags,
    trigger: triggerIds,
    personaId: personaIds,
    q,
  } = useSearch({
    from: ROUTE,
  });
  const dialog = useHashDialog();
  const navigate = useNavigate({ from: ROUTE });
  const hosts = useHosts(tenantId);
  const personas = usePersonas(tenantId);
  const members = useMembers(tenantId);
  const triggers = useTriggers(tenantId);
  const hostId = hostIds[0] ?? "";
  const triggerId = triggerIds[0] ?? "";
  const personaId = personaIds[0] ?? "";
  const query = q[0] ?? "";
  const sessions = useSessions(tenantId, {
    states: chosen,
    hostId: hostId === "" ? null : hostId,
    tag: tags,
    triggerId: triggerId === "" ? null : triggerId,
    personaId: personaId === "" ? null : personaId,
  });
  const pending = pendingAction(dialog.hash);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const [archiving, setArchiving] = useState(false);
  const select = useCallback((sessionIds: string[], on: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      for (const sessionId of sessionIds) {
        if (on) next.add(sessionId);
        else next.delete(sessionId);
      }
      return next;
    });
  }, []);
  const setSearch = (state: typeof chosen, host: string, trigger: string, persona: string, text: string) =>
    void navigate({
      search: {
        state,
        hostId: host === "" ? [] : [host],
        tag: tags,
        trigger: trigger === "" ? [] : [trigger],
        personaId: persona === "" ? [] : [persona],
        q: text === "" ? [] : [text],
      },
      replace: text !== query,
    });
  const toggle = (state: (typeof chosen)[number]) =>
    setSearch(
      chosen.includes(state) ? chosen.filter((item) => item !== state) : [...chosen, state],
      hostId,
      triggerId,
      personaId,
      query,
    );
  const triggerNameOf = (id: string): string => triggers.data?.find((trigger) => trigger.triggerId === id)?.name ?? id;
  const personaNameOf = (id: string): string => personaName(personas.data ?? [], id);
  const pick = useCallback((next: string) => void navigate({ search: (search) => search, hash: next }), [navigate]);
  const start = (
    <Button
      render={
        <Link
          to="/t/$tenantId/sessions/new"
          params={{ tenantId }}
          search={{ source: [], persona: [], repo: [], issue: [], model: [], prompt: [] }}
        />
      }
    >
      Start session
    </Button>
  );
  const rows = useMemo(() => {
    if (sessions.data === undefined) return [];
    return sessions.data.filter((session) => matchesSessionSearch(session, query));
  }, [sessions.data, query]);
  const selectable = useMemo(() => rows.filter((session) => ARCHIVABLE.has(session.state)), [rows]);
  const picked = useMemo(() => selectable.filter((session) => selected.has(session.sessionId)), [selectable, selected]);
  const selectAll = useCallback(
    (checked: boolean) =>
      select(
        selectable.map((session) => session.sessionId),
        checked,
      ),
    [select, selectable],
  );
  const body = () => {
    if (sessions.isPending) return <TableSkeleton />;
    if (sessions.data === undefined)
      return <ProblemBlock error={sessions.error} onRetry={() => void sessions.refetch()} />;
    if (
      sessions.data.length === 0 &&
      chosen.length === 0 &&
      hostId === "" &&
      tags.length === 0 &&
      triggerId === "" &&
      personaId === ""
    ) {
      return (
        <EmptyState
          title="No sessions yet"
          detail="Pick a persona, a repository and a prompt, and a box starts work on it."
          action={start}
        />
      );
    }
    if (rows.length === 0) {
      const detail = [
        chosen.length === 0 ? "No sessions" : `No ${chosen.join(" or ")} sessions`,
        hostId === "" ? "" : ` on ${hostName(hosts.data ?? [], hostId)}`,
        tags.length === 0 ? "" : ` tagged ${tags.join(" and ")}`,
        triggerId === "" ? "" : ` started by trigger ${triggerNameOf(triggerId)}`,
        personaId === "" ? "" : ` of persona ${personaNameOf(personaId)}`,
      ].join("");
      return (
        <div className="grid justify-items-start gap-2 rounded-lg border bg-card p-6">
          {query === "" ? (
            <p className="font-medium">{detail}</p>
          ) : (
            <p className="font-medium">No matching sessions.</p>
          )}
          <Button variant="outline" size="sm" onClick={() => setSearch([], "", "", "", "")}>
            Clear filter
          </Button>
        </div>
      );
    }
    return (
      <>
        <SessionTable
          tenantId={tenantId}
          rows={rows}
          selectable={selectable}
          hosts={hosts.data}
          personas={personas.data}
          members={members.data}
          triggers={triggers.data}
          selectedRef={selectedRef}
          select={select}
          selectAll={selectAll}
          onPick={pick}
        />
        {archiving && (
          <ArchiveSessionsDialog
            tenantId={tenantId}
            sessions={picked}
            onClose={() => setArchiving(false)}
            onArchived={() =>
              select(
                picked.map((session) => session.sessionId),
                false,
              )
            }
          />
        )}
        {pending !== null && (
          <SessionActionDialogs
            tenantId={tenantId}
            sessionId={pending.sessionId}
            action={pending.action}
            running={false}
            queued={sessions.data.some(
              (session) => session.sessionId === pending.sessionId && session.state === "Queued",
            )}
            onClose={dialog.close}
            onDeleted={dialog.close}
          />
        )}
      </>
    );
  };
  return (
    <>
      <PageHeader title="Sessions" actions={start} />
      {picked.length > 0 ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2 shadow-soft">
          <span className="px-2 text-sm font-medium">{picked.length} selected</span>
          <Button variant="ghost" size="sm" onClick={() => selectAll(true)}>
            Select all
          </Button>
          <Button variant="ghost" size="sm" onClick={() => select([...selected], false)}>
            <XIcon aria-hidden /> Select none
          </Button>
          <Button variant="destructive" size="sm" className="ml-auto" onClick={() => setArchiving(true)}>
            Archive selected
          </Button>
        </div>
      ) : (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <fieldset className="flex flex-wrap items-center gap-2">
            <legend className="sr-only">Filter by state</legend>
            {SESSION_STATES.map((state) => {
              const on = chosen.includes(state);
              return (
                <button
                  key={state}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(state)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm",
                    on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent",
                  )}
                >
                  {state}
                  {on && <XIcon className="size-3" aria-hidden />}
                </button>
              );
            })}
          </fieldset>
          <div className="relative w-full max-w-xs sm:w-44">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              aria-label="Find a session by name or ID"
              placeholder="Name or ID"
              className="pl-9"
              value={query}
              onChange={(event) => setSearch(chosen, hostId, triggerId, personaId, event.target.value)}
            />
          </div>
          <NativeSelect
            aria-label="Filter by host"
            className="w-full sm:w-44"
            value={hostId}
            onChange={(event) => setSearch(chosen, event.target.value, triggerId, personaId, query)}
          >
            <option value="">Any host</option>
            {(hosts.data ?? []).map((host) => (
              <option key={host.hostId} value={host.hostId}>
                {host.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Filter by trigger"
            className="w-full sm:w-44"
            value={triggerId}
            onChange={(event) => setSearch(chosen, hostId, event.target.value, personaId, query)}
          >
            <option value="">Any trigger or none</option>
            {(triggers.data ?? []).map((trigger) => (
              <option key={trigger.triggerId} value={trigger.triggerId}>
                {trigger.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Filter by persona"
            className="w-full sm:w-44"
            value={personaId}
            onChange={(event) => setSearch(chosen, hostId, triggerId, event.target.value, query)}
          >
            <option value="">Any persona</option>
            {(personas.data ?? []).map((persona) => (
              <option key={persona.personaId} value={persona.personaId}>
                {persona.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      <div className="grid gap-3">
        {hosts.isError && <ProblemBlock error={hosts.error} onRetry={() => void hosts.refetch()} />}
        {personas.isError && <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />}
        {members.isError && <ProblemBlock error={members.error} onRetry={() => void members.refetch()} />}
        {triggers.isError && <ProblemBlock error={triggers.error} onRetry={() => void triggers.refetch()} />}
        {body()}
        <SessionListPagination sessions={sessions} />
      </div>
    </>
  );
};
