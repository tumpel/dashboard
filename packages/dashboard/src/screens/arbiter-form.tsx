import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { ArbiterCreateSchema } from "@tumpel/schemas";
import { useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { type Arbiter, type ArbiterProvider, failureOf, type SecretSet } from "../api/port";
import { UNRECOGNISED_EDIT } from "../api/wording";
import { ConfirmDialog } from "../components/confirm-dialog";
import { Field } from "../components/field";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "../components/ui/sheet";
import { Skeleton } from "../components/ui/skeleton";
import { SaveFeedback } from "../components/uncertain-save";
import { type Leaves, useUnsavedGuard } from "../components/unsaved-guard";
import { WizardFrame } from "../components/wizard-frame";
import { useTenantApi } from "../context";
import { formatTime } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { keys, useArbiter, useSecretSets } from "../queries";

const PROVIDERS: ArbiterProvider[] = ["OpenRouter", "TypeSafe"];

const PROVIDER_LABELS: Record<ArbiterProvider, string> = {
  OpenRouter: "OpenRouter",
  TypeSafe: "TypeSafe",
};

const closesOrSwitchesPanel: Leaves = (current, next) =>
  current.pathname !== next.pathname || JSON.stringify(current.search) !== JSON.stringify(next.search);

const DISPLAY_NAME_LIMIT = 100;
const MODEL_NAME_LIMIT = 200;

interface ArbiterDraft {
  name: string;
  provider: ArbiterProvider;
  model: string;
  secretSetId: string;
}

type ArbiterParse = ReturnType<typeof ArbiterCreateSchema.safeParse>;

interface ArbiterErrors {
  name: string | null;
  model: string | null;
  secretSet: string | null;
}

interface ArbiterValidation {
  parsed: ArbiterParse;
  errors: ArbiterErrors;
}

const validateDraft = (draft: ArbiterDraft): ArbiterValidation => {
  const fields = {
    name: draft.name.trim(),
    provider: draft.provider,
    model: draft.model.trim(),
    secretSetId: draft.secretSetId,
  };
  const parsed = ArbiterCreateSchema.safeParse(fields);
  const errors: ArbiterErrors = { name: null, model: null, secretSet: null };
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const [root] = issue.path;
      if (root === "name" && errors.name === null) errors.name = issue.message;
      else if (root === "model" && errors.model === null) errors.model = issue.message;
      else if (root === "secretSetId" && errors.secretSet === null) errors.secretSet = issue.message;
    }
  }
  if (fields.name === "") errors.name ??= "An arbiter needs a name.";
  else if (fields.name.length > DISPLAY_NAME_LIMIT)
    errors.name ??= `A name holds at most ${DISPLAY_NAME_LIMIT} characters.`;
  if (fields.model === "") errors.model ??= "An arbiter needs a model ID.";
  else if (fields.model.length > MODEL_NAME_LIMIT)
    errors.model ??= `A model ID holds at most ${MODEL_NAME_LIMIT} characters.`;
  if (fields.secretSetId === "") errors.secretSet ??= "Pick a secret set.";
  return { parsed, errors };
};

const hasArbiterErrors = (errors: ArbiterErrors): boolean =>
  errors.name !== null || errors.model !== null || errors.secretSet !== null;

const useArbiterDraft = (
  arbiter: Arbiter | null,
  initialProvider: ArbiterProvider,
  secretSets: SecretSet[],
  leaves?: Leaves,
) => {
  const [draft, setDraft] = useState<ArbiterDraft>(() => ({
    name: arbiter?.name ?? "",
    provider: initialProvider,
    model: arbiter?.model ?? "",
    secretSetId: arbiter?.secretSetId ?? secretSets[0]?.secretSetId ?? "",
  }));
  const [dirty, setDirty] = useState(false);
  const guard = useUnsavedGuard(dirty, leaves);
  const edit = (apply: (current: ArbiterDraft) => ArbiterDraft) => {
    setDraft(apply);
    setDirty(true);
  };
  return { draft, edit, dirty, setDirty, guard };
};

