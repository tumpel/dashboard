import { Link, useParams } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";
import type { PersonaSummary, SecretSet } from "../api/port";
import { HARNESS_LABELS } from "../catalog";
import { EmptyState } from "../components/empty-state";
import { ListTable, type MobileCell } from "../components/list-table";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { SecretSetLinks } from "../components/references";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { useTenantApi } from "../context";
import { formatKib, formatMinute } from "../fleet";
import { byText, byTime, useListPage, useListSearch } from "../list-search";
import { keys, useSecretSets } from "../queries";

interface PersonaRow {
  persona: PersonaSummary;
  secretSets: Pick<SecretSet, "secretSetId" | "name">[];
}

const column = createColumnHelper<PersonaRow>();

const MOBILE_CELL: MobileCell = {
  name: "primary",
  harness: "summary",
};

const SORTS = {
  name: byText("Name", "Persona"),
  harness: byText("Harness", "Harness"),
  used: byTime("LastUsed", "Last used"),
  updated: byTime("Updated", "Updated"),
};

const columnsFor = (tenantId: string) => [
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
      <Badge
        className="max-w-full whitespace-normal break-all"
        render={<Link to="/t/$tenantId/harnesses" params={{ tenantId }} />}
      >
        {HARNESS_LABELS[row.original.persona.harness]}
      </Badge>
    ),
  }),
  column.display({
    id: "secretSets",
    header: "Secret sets",
    cell: ({ row }) => (
      <span className="whitespace-normal">
        <SecretSetLinks tenantId={tenantId} secretSets={row.original.secretSets} />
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
    id: "used",
    header: "Last used",
    cell: ({ row }) => {
      const { lastUsedAt } = row.original.persona;
      return lastUsedAt === undefined ? (
        <span className="text-muted-foreground">never</span>
      ) : (
        <span className="whitespace-nowrap">{formatMinute(lastUsedAt)}</span>
      );
    },
  }),
  column.display({
    id: "updated",
    header: "Updated",
    cell: ({ row }) => <span className="whitespace-nowrap">{formatMinute(row.original.persona.updatedAt)}</span>,
  }),
];

export const PersonasListScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/personas" });
  const list = useListSearch(SORTS, "UpdatedDescending");
  const personas = useListPage(keys.personas(tenantId), list.query, useTenantApi(tenantId).listPersonaPage, list);
  const secretSets = useSecretSets(tenantId);
  const create = (label: string) => (
    <Button render={<Link to="/t/$tenantId/personas/new" params={{ tenantId }} search={{ harness: [], file: [] }} />}>
      {label}
    </Button>
  );
  const secretSetName = (secretSetId: string): string =>
    secretSets.data?.find((set) => set.secretSetId === secretSetId)?.name ?? secretSetId;
  const columns = useMemo(() => columnsFor(tenantId), [tenantId]);
  const rowsOf = (items: PersonaSummary[]): PersonaRow[] =>
    items.map((persona) => ({
      persona,
      secretSets: persona.secretSetIds.map((secretSetId) => ({ secretSetId, name: secretSetName(secretSetId) })),
    }));
  const body = () => {
    if (personas.isError) return <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />;
    if (personas.isEmpty) {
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
        <ListTable
          list={list}
          page={personas.data && { ...personas.data, items: rowsOf(personas.data.items) }}
          refreshing={personas.isPlaceholderData}
          columns={columns}
          keyOf={({ persona }) => persona.personaId}
          mobileCell={MOBILE_CELL}
          noun="persona"
          hint="Search name or harness"
        />
      </div>
    );
  };
  return (
    <>
      <PageHeader title="Personas" actions={personas.isEmpty ? undefined : create("Create persona")} />
      {body()}
    </>
  );
};
