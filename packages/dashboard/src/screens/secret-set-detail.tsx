import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { toast } from "sonner";
import type { SecretKey, SecretSet } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { ConfirmDialog } from "../components/confirm-dialog";
import { ListTable, type MobileCell } from "../components/list-table";
import { PageHeader } from "../components/page-header";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { PersonaLinks } from "../components/references";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { useTenantApi } from "../context";
import { credentialExpiry, expiryDate, formatTime, SECRET_KIND_NAMES } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { arrange, type BrowserSort, bySoonest, byText, byTime, useListSearch } from "../list-search";
import { usePersonas, useSecretSet } from "../queries";
import { secretSetKeys } from "../secret-set-queries";
import { OpenRouterSection } from "./openrouter-connect";

const isExpired = (key: SecretKey, now: number): boolean =>
  key.kind === "SubscriptionToken" && Date.parse(key.expiresAt) <= now;

const expiryCell = (key: SecretKey, now: number) => {
  const expiry = credentialExpiry(key);
  if (expiry === undefined) return null;
  return Date.parse(expiry) <= now ? (
    <Badge variant="destructive">Expired {expiryDate(expiry)}</Badge>
  ) : (
    expiryDate(expiry)
  );
};

type ShownSecret = Exclude<SecretKey, { kind: "Unrecognised" }>;

const secretColumn = createColumnHelper<ShownSecret>();

const SECRET_MOBILE: MobileCell = { name: "primary", expires: "summary" };

const SECRET_COLUMNS = [
  secretColumn.display({
    id: "name",
    header: "Name",
    enableHiding: false,
    cell: ({ row }) => <span className="font-mono text-[13px]">{row.original.name}</span>,
  }),
  secretColumn.display({ id: "kind", header: "Kind", cell: ({ row }) => SECRET_KIND_NAMES[row.original.kind] }),
  secretColumn.display({
    id: "provider",
    header: "Provider",
    cell: ({ row }) => (row.original.kind === "Variable" ? "" : row.original.provider),
  }),
  secretColumn.display({ id: "expires", header: "Expires", cell: ({ row }) => expiryCell(row.original, Date.now()) }),
  secretColumn.display({ id: "updated", header: "Updated", cell: ({ row }) => formatTime(row.original.updatedAt) }),
];

const SECRET_SORTS: Record<string, BrowserSort<ShownSecret>> = {
  name: { ...byText("Name", "Name"), value: (key) => key.name },
  kind: { ...byText("Kind", "Kind"), value: (key) => SECRET_KIND_NAMES[key.kind] },
  provider: { ...byText("Provider", "Provider"), value: (key) => (key.kind === "Variable" ? undefined : key.provider) },
  expires: {
    ...bySoonest("Expires", "Expires"),
    value: (key) => {
      const expiry = credentialExpiry(key);
      return expiry === undefined ? undefined : Date.parse(expiry);
    },
  },
  updated: { ...byTime("Updated", "Updated"), value: (key) => key.updatedAt },
};

const DeleteSecretSetDialog = ({ tenantId, secretSet }: { tenantId: string; secretSet: SecretSet }) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const dialog = useHashDialog();
  const remove = useMutation({
    mutationFn: () => api.deleteSecretSet(secretSet.secretSetId),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: secretSetKeys.detail(tenantId, secretSet.secretSetId) });
      void queryClient.invalidateQueries({ queryKey: secretSetKeys.all(tenantId) });
      toast(`${secretSet.name} deleted with its stored values.`);
      void navigate({ to: "/t/$tenantId/secrets", params: { tenantId } });
    },
  });
  return (
    <ConfirmDialog
      open={dialog.isOpen("delete")}
      onClose={dialog.close}
      title={`Delete ${secretSet.name}?`}
      description="The set and every stored value go. A set that a persona names cannot be deleted."
      cancelLabel="Cancel"
      confirmLabel="Delete secret set"
      pendingLabel="Deleting..."
      destructive
      confirmDisabled={false}
      mutation={remove}
      refusalActions={
        <Button size="sm" variant="outline" render={<Link to="/t/$tenantId/personas" params={{ tenantId }} />}>
          Open Personas
        </Button>
      }
      onConfirm={() => remove.mutate()}
    />
  );
};

