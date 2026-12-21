import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { TagIcon, XIcon } from "lucide-react";
import { type RefObject, useCallback, useMemo, useRef, useState } from "react";
import type { Host, SessionSummary } from "../api/port";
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
  personaName,
  repositoryLabel,
  SESSION_STATES,
  sessionHostName,
  sessionLabel,
} from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { cn } from "../lib";
import { useHosts, useMembers, usePersonas, useSessions, useTriggers } from "../queries";
import { appliedTags, type SessionListState, tagFilterCorrection } from "../session-list";
import { nextOf, stepText } from "../step-notices";
import {
  ARCHIVABLE,
  ArchiveSessionsDialog,
  type SessionAction,
  SessionActionDialogs,
  STOPPABLE,
} from "./session-actions";

const ROUTE = "/t/$tenantId/sessions";

const column = createColumnHelper<SessionSummary>();

const NextStepLine = ({ session }: { session: SessionSummary }) => {
  const next = nextOf(session);
  if (next === undefined) return null;
  return <span className="text-xs text-muted-foreground wrap-anywhere">{stepText(next.step, next.dueAt)}</span>;
};

const TableSkeleton = () => (
  <div aria-busy className="grid gap-2 rounded-lg border bg-card p-3">
    {[0, 1, 2, 3, 4].map((row) => (
      <Skeleton key={row} className="h-7 w-full" />
    ))}
  </div>
);

const RowActions = ({ session, onPick }: { session: SessionSummary; onPick: (hash: string) => void }) => (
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
  rows: SessionSummary[];
  selectable: SessionSummary[];
  hosts: readonly Host[] | undefined;
  personas: ReturnType<typeof usePersonas>["data"];
  members: ReturnType<typeof useMembers>["data"];
  triggers: ReturnType<typeof useTriggers>["data"];
  selectedRef: RefObject<ReadonlySet<string>>;
  select: (sessionIds: string[], on: boolean) => void;
  selectAll: (checked: boolean) => void;
  onPick: (hash: string) => void;
}

const NO_ROWS: SessionSummary[] = [];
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
        cell: ({ row }) => (
          <span className="grid justify-items-start gap-1">
            <SessionStateBadge state={row.original.state} />
            <NextStepLine session={row.original} />
          </span>
        ),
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
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
  });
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
                    {flexRender(header.column.columnDef.header, header.getContext())}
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
  const search = useSearch({ from: ROUTE });
  const { state: chosen, hostId: hostIds, trigger: triggerIds, personaId: personaIds, tag: urlTags } = search;
  const tags = appliedTags(urlTags);
  const dialog = useHashDialog();
  const navigate = useNavigate({ from: ROUTE });
  const hosts = useHosts(tenantId);
  const personas = usePersonas(tenantId);
  const members = useMembers(tenantId);
  const triggers = useTriggers(tenantId);
  const hostId = hostIds[0] ?? "";
  const triggerId = triggerIds[0] ?? "";
  const personaId = personaIds[0] ?? "";
  const [tagDraft, setTagDraft] = useState("");
  const draft = tagDraft.trim();
  const tagCorrection = tagFilterCorrection(draft === "" || tags.includes(draft) ? tags : [...tags, draft]);
  const sessions = useSessions(tenantId, {
    state: chosen[0] ?? null,
    hostId: hostId === "" ? null : hostId,
    triggerId: triggerId === "" ? null : triggerId,
    personaId: personaId === "" ? null : personaId,
    tag: tags,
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
  const setSearch = (patch: Partial<typeof search>) =>
    void navigate({ search: (current) => ({ ...current, ...patch }) });
  const toggle = (state: SessionListState) => setSearch({ state: chosen[0] === state ? [] : [state] });
  const addTag = () => {
    const value = tagDraft.trim();
    if (value !== "" && !tags.includes(value) && tagFilterCorrection([...tags, value]) === null) {
      setSearch({ tag: [...tags, value] });
    }
    setTagDraft("");
  };
  const removeTag = (tag: string) => setSearch({ tag: tags.filter((item) => item !== tag) });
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
  const rows = sessions.data ?? NO_ROWS;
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
      triggerId === "" &&
      personaId === "" &&
      tags.length === 0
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
        chosen.length === 0 ? "No sessions" : `No ${chosen[0]} sessions`,
        hostId === "" ? "" : ` on ${hostName(hosts.data ?? [], hostId)}`,
        triggerId === "" ? "" : ` started by trigger ${triggerNameOf(triggerId)}`,
        personaId === "" ? "" : ` of persona ${personaNameOf(personaId)}`,
        tags.length === 0 ? "" : ` tagged ${tags.join(" and ")}`,
      ].join("");
      return (
        <div className="grid justify-items-start gap-2 rounded-lg border bg-card p-6">
          <p className="font-medium">{detail}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSearch({ state: [], hostId: [], trigger: [], personaId: [], tag: [] })}
          >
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
              const on = chosen[0] === state;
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
          <NativeSelect
            aria-label="Filter by host"
            className="w-full sm:w-44"
            value={hostId}
            onChange={(event) => setSearch({ hostId: event.target.value === "" ? [] : [event.target.value] })}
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
            onChange={(event) => setSearch({ trigger: event.target.value === "" ? [] : [event.target.value] })}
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
            onChange={(event) => setSearch({ personaId: event.target.value === "" ? [] : [event.target.value] })}
          >
            <option value="">Any persona</option>
            {(personas.data ?? []).map((persona) => (
              <option key={persona.personaId} value={persona.personaId}>
                {persona.name}
              </option>
            ))}
          </NativeSelect>
          {tags.map((tag) => (
            <button
              key={tag}
              type="button"
              aria-pressed="true"
              onClick={() => removeTag(tag)}
              className="tint inline-flex items-center gap-1 rounded-md border border-transparent px-3 py-1 text-sm [--c:var(--fabric-accent)]"
            >
              {tag}
              <XIcon className="size-3" aria-hidden />
            </button>
          ))}
          <div className="grid w-full max-w-xs gap-1 sm:w-44">
            <div className="relative">
              <TagIcon
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="text"
                aria-label="Add a tag filter"
                placeholder="Tag, Enter to add"
                className="pl-9"
                value={tagDraft}
                aria-invalid={tagCorrection !== null}
                onChange={(event) => setTagDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addTag();
                  }
                }}
              />
            </div>
            {tagCorrection !== null && (
              <p role="alert" className="text-xs font-semibold text-destructive">
                {tagCorrection}
              </p>
            )}
          </div>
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
