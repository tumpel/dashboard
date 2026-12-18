import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { type ReactNode, useId, useState } from "react";
import { toast } from "sonner";
import type { Arbiter, ArbiterProvider, SecretSet } from "../api/port";
import { UNRECOGNISED_EDIT } from "../api/wording";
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
import { WizardFrame } from "../components/wizard-frame";
import { useTenantApi } from "../context";
import { useHashDialog } from "../hash-dialog";
import { keys, useArbiter, useSecretSets } from "../queries";

const PROVIDERS: ArbiterProvider[] = ["OpenRouter", "TypeSafe"];

const PROVIDER_LABELS: Record<ArbiterProvider, string> = {
  OpenRouter: "OpenRouter",
  TypeSafe: "TypeSafe",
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
      requireName={arbiter.name}
      mutation={remove}
      refusalActions={null}
      onConfirm={() => remove.mutate()}
    />
  );
};

const ArbiterForm = ({
  tenantId,
  arbiter,
  initialProvider,
  secretSets,
}: {
  tenantId: string;
  arbiter: Arbiter | null;
  initialProvider: ArbiterProvider;
  secretSets: SecretSet[];
}) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const ids = { name: useId(), provider: useId(), model: useId(), secretSet: useId() };
  const [name, setName] = useState(arbiter?.name ?? "");
  const [provider, setProvider] = useState<ArbiterProvider>(initialProvider);
  const [model, setModel] = useState(arbiter?.model ?? "");
  const [secretSetId, setSecretSetId] = useState(arbiter?.secretSetId ?? secretSets[0]?.secretSetId ?? "");
  const [dirty, setDirty] = useState(false);
  const guard = useUnsavedGuard(dirty);
  const nameError = name.trim() === "" ? "An arbiter needs a name." : null;
  const modelError = model.trim() === "" ? "An arbiter needs a model ID." : null;
  const secretSetError = secretSetId === "" ? "Pick a secret set." : null;
  const hasErrors = nameError !== null || modelError !== null || secretSetError !== null;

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
      setName(saved.name);
      setModel(saved.model);
      setSecretSetId(saved.secretSetId);
      setDirty(false);
      guard.release();
      queryClient.setQueryData(keys.arbiter(tenantId, saved.arbiterId), saved);
      void queryClient.invalidateQueries({ queryKey: keys.arbiters(tenantId) });
      toast(arbiter === null ? `${saved.name} created.` : `${saved.name} saved.`);
      void navigate({
        to: "/t/$tenantId/harnesses/arbiters/$arbiterId",
        params: { tenantId, arbiterId: saved.arbiterId },
      });
    },
  });
  const busy = save.isPending;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Settings</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field id={ids.name} label="Name" error={dirty ? nameError : null} hint={null}>
            <Input
              id={ids.name}
              value={name}
              disabled={busy}
              onChange={(event) => edit(() => setName(event.target.value))}
            />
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
              disabled={busy}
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
            error={dirty ? modelError : null}
            hint="The model ID the selected provider names."
          >
            <Input
              id={ids.model}
              value={model}
              placeholder="Model ID"
              disabled={busy}
              onChange={(event) => edit(() => setModel(event.target.value))}
            />
          </Field>
          <Field
            id={ids.secretSet}
            label="Secret set"
            error={dirty ? secretSetError : null}
            hint={secretSets.length === 0 ? "No secret set yet. Create one under Secret sets first." : null}
          >
            <NativeSelect
              id={ids.secretSet}
              value={secretSetId}
              disabled={busy}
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
        {save.isError && <ProblemBlock error={save.error} />}
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={busy || hasErrors} onClick={() => save.mutate()}>
            {busy ? "Saving..." : arbiter === null ? "Create arbiter" : "Save"}
          </Button>
          <Button
            variant="outline"
            render={
              <Link
                to={arbiter === null ? "/t/$tenantId/harnesses/arbiters" : "/t/$tenantId/harnesses/arbiters/$arbiterId"}
                params={arbiter === null ? { tenantId } : { tenantId, arbiterId: arbiter.arbiterId }}
              />
            }
          >
            Cancel
          </Button>
        </div>
      </div>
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

const arbiterCrumb = (tenantId: string) => (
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
);

const ArbiterData = ({ arbiter, secretSetName }: { arbiter: Arbiter; secretSetName: string }) => (
  <Card className="lg:ml-auto lg:max-w-md">
    <CardHeader>
      <CardTitle>Arbiter</CardTitle>
    </CardHeader>
    <CardContent className="grid gap-2 text-sm">
      <div className="flex justify-between gap-4">
        <span className="text-muted-foreground">Provider</span>
        <span>{arbiter.provider === "Unrecognised" ? "Unknown" : PROVIDER_LABELS[arbiter.provider]}</span>
      </div>
      <div className="flex justify-between gap-4">
        <span className="text-muted-foreground">Model</span>
        <span className="font-mono text-[13px] wrap-anywhere">{arbiter.model}</span>
      </div>
      <div className="flex justify-between gap-4">
        <span className="text-muted-foreground">Secret set</span>
        <span className="wrap-anywhere">{secretSetName}</span>
      </div>
    </CardContent>
  </Card>
);

