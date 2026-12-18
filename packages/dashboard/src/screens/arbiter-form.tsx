import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { type Arbiter, type ArbiterProvider, failureOf, type SecretSet } from "../api/port";
import { UNRECOGNISED_EDIT, UNRECOGNISED_LABEL } from "../api/wording";
import { ConfirmDialog } from "../components/confirm-dialog";
import { Field } from "../components/field";
import { PageHeader } from "../components/page-header";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Skeleton } from "../components/ui/skeleton";
import { useUnsavedGuard } from "../components/unsaved-guard";
import { useTenantApi } from "../context";
import { useHashDialog } from "../hash-dialog";
import { keys, useArbiter, useSecretSets } from "../queries";

const PROVIDERS: ArbiterProvider[] = ["OpenRouter", "TypeSafe"];

const PROVIDER_LABELS: Record<ArbiterProvider | "Unrecognised", string> = {
  OpenRouter: "OpenRouter",
  TypeSafe: "TypeSafe",
  Unrecognised: UNRECOGNISED_LABEL,
};

const DeleteArbiterDialog = ({ tenantId, arbiter }: { tenantId: string; arbiter: Arbiter }) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const dialog = useHashDialog();
  const remove = useMutation({
    mutationFn: () => api.deleteArbiter(arbiter.arbiterId),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: keys.arbiter(tenantId, arbiter.arbiterId) });
      void queryClient.invalidateQueries({ queryKey: keys.arbiters(tenantId) });
      toast(`${arbiter.name} deleted with its rulings.`);
      void navigate({ to: "/t/$tenantId/harnesses/arbiters", params: { tenantId } });
    },
  });
  return (
    <ConfirmDialog
      open={dialog.isOpen("delete")}
      onClose={dialog.close}
      title={`Delete ${arbiter.name}?`}
      description="The arbiter and its rulings go. A crew that picks it cannot rule until it picks another arbiter or the foreman."
      cancelLabel="Cancel"
      confirmLabel="Delete arbiter"
      pendingLabel="Deleting..."
      destructive
      confirmDisabled={false}
      mutation={remove}
      refusalActions={null}
      onConfirm={() => remove.mutate()}
    />
  );
};

