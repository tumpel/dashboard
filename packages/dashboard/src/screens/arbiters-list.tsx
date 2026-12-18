import { Link, useParams } from "@tanstack/react-router";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { useMemo, useState } from "react";
import type { Arbiter } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { ColumnsMenu } from "../components/columns-menu";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { TableSkeleton } from "../components/table-skeleton";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { formatTime } from "../fleet";
import { useArbiters, useSecretSets } from "../queries";

const PROVIDER_LABELS: Record<Arbiter["provider"], string> = {
  OpenRouter: "OpenRouter",
  TypeSafe: "TypeSafe",
  Unrecognised: UNRECOGNISED_LABEL,
};

interface ArbiterRow {
  arbiter: Arbiter;
  secretSetName: string;
}

const column = createColumnHelper<ArbiterRow>();

const MOBILE_CELL: Record<string, "primary" | "summary" | undefined> = {
  name: "primary",
  provider: "summary",
};

const columnsFor = (tenantId: string) => [
  column.display({
    id: "name",
    header: "Arbiter",
    enableHiding: false,
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/harnesses/arbiters/$arbiterId"
        params={{ tenantId, arbiterId: row.original.arbiter.arbiterId }}
        className="font-medium wrap-anywhere hover:underline"
      >
        {row.original.arbiter.name}
      </Link>
    ),
  }),
  column.display({
    id: "provider",
    header: "Provider",
    cell: ({ row }) => (
      <Badge className="max-w-full whitespace-normal break-all">
        {PROVIDER_LABELS[row.original.arbiter.provider]}
      </Badge>
    ),
  }),
  column.display({
    id: "model",
    header: "Model",
    cell: ({ row }) => <span className="font-mono text-[13px] wrap-anywhere">{row.original.arbiter.model}</span>,
  }),
  column.display({
    id: "secretSet",
    header: "Secret set",
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/secrets/$secretSetId"
        params={{ tenantId, secretSetId: row.original.arbiter.secretSetId }}
        className="wrap-anywhere hover:underline"
      >
        {row.original.secretSetName}
      </Link>
    ),
  }),
  column.display({
    id: "updated",
    header: "Updated",
    cell: ({ row }) => <span className="whitespace-nowrap">{formatTime(row.original.arbiter.updatedAt)}</span>,
  }),
];

const ArbiterTable = ({ tenantId, rows }: { tenantId: string; rows: ArbiterRow[] }) => {
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const columns = useMemo(() => columnsFor(tenantId), [tenantId]);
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
          {rows.length} {rows.length === 1 ? "arbiter" : "arbiters"}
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
              <TableRow key={row.original.arbiter.arbiterId}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell
                    key={cell.id}
                    data-label={
                      typeof cell.column.columnDef.header === "string" ? cell.column.columnDef.header : undefined
                    }
                    data-mobile={MOBILE_CELL[cell.column.id]}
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

export const ArbitersListScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/harnesses/arbiters" });
  const arbiters = useArbiters(tenantId);
  const secretSets = useSecretSets(tenantId);
  const create = (label: string) => (
    <Button render={<Link to="/t/$tenantId/harnesses/arbiters/new" params={{ tenantId }} />}>{label}</Button>
  );
  const secretSetName = (secretSetId: string): string =>
    secretSets.data?.find((set) => set.secretSetId === secretSetId)?.name ?? secretSetId;
  const rows = (arbiters.data ?? []).map((arbiter) => ({
    arbiter,
    secretSetName: secretSetName(arbiter.secretSetId),
  }));
  const body = () => {
    if (arbiters.isPending) return <TableSkeleton rows={5} />;
    if (arbiters.isError) return <ProblemBlock error={arbiters.error} onRetry={() => void arbiters.refetch()} />;
    if (arbiters.data.length === 0) {
      return (
        <EmptyState
          title="No arbiters yet"
          detail="An arbiter answers a crew's question with one call to its provider, using a secret set for the key."
          action={create("Create an arbiter")}
        />
      );
    }
    return (
      <div className="grid gap-3">
        {secretSets.isError && <ProblemBlock error={secretSets.error} onRetry={() => void secretSets.refetch()} />}
        <ArbiterTable tenantId={tenantId} rows={rows} />
      </div>
    );
  };
  return (
    <>
      <PageHeader
        title="Arbiters"
        crumb={
          <Link to="/t/$tenantId/harnesses" params={{ tenantId }} className="hover:underline">
            Harnesses /
          </Link>
        }
        actions={arbiters.isSuccess && arbiters.data.length === 0 ? undefined : create("Create arbiter")}
      />
      {body()}
    </>
  );
};