const useArbiterSave = (
  tenantId: string,
  arbiter: Arbiter | null,
  parsedRef: { current: ArbiterParse },
  onSaved: (saved: Arbiter) => void,
) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const [unknownSave, setUnknownSave] = useState(false);
  const submitted = useRef({ name: "", updatedAt: arbiter?.updatedAt ?? 0 });
  const save = useMutation({
    mutationFn: (): Promise<Arbiter> => {
      const parsed = parsedRef.current;
      if (!parsed.success) throw new Error(parsed.error.issues.map((issue) => issue.message).join(" "));
      submitted.current = { name: parsed.data.name, updatedAt: arbiter?.updatedAt ?? 0 };
      return arbiter === null ? api.createArbiter(parsed.data) : api.updateArbiter(arbiter.arbiterId, parsed.data);
    },
    onSuccess: (saved) => {
      setUnknownSave(false);
      queryClient.setQueryData(keys.arbiter(tenantId, saved.arbiterId), saved);
      void queryClient.invalidateQueries({ queryKey: keys.arbiters(tenantId) });
      toast(arbiter === null ? `${saved.name} created.` : `${saved.name} saved.`);
      onSaved(saved);
    },
    onError: (error) => {
      if (failureOf(error).kind !== "Problem") setUnknownSave(true);
    },
  });
  const check = useMutation({
    mutationFn: async (): Promise<string> => {
      const { name, updatedAt } = submitted.current;
      if (arbiter === null) {
        const stored = await api.listArbiters();
        queryClient.setQueryData(keys.arbiters(tenantId), stored);
        return stored.some((item) => item.name === name)
          ? `An arbiter named ${name} is stored, so the save landed. Creating it again makes a second one.`
          : `No arbiter named ${name} is stored, so the save did not land. You can create it again.`;
      }
      const stored = await api.getArbiter(arbiter.arbiterId);
      queryClient.setQueryData(keys.arbiter(tenantId, arbiter.arbiterId), stored);
      return stored.updatedAt === updatedAt
        ? "The stored arbiter is unchanged, so the save did not land. You can save again."
        : `The stored arbiter changed at ${formatTime(stored.updatedAt)}, so the save may have landed. Check it before saving again.`;
    },
    onSuccess: () => setUnknownSave(false),
  });
  return { save, busy: save.isPending, unknownSave, check };
};