const ArbiterEditor = ({
  tenantId,
  arbiter,
  secretSets,
}: {
  tenantId: string;
  arbiter: Arbiter | null;
  secretSets: SecretSet[];
}) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const ids = { name: useId(), provider: useId(), model: useId(), secretSet: useId() };
  const [name, setName] = useState(arbiter?.name ?? "");
  const [provider, setProvider] = useState<ArbiterProvider>(
    arbiter?.provider === "Unrecognised" ? "OpenRouter" : (arbiter?.provider ?? "OpenRouter"),
  );
  const [model, setModel] = useState(arbiter?.model ?? "");
  const [secretSetId, setSecretSetId] = useState(arbiter?.secretSetId ?? secretSets[0]?.secretSetId ?? "");
  const [dirty, setDirty] = useState(false);
  const guard = useUnsavedGuard(dirty);
  const missing = [
    name.trim() === "" ? "a name" : null,
    model.trim() === "" ? "a model" : null,
    secretSetId === "" ? "a secret set" : null,
  ].filter((item) => item !== null);

  const edit = (apply: () => void) => {
    apply();
    setDirty(true);
    save.reset();
  };

  const save = useMutation({
    mutationFn: (): Promise<Arbiter> => {
      const fields = {
        name: name.trim(),
        provider,
        model: model.trim(),
        secretSetId,
      };
      if (arbiter === null) return api.createArbiter(fields);
      return api.updateArbiter(arbiter.arbiterId, fields);
    },
    onSuccess: (saved) => {
      guard.release();
      queryClient.setQueryData(keys.arbiter(tenantId, saved.arbiterId), saved);
      void queryClient.invalidateQueries({ queryKey: keys.arbiters(tenantId) });
      toast(arbiter === null ? `${saved.name} created.` : `${saved.name} saved.`);
      void navigate({
        to: "/t/$tenantId/harnesses/arbiters/$arbiterId",
        params: { tenantId, arbiterId: saved.arbiterId },
        replace: arbiter !== null,
      });
    },
  });
  const transient = save.isError && failureOf(save.error).kind !== "Problem";
  const busy = save.isPending;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Settings</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field id={ids.name} label="Name" error={null} hint={null}>
            <Input id={ids.name} value={name} onChange={(event) => edit(() => setName(event.target.value))} />
          </Field>
          <Field
            id={ids.provider}
            label="Provider"
            error={null}
            hint="The provider the arbiter calls. Its secret set must hold an API key for it."
          >
            <NativeSelect
              id={ids.provider}
              value={provider}
              onChange={(event) => {
                const next = PROVIDERS.find((item) => item === event.target.value);
                if (next !== undefined) edit(() => setProvider(next));
              }}
            >
              {PROVIDERS.map((item) => (
                <option key={item} value={item}>
                  {PROVIDER_LABELS[item]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field
            id={ids.model}
            label="Model"
            error={null}
            hint="The model id the arbiter calls, such as claude-sonnet-5-5."
          >
            <Input id={ids.model} value={model} onChange={(event) => edit(() => setModel(event.target.value))} />
          </Field>
          <Field
            id={ids.secretSet}
            label="Secret set"
            error={null}
            hint={secretSets.length === 0 ? "No secret set yet. Create one under Secret sets first." : null}
          >
            <NativeSelect
              id={ids.secretSet}
              value={secretSetId}
              onChange={(event) => edit(() => setSecretSetId(event.target.value))}
            >
              {secretSets.map((set) => (
                <option key={set.secretSetId} value={set.secretSetId}>
                  {set.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </CardContent>
      </Card>
      <div className="mt-6 grid gap-3">
        {save.isError && <ProblemBlock error={save.error} onRetry={transient ? () => save.mutate() : undefined} />}
        {missing.length > 0 && dirty && (
          <p className="text-sm text-muted-foreground">Save needs {missing.join(", ")}.</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={busy || missing.length > 0} onClick={() => save.mutate()}>
            {busy ? "Saving..." : arbiter === null ? "Create arbiter" : "Save"}
          </Button>
          <Button
            variant="outline"
            render={<Link to="/t/$tenantId/harnesses/arbiters" params={{ tenantId }} />}
          >
            Cancel
          </Button>
          <div className="flex-1" />
          {arbiter !== null && (
            <Button variant="destructive" render={<Link to="." hash="delete" />}>
              Delete arbiter
            </Button>
          )}
        </div>
      </div>
      {arbiter !== null && <DeleteArbiterDialog tenantId={tenantId} arbiter={arbiter} />}
      {guard.dialog}
    </>
  );
};

const FormSkeleton = () => (
  <div aria-busy>
    <Card>
      <CardHeader>
        <Skeleton className="h-6 w-24" />
      </CardHeader>
      <CardContent className="grid gap-4">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
      </CardContent>
    </Card>
  </div>
);

const ArbiterFrame = ({ tenantId, title, children }: { tenantId: string; title: string; children: ReactNode }) => (
  <>
    <PageHeader
      title={title}
      crumb={
        <>
          <Link to="/t/$tenantId/harnesses" params={{ tenantId }} className="hover:underline">
            Harnesses
          </Link>{" "}
          /{" "}
          <Link to="/t/$tenantId/harnesses/arbiters" params={{ tenantId }} className="hover:underline">
            Arbiters
          </Link>{" "}
          /
        </>
      }
    />
    {children}
  </>
);

const ArbiterPage = ({
  tenantId,
  title,
  arbiter,
}: {
  tenantId: string;
  title: string;
  arbiter: Arbiter | null;
}) => {
  const secretSets = useSecretSets(tenantId);
  const body = (): ReactNode => {
    if (secretSets.isError) {
      return <ProblemBlock error={secretSets.error} onRetry={() => void secretSets.refetch()} />;
    }
    if (secretSets.isPending) return <FormSkeleton />;
    return (
      <ArbiterEditor
        key={arbiter?.arbiterId ?? "new"}
        tenantId={tenantId}
        arbiter={arbiter}
        secretSets={secretSets.data}
      />
    );
  };
  return (
    <ArbiterFrame tenantId={tenantId} title={arbiter?.name ?? title}>
      {body()}
    </ArbiterFrame>
  );
};

export const NewArbiterScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/harnesses/arbiters/new" });
  return <ArbiterPage tenantId={tenantId} title="New arbiter" arbiter={null} />;
};

export const ArbiterScreen = () => {
  const { tenantId, arbiterId } = useParams({ from: "/t/$tenantId/harnesses/arbiters/$arbiterId" });
  const arbiter = useArbiter(tenantId, arbiterId);
  if (arbiter.isError) {
    return (
      <ArbiterFrame tenantId={tenantId} title="Arbiter">
        <ProblemBlock error={arbiter.error} onRetry={() => void arbiter.refetch()} />
      </ArbiterFrame>
    );
  }
  if (arbiter.isPending) {
    return (
      <ArbiterFrame tenantId={tenantId} title="Arbiter">
        <FormSkeleton />
      </ArbiterFrame>
    );
  }
  if (arbiter.data.provider === "Unrecognised") {
    return (
      <ArbiterFrame tenantId={tenantId} title={arbiter.data.name}>
        <ProblemCard wording={UNRECOGNISED_EDIT} />
      </ArbiterFrame>
    );
  }
  return <ArbiterPage tenantId={tenantId} title="Arbiter" arbiter={arbiter.data} />;
};