export const SecretSetDetailScreen = () => {
  const { tenantId, secretSetId } = useParams({ from: "/t/$tenantId/secrets/$secretSetId" });
  const secretSet = useSecretSet(tenantId, secretSetId);
  const { openRouterAuthorizationId } = useSearch({ from: "/t/$tenantId/secrets/$secretSetId" });
  const list = useListSearch(SECRET_SORTS, "UpdatedDescending");
  const personas = usePersonas(tenantId);
  const crumb = (
    <Link to="/t/$tenantId/secrets" params={{ tenantId }} className="hover:underline">
      Secret sets /
    </Link>
  );
  if (secretSet.isPending) {
    return (
      <>
        <PageHeader title="Secret set" crumb={crumb} />
        <Skeleton className="h-64 w-full" />
      </>
    );
  }
  if (secretSet.isError) {
    return (
      <>
        <PageHeader title="Secret set" crumb={crumb} />
        <ProblemBlock error={secretSet.error} onRetry={() => void secretSet.refetch()} />
      </>
    );
  }
  const set = secretSet.data;
  const now = Date.now();
  const shown = set.keys.flatMap((key) => (key.kind === "Unrecognised" ? [] : [key]));
  const users = (personas.data ?? []).filter((persona) => persona.secretSetIds.includes(set.secretSetId));
  const expired = set.keys.flatMap((key) => (key.kind === "SubscriptionToken" && isExpired(key, now) ? [key] : []));
  return (
    <>
      <PageHeader
        title={set.name}
        crumb={crumb}
        actions={
          <>
            <Button
              render={
                <Link to="/t/$tenantId/secrets/$secretSetId/add" params={{ tenantId, secretSetId }} search={{}} />
              }
            >
              Add a secret
            </Button>
            <Button
              variant="outline"
              render={
                <Link
                  to="/t/$tenantId/secrets/$secretSetId/edit"
                  params={{ tenantId, secretSetId }}
                  search={{ replace: [] }}
                />
              }
            >
              Edit
            </Button>
            <Button variant="destructive" render={<Link to="." hash="delete" search={(search) => search} />}>
              Delete
            </Button>
          </>
        }
      />
      <div className="grid gap-4">
        {expired.map((key) => (
          <ProblemCard
            key={key.name}
            wording={{
              title: `${key.name} expired ${expiryDate(key.expiresAt)}`,
              detail: "Sessions on this set fail (CredentialExpired) until you replace the token.",
              fix: "Make a new subscription token with the harness, then Replace value with it and its expiry.",
            }}
            actions={
              <Button
                size="sm"
                variant="outline"
                render={
                  <Link
                    to="/t/$tenantId/secrets/$secretSetId/edit"
                    params={{ tenantId, secretSetId }}
                    search={{ replace: [key.name] }}
                  />
                }
              >
                Replace value
              </Button>
            }
          />
        ))}
        {openRouterAuthorizationId !== undefined && (
          <OpenRouterSection
            tenantId={tenantId}
            secretSet={set}
            openRouterAuthorizationId={openRouterAuthorizationId}
          />
        )}
        {shown.length > 0 && (
          <ListTable
            list={list}
            page={arrange(shown, list, SECRET_SORTS, (key) => key.name)}
            columns={SECRET_COLUMNS}
            keyOf={({ name }) => name}
            mobileCell={SECRET_MOBILE}
            noun="secret"
            hint="Search name"
          />
        )}
        {set.keys.length === 0 && <p className="text-sm text-muted-foreground">This set holds no secrets yet.</p>}
        {shown.length < set.keys.length && (
          <p className="text-sm">
            {UNRECOGNISED_LABEL}: this set also holds a secret this dashboard does not recognise.
          </p>
        )}
        {personas.isError ? (
          <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />
        ) : (
          <p className="text-sm">
            Used by:{" "}
            {personas.isPending ? (
              "..."
            ) : users.length === 0 ? (
              "no persona"
            ) : (
              <PersonaLinks tenantId={tenantId} personaIds={users.map((user) => user.personaId)} />
            )}
          </p>
        )}
        <p className="text-sm text-muted-foreground">Values are never shown. Edit to replace them.</p>
      </div>
      <DeleteSecretSetDialog tenantId={tenantId} secretSet={set} />
    </>
  );
};
