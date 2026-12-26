import { Link, useParams } from "@tanstack/react-router";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { Fragment, useMemo, useState } from "react";
import type { PersonaSummary, SecretSet } from "../api/port";
import { HARNESS_LABELS } from "../catalog";
import { ColumnsMenu } from "../components/columns-menu";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { formatKib, formatTime } from "../fleet";
import { usePersonas, useSecretSets } from "../queries";

export interface PersonaRow {
  persona: PersonaSummary;
  secretSets: Pick<SecretSet, "secretSetId" | "name">[];
}

const column = createColumnHelper<PersonaRow>();

export const MOBILE_CELL: Record<string, "primary" | "summary" | undefined> = {
  name: "primary",
  harness: "summary",
};

export const columnsFor = (tenantId: string) => [
  column.display({
    id: "name",
    header: "Persona",
    enableHiding: false,
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/personas/$personaId"
        params={{ tenantId, personaId: row.original.persona.personaId }}
        search={{ file: [] }}
        className="font-medium wrap-anywhere hover:underline"
      >
        {row.original.persona.name}
      </Link>
    ),
  }),
  column.display({
    id: "harness",
    header: "Harness",
    cell: ({ row }) => (
      <Badge className="max-w-full whitespace-normal break-all">{HARNESS_LABELS[row.original.persona.harness]}</Badge>
    ),
  }),
  column.display({
    id: "secretSets",
    header: "Secret sets",
    cell: ({ row }) => (
      <span className="whitespace-normal wrap-anywhere">
        {row.original.secretSets.map(({ secretSetId, name }, index) => (
          <Fragment key={secretSetId}>
            {index > 0 && ", "}
            <Link to="/t/$tenantId/secrets/$secretSetId" params={{ tenantId, secretSetId }} className="hover:underline">
              {name}
            </Link>
          </Fragment>
        ))}
      </span>
    ),
  }),
  column.display({
    id: "files",
    header: "Files",
    cell: ({ row }) => {
      const { files } = row.original.persona;
      const total = files.reduce((sum, file) => sum + (file.source === "Unrecognised" ? 0 : file.sizeBytes), 0);
      return (
        <span className="whitespace-nowrap">
          {files.length}, {formatKib(total)}
        </span>
      );
    },
  }),
  column.display({
    id: "updated",
    header: "Updated",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatTime(row.original.persona.updatedAt).slice(0, 16)}</span>
    ),
  }),
];

const PersonaTable = ({ tenantId, rows }: { tenantId: string; rows: PersonaRow[] }) => {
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
          {rows.length} {rows.length === 1 ? "persona" : "personas"}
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
              <TableRow key={row.original.persona.personaId}>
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

const TableSkeleton = () => (
  <div aria-busy className="grid gap-2 rounded-lg border bg-card p-3">
    {[0, 1, 2, 3, 4].map((row) => (
      <Skeleton key={row} className="h-7 w-full" />
    ))}
  </div>
);

export const PersonasListScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/personas" });
  const personas = usePersonas(tenantId);
  const secretSets = useSecretSets(tenantId);
  const create = (label: string) => (
    <Button render={<Link to="/t/$tenantId/personas/new" params={{ tenantId }} search={{ harness: [], file: [] }} />}>
      {label}
    </Button>
  );
  const secretSetName = (secretSetId: string): string =>
    secretSets.data?.find((set) => set.secretSetId === secretSetId)?.name ?? secretSetId;
  const rows = (personas.data ?? []).map((persona) => ({
    persona,
    secretSets: persona.secretSetIds.map((secretSetId) => ({ secretSetId, name: secretSetName(secretSetId) })),
  }));
  const body = () => {
    if (personas.isPending) return <TableSkeleton />;
    if (personas.isError) return <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />;
    if (personas.data.length === 0) {
      return (
        <EmptyState
          title="No personas yet"
          detail="A persona picks a harness, its config files and a secret set."
          action={create("Create a persona")}
        />
      );
    }
    return (
      <div className="grid gap-3">
        {secretSets.isError && <ProblemBlock error={secretSets.error} onRetry={() => void secretSets.refetch()} />}
        <PersonaTable tenantId={tenantId} rows={rows} />
      </div>
    );
  };
  return (
    <>
      <PageHeader
        title="Personas"
        actions={personas.isSuccess && personas.data.length === 0 ? undefined : create("Create persona")}
      />
      {body()}
    </>
  );
};