export const NewArbiterScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/harnesses/arbiters/new" });
  const secretSets = useSecretSets(tenantId);
  const body = (): ReactNode => {
    if (secretSets.isError) return <ProblemBlock error={secretSets.error} onRetry={() => void secretSets.refetch()} />;
    if (secretSets.isPending) return <FormSkeleton />;
    return <ArbiterForm tenantId={tenantId} arbiter={null} initialProvider="OpenRouter" secretSets={secretSets.data} />;
  };
  return (
    <WizardFrame
      title="New arbiter"
      crumb={
        <Link to="/t/$tenantId/harnesses/arbiters" params={{ tenantId }} className="hover:underline">
          Arbiters /
        </Link>
      }
    >
      {body()}
    </WizardFrame>
  );
};

export const EditArbiterScreen = () => {
  const { tenantId, arbiterId } = useParams({ from: "/t/$tenantId/harnesses/arbiters/$arbiterId/edit" });
  const arbiter = useArbiter(tenantId, arbiterId);
  const secretSets = useSecretSets(tenantId);
  const provider = arbiter.data?.provider;
  if (arbiter.isError) {
    return (
      <>
        <PageHeader title="Arbiter" crumb={arbiterCrumb(tenantId)} />
        <ProblemBlock error={arbiter.error} onRetry={() => void arbiter.refetch()} />
      </>
    );
  }
  if (arbiter.isPending || provider === undefined) {
    return (
      <>
        <PageHeader title="Arbiter" crumb={arbiterCrumb(tenantId)} />
        <FormSkeleton />
      </>
    );
  }
  if (provider === "Unrecognised") {
    return (
      <>
        <PageHeader title={arbiter.data.name} crumb={arbiterCrumb(tenantId)} />
        <ProblemCard wording={UNRECOGNISED_EDIT} />
      </>
    );
  }
  if (secretSets.isError) return <ProblemBlock error={secretSets.error} onRetry={() => void secretSets.refetch()} />;
  if (secretSets.isPending) return <FormSkeleton />;
  return (
    <>
      <PageHeader title={`Edit ${arbiter.data.name}`} crumb={arbiterCrumb(tenantId)} />
      <ArbiterForm
        key={`${arbiter.data.arbiterId}-${arbiter.data.updatedAt}`}
        tenantId={tenantId}
        arbiter={arbiter.data}
        initialProvider={provider}
        secretSets={secretSets.data}
      />
    </>
  );
};

export const ArbiterScreen = () => {
  const { tenantId, arbiterId } = useParams({ from: "/t/$tenantId/harnesses/arbiters/$arbiterId" });
  const arbiter = useArbiter(tenantId, arbiterId);
  const secretSets = useSecretSets(tenantId);
  const provider = arbiter.data?.provider;
  if (arbiter.isError) {
    return (
      <>
        <PageHeader title="Arbiter" crumb={arbiterCrumb(tenantId)} />
        <ProblemBlock error={arbiter.error} onRetry={() => void arbiter.refetch()} />
      </>
    );
  }
  if (arbiter.isPending || provider === undefined) {
    return (
      <>
        <PageHeader title="Arbiter" crumb={arbiterCrumb(tenantId)} />
        <FormSkeleton />
      </>
    );
  }
  if (provider === "Unrecognised") {
    return (
      <>
        <PageHeader title={arbiter.data.name} crumb={arbiterCrumb(tenantId)} />
        <ProblemCard wording={UNRECOGNISED_EDIT} />
      </>
    );
  }
  const secretSetName =
    secretSets.data?.find((set) => set.secretSetId === arbiter.data.secretSetId)?.name ?? arbiter.data.secretSetId;
  return (
    <>
      <PageHeader
        title={arbiter.data.name}
        crumb={arbiterCrumb(tenantId)}
        actions={
          <>
            <Button
              variant="outline"
              render={
                <Link
                  to="/t/$tenantId/harnesses/arbiters/$arbiterId/edit"
                  params={{ tenantId, arbiterId: arbiter.data.arbiterId }}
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
      {secretSets.isError && <ProblemBlock error={secretSets.error} onRetry={() => void secretSets.refetch()} />}
      <ArbiterData arbiter={arbiter.data} secretSetName={secretSetName} />
      <DeleteArbiterDialog tenantId={tenantId} arbiter={arbiter.data} />
    </>
  );
};
