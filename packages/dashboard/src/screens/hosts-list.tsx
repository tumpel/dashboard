import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { Columns3Icon, XIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { Host, ReportedHostUsage } from "../api/port";
import { ConfirmDialog } from "../components/confirm-dialog";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { HostStateBadge } from "../components/status-badge";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { useTenantApi } from "../context";
import { formatTime, freeSlots, HOST_STATES, usageByHost } from "../fleet";
import { cn } from "../lib";
import { keys, useHosts, useHostUsage } from "../queries";
import { EnrolHostDialog } from "./enrol-host";

interface HostRow {
  host: Host;
  usage: ReportedHostUsage | undefined;
}

const column = createColumnHelper<HostRow>();

const MOBILE_CELL: Record<string, "primary" | "summary" | "action" | undefined> = {
  name: "primary",
  state: "summary",
  actions: "action",
};

const RemoveHostDialog = ({ tenantId, host, onClose }: { tenantId: string; host: Host; onClose: () => void }) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api.removeHost(host.hostId),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: keys.host(tenantId, host.hostId) });
      void queryClient.invalidateQueries({ queryKey: keys.hosts(tenantId) });
      void queryClient.invalidateQueries({ queryKey: keys.hostUsage(tenantId) });
      toast("Host removed.");
    },
  });
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title="Remove host?"
      description={
        <>
          <p className="font-medium text-foreground wrap-anywhere">{host.name}</p>
          {host.state !== "Revoked" && <p>It is revoked first: its connection closes and its running turns fail.</p>}
          <p>Its record, labels and usage are deleted, and it leaves this list.</p>
          <p>The machine must enrol again with a new token to come back.</p>
        </>
      }
      cancelLabel="Cancel"
      confirmLabel="Remove host"
      pendingLabel="Removing..."
      destructive
      confirmDisabled={false}
      mutation={remove}
      refusalActions={null}
      onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
    />
  );
};

const columnsFor = (tenantId: string, usageFailed: boolean, onRemove: (host: Host) => void) => [
  column.display({
    id: "name",
    header: "Host",
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/hosts/$hostId"
        params={{ tenantId, hostId: row.original.host.hostId }}
        className="font-medium wrap-anywhere hover:underline"
      >
        {row.original.host.name}
      </Link>
    ),
  }),
  column.display({
    id: "state",
    header: "State",
    cell: ({ row }) => <HostStateBadge state={row.original.host.state} />,
  }),
  column.display({
    id: "version",
    header: "Version",
    cell: ({ row }) => <span className="font-mono text-dense">{row.original.host.supervisorVersion}</span>,
  }),
  column.display({
    id: "labels",
    header: "Labels",
    cell: ({ row }) => (
      <span className="flex flex-wrap gap-1">
        {row.original.host.labels.map((label) => (
          <Badge key={label} className="max-w-full whitespace-normal break-all">
            {label}
          </Badge>
        ))}
      </span>
    ),
  }),
  column.display({
    id: "free",
    header: "Free slots",
    cell: ({ row }) => {
      if (row.original.host.state === "Revoked") return null;
      if (usageFailed) return <span className="text-muted-foreground">usage unavailable</span>;
      const usage = row.original.usage;
      if (usage === undefined) return <span className="text-muted-foreground">no report yet</span>;
      return `${freeSlots(usage)} of ${usage.boxCapacity}`;
    },
  }),
  column.display({
    id: "report",
    header: "Last report",
    cell: ({ row }) => (row.original.usage === undefined ? "" : formatTime(row.original.usage.updatedAt)),
  }),
  column.display({
    id: "actions",
    header: () => <span className="sr-only">Actions</span>,
    cell: ({ row }) => (
      <Button
        size="sm"
        variant="outline"
        aria-label={`Remove ${row.original.host.name}`}
        onClick={() => onRemove(row.original.host)}
      >
        Remove
      </Button>
    ),
  }),
];

