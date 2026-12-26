import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { toast } from "sonner";
import type { PersonaSummary, SecretKey, SecretSet } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { ConfirmDialog } from "../components/confirm-dialog";
import { PageHeader } from "../components/page-header";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { useTenantApi } from "../context";
import { credentialExpiry, expiryDate, formatTime, SECRET_KIND_NAMES } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { usePersonas, useSecretSet } from "../queries";
import { secretSetKeys } from "../secret-set-queries";
import { OpenRouterSection } from "./openrouter-connect";

const isExpired = (key: SecretKey, now: number): boolean =>
  key.kind === "SubscriptionToken" && Date.parse(key.expiresAt) <= now;

export const expiryCell = (key: SecretKey, now: number) => {
  const expiry = credentialExpiry(key);
  if (expiry === undefined) return null;
  return Date.parse(expiry) <= now ? (
    <Badge variant="destructive">Expired {expiryDate(expiry)}</Badge>
  ) : (
    expiryDate(expiry)
  );
};

const namesOf = (personas: PersonaSummary[]): string => personas.map((persona) => persona.name).join(" and ");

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
            <Button variant="destructive" render={<Link to="." hash="delete" />}>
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
              detail:
                users.length === 0
                  ? "Sessions on this set fail (CredentialExpired) until you replace the token."
                  : `Sessions of ${namesOf(users)} fail (CredentialExpired) until you replace the token.`,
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
        <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead>Provider</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead>Updated</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((key) => (
                <TableRow key={key.name}>
                  <TableCell data-mobile="primary" className="font-mono text-[13px]">
                    {key.name}
                  </TableCell>
                  <TableCell data-label="Kind">{SECRET_KIND_NAMES[key.kind]}</TableCell>
                  <TableCell data-label="Provider">{key.kind === "Variable" ? "" : key.provider}</TableCell>
                  <TableCell data-mobile="summary">{expiryCell(key, now)}</TableCell>
                  <TableCell data-label="Updated">{formatTime(key.updatedAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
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
            {personas.isPending ? "..." : users.length === 0 ? "no persona" : users.map((user) => user.name).join(", ")}
          </p>
        )}
        <p className="text-sm text-muted-foreground">Values are never shown. Edit to replace them.</p>
      </div>
      <DeleteSecretSetDialog tenantId={tenantId} secretSet={set} />
    </>
  );
};
