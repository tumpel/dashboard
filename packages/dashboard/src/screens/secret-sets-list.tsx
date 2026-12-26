import { Link, useParams } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";
import type { SecretKey, SecretSet } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { EmptyState } from "../components/empty-state";
import { ListTable, type MobileCell } from "../components/list-table";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { useTenantApi } from "../context";
import { expiryDate, formatMinute, soonestExpiry } from "../fleet";
import { bySoonest, byText, byTime, useListPage, useListSearch } from "../list-search";
import { usePersonas } from "../queries";
import { secretSetKeys } from "../secret-set-queries";
import { ConfigImport } from "./config-import";

const credentialLabel = (key: SecretKey): string => {
  if (key.kind === "ApiKey") return `${key.provider} key`;
  if (key.kind === "SubscriptionToken") return `${key.provider} token`;
  if (key.kind === "Unrecognised") return UNRECOGNISED_LABEL;
  return key.name;
};

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

interface SecretSetRow {
  secretSet: SecretSet;
  usedBy: number | undefined;
}

const column = createColumnHelper<SecretSetRow>();

const MOBILE_CELL: MobileCell = {
  name: "primary",
  expiry: "summary",
};

const SORTS = {
  name: byText("Name", "Secret set"),
  expiry: bySoonest("Expires", "Soonest expiry"),
  updated: byTime("Updated", "Updated"),
};

const columnsFor = (tenantId: string, now: number) => [
  column.display({
    id: "name",
    header: "Secret set",
    enableHiding: false,
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/secrets/$secretSetId"
        params={{ tenantId, secretSetId: row.original.secretSet.secretSetId }}
        className="font-medium wrap-anywhere hover:underline"
      >
        {row.original.secretSet.name}
      </Link>
    ),
  }),
  column.display({
    id: "members",
    header: "Members",
    cell: ({ row }) => <span className="whitespace-nowrap">{row.original.secretSet.keys.length}</span>,
  }),
  column.display({
    id: "credentials",
    header: "Credentials",
    cell: ({ row }) => {
      const credentials = row.original.secretSet.keys.filter((key) => key.kind !== "Variable");
      if (credentials.length === 0) return <span className="text-muted-foreground">none</span>;
      return <span className="text-xs wrap-anywhere">{credentials.map(credentialLabel).join(", ")}</span>;
    },
  }),
  column.display({
    id: "expiry",
    header: "Soonest expiry",
    cell: ({ row }) => {
      const soonest = soonestExpiry(row.original.secretSet.keys);
      if (soonest === undefined) return null;
      return Date.parse(soonest) <= now ? (
        <Badge variant="destructive">Expired {expiryDate(soonest)}</Badge>
      ) : (
        <span className="whitespace-nowrap">{expiryDate(soonest)}</span>
      );
    },
  }),
  column.display({
    id: "usedBy",
    header: "Used by",
    cell: ({ row }) => {
      if (row.original.usedBy === undefined) return <span className="text-muted-foreground">unavailable</span>;
      if (row.original.usedBy === 0) return <span className="text-muted-foreground">none</span>;
      return <span className="whitespace-nowrap">{plural(row.original.usedBy, "persona", "personas")}</span>;
    },
  }),
  column.display({
    id: "updated",
    header: "Updated",
    cell: ({ row }) => <span className="whitespace-nowrap">{formatMinute(row.original.secretSet.updatedAt)}</span>,
  }),
];

export const SecretSetsListScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/secrets" });
  const list = useListSearch(SORTS, "UpdatedDescending");
  const secretSets = useListPage(
    secretSetKeys.all(tenantId),
    list.query,
    useTenantApi(tenantId).listSecretSetPage,
    list,
  );
  const personas = usePersonas(tenantId);
  const columns = useMemo(() => columnsFor(tenantId, Date.now()), [tenantId]);
  const create = (label: string) => (
    <Button render={<Link to="/t/$tenantId/secrets/new" params={{ tenantId }} />}>{label}</Button>
  );
  const rowsOf = (items: SecretSet[]): SecretSetRow[] =>
    items.map((secretSet) => ({
      secretSet,
      usedBy: personas.data?.filter((persona) => persona.secretSetIds.includes(secretSet.secretSetId)).length,
    }));
  const body = () => {
    if (secretSets.isError) {
      return <ProblemBlock error={secretSets.error} onRetry={() => void secretSets.refetch()} />;
    }
    if (secretSets.isEmpty) {
      return (
        <EmptyState
          title="No secret sets yet"
          detail="A secret set holds the provider credentials and variables a persona's sessions get."
          action={create("Create a secret set")}
        />
      );
    }
    return (
      <div className="grid gap-3">
        {personas.isError && <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />}
        <ListTable
          list={list}
          page={secretSets.data && { ...secretSets.data, items: rowsOf(secretSets.data.items) }}
          refreshing={secretSets.isPlaceholderData}
          columns={columns}
          keyOf={({ secretSet }) => secretSet.secretSetId}
          mobileCell={MOBILE_CELL}
          noun="secret set"
          hint="Search set or secret"
        />
        <p className="text-sm text-muted-foreground">
          Values are never shown. The API returns names, kinds, providers and expiries only.
        </p>
      </div>
    );
  };
  return (
    <>
      <PageHeader title="Secret sets" actions={secretSets.isEmpty ? undefined : create("Create secret set")} />
      {body()}
      <ConfigImport tenantId={tenantId} />
    </>
  );
};