const DeleteArbiterDialog = ({
  tenantId,
  arbiter,
  onDeleted,
}: {
  tenantId: string;
  arbiter: Arbiter;
  onDeleted?: () => void;
}) => {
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
      if (onDeleted === undefined)
        void navigate({ to: "/t/$tenantId/harnesses/arbiters", params: { tenantId }, search: { arbiter: [] } });
      else onDeleted();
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

const ArbiterFields = ({
  draft,
  errors,
  showErrors,
  disabled,
  secretSets,
  onEdit,
}: {
  draft: ArbiterDraft;
  errors: ArbiterErrors;
  showErrors: boolean;
  disabled: boolean;
  secretSets: SecretSet[];
  onEdit: (apply: (current: ArbiterDraft) => ArbiterDraft) => void;
}) => {
  const ids = { name: useId(), provider: useId(), model: useId(), secretSet: useId() };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Settings</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <Field id={ids.name} label="Name" error={showErrors ? errors.name : null} hint={null}>
          <Input
            id={ids.name}
            value={draft.name}
            disabled={disabled}
            onChange={(event) => onEdit((current) => ({ ...current, name: event.target.value }))}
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
            value={draft.provider}
            disabled={disabled}
            onChange={(event) => {
              const next = PROVIDERS.find((item) => item === event.target.value);
              if (next !== undefined) onEdit((current) => ({ ...current, provider: next }));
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
          error={showErrors ? errors.model : null}
          hint="The model ID the selected provider names."
        >
          <Input
            id={ids.model}
            value={draft.model}
            placeholder="Model ID"
            disabled={disabled}
            onChange={(event) => onEdit((current) => ({ ...current, model: event.target.value }))}
          />
        </Field>
        <Field
          id={ids.secretSet}
          label="Secret set"
          error={showErrors ? errors.secretSet : null}
          hint={secretSets.length === 0 ? "No secret set yet. Create one under Secret sets first." : null}
        >
          <NativeSelect
            id={ids.secretSet}
            value={draft.secretSetId}
            disabled={disabled}
            onChange={(event) => onEdit((current) => ({ ...current, secretSetId: event.target.value }))}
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
  );
};

const ArbiterEditor = ({
  tenantId,
  arbiter,
  initialProvider,
  secretSets,
  onSaved,
  onCancel,
  createLabel,
}: {
  tenantId: string;
  arbiter: Arbiter | null;
  initialProvider: ArbiterProvider;
  secretSets: SecretSet[];
  onSaved: (saved: Arbiter) => void;
  onCancel: () => void;
  createLabel?: string;
}) => {
  const { draft, edit, dirty, setDirty, guard } = useArbiterDraft(
    arbiter,
    initialProvider,
    secretSets,
    closesOrSwitchesPanel,
  );
  const { parsed, errors } = useMemo(() => validateDraft(draft), [draft]);
  const parsedRef = useRef(parsed);
  parsedRef.current = parsed;
  const { save, busy, unknownSave, check } = useArbiterSave(tenantId, arbiter, parsedRef, (saved) => {
    setDirty(false);
    guard.release();
    onSaved(saved);
  });
  const invalid = hasArbiterErrors(errors);
  const storedUnknown = arbiter?.provider === "Unrecognised";
  return (
    <>
      {storedUnknown && <ProblemCard wording={UNRECOGNISED_EDIT} />}
      <ArbiterFields
        draft={draft}
        errors={errors}
        showErrors={dirty}
        disabled={busy}
        secretSets={secretSets}
        onEdit={(apply) => {
          edit(apply);
          save.reset();
        }}
      />
      <div className="grid gap-3">
        <SaveFeedback save={save} unknownSave={unknownSave} check={check} noun="arbiter" />
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={busy || unknownSave || invalid || storedUnknown} onClick={() => save.mutate()}>
            {busy ? "Saving..." : (createLabel ?? (arbiter === null ? "Create arbiter" : "Save"))}
          </Button>
          <Button variant="outline" onClick={() => guard.leave(onCancel)}>
            Cancel
          </Button>
        </div>
      </div>
      {guard.dialog}
    </>
  );
};

const ArbiterData = ({ arbiter, secretSetName }: { arbiter: Arbiter; secretSetName: string }) => (
  <Card>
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

const ArbiterReview = ({ draft, secretSets }: { draft: ArbiterDraft; secretSets: SecretSet[] }) => (
  <Card>
    <CardHeader>
      <CardTitle>Review the arbiter</CardTitle>
    </CardHeader>
    <CardContent className="grid gap-2 text-sm">
      <div className="flex justify-between gap-4">
        <span className="text-muted-foreground">Name</span>
        <span className="wrap-anywhere">{draft.name.trim()}</span>
      </div>
      <div className="flex justify-between gap-4">
        <span className="text-muted-foreground">Provider</span>
        <span>{PROVIDER_LABELS[draft.provider]}</span>
      </div>
      <div className="flex justify-between gap-4">
        <span className="text-muted-foreground">Model</span>
        <span className="font-mono text-[13px] wrap-anywhere">{draft.model.trim()}</span>
      </div>
      <div className="flex justify-between gap-4">
        <span className="text-muted-foreground">Secret set</span>
        <span className="wrap-anywhere">
          {secretSets.find((set) => set.secretSetId === draft.secretSetId)?.name ?? draft.secretSetId}
        </span>
      </div>
    </CardContent>
  </Card>
);

const NewArbiterWizard = ({ tenantId, secretSets }: { tenantId: string; secretSets: SecretSet[] }) => {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const { draft, edit, dirty, setDirty, guard } = useArbiterDraft(null, "OpenRouter", secretSets);
  const { parsed, errors } = useMemo(() => validateDraft(draft), [draft]);
  const parsedRef = useRef(parsed);
  parsedRef.current = parsed;
  const { save, busy, unknownSave, check } = useArbiterSave(tenantId, null, parsedRef, (saved) => {
    setDirty(false);
    guard.release();
    void navigate({
      to: "/t/$tenantId/harnesses/arbiters",
      params: { tenantId },
      search: { arbiter: [saved.arbiterId] },
    });
  });
  const invalid = hasArbiterErrors(errors);
  return (
    <WizardFrame
      title="New arbiter"
      step={step}
      total={2}
      crumb={
        <Link
          to="/t/$tenantId/harnesses/arbiters"
          params={{ tenantId }}
          search={{ arbiter: [] }}
          className="hover:underline"
        >
          Arbiters /
        </Link>
      }
    >
      {step === 1 ? (
        <>
          <ArbiterFields
            draft={draft}
            errors={errors}
            showErrors={dirty}
            disabled={busy}
            secretSets={secretSets}
            onEdit={(apply) => {
              edit(apply);
              save.reset();
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={busy || invalid} onClick={() => setStep(2)}>
              Review
            </Button>
            <Button
              variant="outline"
              render={<Link to="/t/$tenantId/harnesses/arbiters" params={{ tenantId }} search={{ arbiter: [] }} />}
            >
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <>
          <ArbiterReview draft={draft} secretSets={secretSets} />
          <div className="grid gap-3">
            <SaveFeedback save={save} unknownSave={unknownSave} check={check} noun="arbiter" />
            <div className="flex flex-wrap items-center gap-2">
              <Button disabled={busy || unknownSave || invalid} onClick={() => save.mutate()}>
                {busy ? "Creating..." : "Create arbiter"}
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => setStep(1)}>
                Back
              </Button>
            </div>
          </div>
        </>
      )}
      {guard.dialog}
    </WizardFrame>
  );
};

export const NewArbiterScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/harnesses/arbiters/new" });
  const secretSets = useSecretSets(tenantId);
  if (secretSets.data === undefined) {
    if (secretSets.isError) return <ProblemBlock error={secretSets.error} onRetry={() => void secretSets.refetch()} />;
    return (
      <WizardFrame
        title="New arbiter"
        step={1}
        total={2}
        crumb={
          <Link
            to="/t/$tenantId/harnesses/arbiters"
            params={{ tenantId }}
            search={{ arbiter: [] }}
            className="hover:underline"
          >
            Arbiters /
          </Link>
        }
      >
        <FormSkeleton />
      </WizardFrame>
    );
  }
  return (
    <>
      {secretSets.isError && <ProblemBlock error={secretSets.error} onRetry={() => void secretSets.refetch()} />}
      <NewArbiterWizard tenantId={tenantId} secretSets={secretSets.data} />
    </>
  );
};

export const ArbiterPanel = ({
  tenantId,
  arbiterId,
  onClose,
}: {
  tenantId: string;
  arbiterId: string;
  onClose: () => void;
}) => {
  const arbiter = useArbiter(tenantId, arbiterId);
  const secretSets = useSecretSets(tenantId);
  const [editing, setEditing] = useState(false);
  const data = arbiter.data;
  const provider = data?.provider;
  const known = data !== undefined && provider !== undefined && provider !== "Unrecognised";
  const [editProvider, setEditProvider] = useState<ArbiterProvider | null>(null);
  const secretSetName =
    secretSets.data?.find((set) => set.secretSetId === data?.secretSetId)?.name ?? data?.secretSetId ?? "";
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="overflow-y-auto sm:max-w-md">
        <div className="grid gap-1 pr-8">
          <SheetTitle className="text-[17px] font-semibold wrap-anywhere">{data?.name ?? "Arbiter"}</SheetTitle>
          <SheetDescription className="text-sm text-muted-foreground">Arbiter</SheetDescription>
        </div>
        {arbiter.isError && <ProblemBlock error={arbiter.error} onRetry={() => void arbiter.refetch()} />}
        {data === undefined && !arbiter.isError && <FormSkeleton />}
        {data !== undefined && provider === "Unrecognised" && !editing && <ProblemCard wording={UNRECOGNISED_EDIT} />}
        {known && secretSets.data !== undefined && !editing && data !== undefined && provider !== undefined && (
          <>
            <ArbiterData arbiter={data} secretSetName={secretSetName} />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setEditProvider(provider);
                  setEditing(true);
                }}
              >
                Edit
              </Button>
              <Button variant="destructive" render={<Link to="." hash="delete" search={(search) => search} />}>
                Delete
              </Button>
            </div>
            <DeleteArbiterDialog tenantId={tenantId} arbiter={data} onDeleted={onClose} />
          </>
        )}
        {editing && editProvider !== null && secretSets.data !== undefined && data !== undefined && (
          <ArbiterEditor
            key={data.arbiterId}
            tenantId={tenantId}
            arbiter={data}
            initialProvider={editProvider}
            secretSets={secretSets.data}
            onSaved={() => setEditing(false)}
            onCancel={() => setEditing(false)}
          />
        )}
      </SheetContent>
    </Sheet>
  );
};