const HostTable = ({
  tenantId,
  rows,
  usageFailed,
  onRemove,
}: {
  tenantId: string;
  rows: HostRow[];
  usageFailed: boolean;
  onRemove: (host: Host) => void;
}) => {
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const columns = useMemo(() => columnsFor(tenantId, usageFailed, onRemove), [tenantId, usageFailed, onRemove]);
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
        <span className="text-sm text-muted-foreground">
          {rows.length} {rows.length === 1 ? "host" : "hosts"}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="ml-auto">
              <Columns3Icon aria-hidden /> Columns
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {table
              .getAllLeafColumns()
              .filter((leaf) => typeof leaf.columnDef.header === "string")
              .map((leaf) => (
                <DropdownMenuCheckboxItem
                  key={leaf.id}
                  checked={leaf.getIsVisible()}
                  onCheckedChange={(checked) => leaf.toggleVisibility(checked === true)}
                >
                  {String(leaf.columnDef.header)}
                </DropdownMenuCheckboxItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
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
            <TableRow key={row.original.host.hostId}>
              {row.getVisibleCells().map((cell) => (
                <TableCell
                  key={cell.id}
                  label={typeof cell.column.columnDef.header === "string" ? cell.column.columnDef.header : undefined}
                  mobile={MOBILE_CELL[cell.column.id]}
                >
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};

const TableSkeleton = () => (
  <div aria-busy className="grid gap-2 rounded-lg border bg-card p-3">
    {[0, 1, 2, 3, 4].map((row) => (
      <Skeleton key={row} className="h-7 w-full" />
    ))}
  </div>
);

export const HostsListScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/hosts" });
  const { state: chosen } = useSearch({ from: "/t/$tenantId/hosts" });
  const navigate = useNavigate({ from: "/t/$tenantId/hosts" });
  const hosts = useHosts(tenantId);
  const usage = useHostUsage(tenantId);
  const [removing, setRemoving] = useState<Host | null>(null);
  const toggle = (state: (typeof chosen)[number]) =>
    void navigate({
      search: { state: chosen.includes(state) ? chosen.filter((item) => item !== state) : [...chosen, state] },
    });
  const enrol = (
    <Button asChild>
      <Link to="." hash="enrol">
        Enrol a host
      </Link>
    </Button>
  );
  const byHost = usageByHost(usage.data ?? []);
  const rows = (hosts.data ?? [])
    .filter((host) => chosen.length === 0 || chosen.some((state) => state === host.state))
    .map((host) => ({ host, usage: byHost.get(host.hostId) }));
  const body = () => {
    if (hosts.isPending) return <TableSkeleton />;
    if (hosts.isError) return <ProblemBlock error={hosts.error} onRetry={() => void hosts.refetch()} />;
    if (hosts.data.length === 0) {
      return (
        <EmptyState
          title="No hosts yet"
          detail="A host is a Linux machine with KVM. Enrol one with a single command."
          action={enrol}
        />
      );
    }
    if (rows.length === 0) {
      return (
        <div className="grid justify-items-start gap-2 rounded-lg border bg-card p-6">
          <p className="font-medium">No {chosen.join(" or ")} hosts</p>
          <Button variant="outline" size="sm" onClick={() => void navigate({ search: { state: [] } })}>
            Clear filter
          </Button>
        </div>
      );
    }
    return (
      <div className="grid gap-3">
        {usage.isError && <ProblemBlock error={usage.error} onRetry={() => void usage.refetch()} />}
        <HostTable tenantId={tenantId} rows={rows} usageFailed={usage.isError} onRemove={setRemoving} />
      </div>
    );
  };
  return (
    <>
      <PageHeader title="Hosts" actions={enrol} />
      <fieldset className="mb-3 flex flex-wrap items-center gap-2">
        <legend className="sr-only">Filter by state</legend>
        {HOST_STATES.map((state) => {
          const on = chosen.includes(state);
          return (
            <button
              key={state}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(state)}
              className={cn(
                "inline-flex items-center gap-1 rounded-md border px-3 py-1 text-sm",
                on ? "tint border-transparent [--c:var(--fabric-accent)]" : "border-border bg-card hover:bg-muted",
              )}
            >
              {state}
              {on && <XIcon className="size-3" aria-hidden />}
            </button>
          );
        })}
        {chosen.length > 0 && (
          <Button
            variant="link"
            size="sm"
            className="h-auto px-1"
            onClick={() => void navigate({ search: { state: [] } })}
          >
            Clear filters
          </Button>
        )}
      </fieldset>
      {body()}
      <EnrolHostDialog tenantId={tenantId} />
      {removing !== null && <RemoveHostDialog tenantId={tenantId} host={removing} onClose={() => setRemoving(null)} />}
    </>
  );
};
