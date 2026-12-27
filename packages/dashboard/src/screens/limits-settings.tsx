import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, PencilIcon } from "lucide-react";
import { useId, useState } from "react";
import type { DeploymentLimits, DeploymentLimitsPatch, LimitsPatch, TenantLimits, Whoami } from "../api/port";
import { UNRECOGNISED_EDIT } from "../api/wording";
import { ConfirmDialog } from "../components/confirm-dialog";
import { Field } from "../components/field";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "../components/ui/sheet";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { useTenantApi } from "../context";
import {
  capitalised,
  count,
  knownSignals,
  type LimitRow,
  type LimitsProfile,
  type ProfileKey,
  patchOf,
  rowsOf,
  SIDES,
  type Side,
  sameSide,
  TIERS,
  type TierLimits,
  tenantRows,
  valueText,
  wrongNumber,
} from "../limits";
import { keys, useDeploymentLimits, useLimits, useWhoami } from "../queries";
import { WarningList } from "./limit-warnings";

const SIDE_TEXTS: Record<Side, { title: string; effect: string }> = {
  soft: { title: "Soft", effect: "Passing it leaves a warning and refuses nothing." },
  hard: { title: "Hard", effect: "Past it, Tumpel refuses until there is room again." },
};

interface ShownLimit {
  row: LimitRow;
  notes: string[];
  most: LimitRow | undefined;
}

const LimitsTable = ({
  label,
  rows,
  onEdit,
}: {
  label: string;
  rows: ShownLimit[];
  onEdit: ((key: string) => void) | null;
}) => (
  <>
    {onEdit !== null && rows.some(({ row }) => !row.editable) && <ProblemCard wording={UNRECOGNISED_EDIT} />}
    <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
      <Table aria-label={label}>
        <TableHeader>
          <TableRow>
            <TableHead>Limit</TableHead>
            <TableHead>Soft</TableHead>
            <TableHead>Hard</TableHead>
            {onEdit !== null && <TableHead className="text-right">Actions</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ row, notes, most }) => (
            <TableRow key={row.key}>
              <TableCell data-mobile="primary" className="whitespace-normal">
                <span className="grid gap-0.5">
                  <span className="font-medium">{row.title}</span>
                  <span className="text-xs font-normal text-muted-foreground">{row.counts}</span>
                  {notes.map((note) => (
                    <span key={note} className="text-xs font-normal">
                      {note}
                    </span>
                  ))}
                </span>
              </TableCell>
              {SIDES.map((side) => (
                <TableCell key={side} data-label={SIDE_TEXTS[side].title} className="tabular-nums">
                  <span className="grid gap-0.5 max-sm:text-right">
                    {valueText(row[side], row.units)}
                    {most !== undefined && (
                      <span className="text-xs text-muted-foreground">
                        {sameSide(row, most, side) ? "The maximum" : `At most ${valueText(most[side], most.units)}`}
                      </span>
                    )}
                  </span>
                </TableCell>
              ))}
              {onEdit !== null && (
                <TableCell data-mobile="action" className="text-right">
                  {row.editable && (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Edit ${row.title}`}
                      onClick={() => onEdit(row.key)}
                    >
                      <PencilIcon aria-hidden /> Edit
                    </Button>
                  )}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  </>
);

interface LimitFormProps {
  row: LimitRow;
  most: LimitRow | undefined;
  whose: string;
  effect: string;
  onSave: (row: LimitRow) => Promise<unknown>;
  onClose: () => void;
}

const LimitForm = ({ row, most, whose, effect, onSave, onClose }: LimitFormProps) => {
  const id = useId();
  const [drafts, setDrafts] = useState({ soft: row.soft.map(String), hard: row.hard.map(String) });
  const [tried, setTried] = useState(false);
  const saving = useMutation({ mutationFn: onSave, onSuccess: onClose });
  const fields = SIDES.flatMap((side) =>
    row.units.map((unit, index) => {
      const text = drafts[side][index] ?? "";
      const max = most?.[side][index] ?? row.storable;
      const problem = wrongNumber(text, side, max, Number(drafts.hard[index]));
      return { id: `${id}-${side}-${index}`, side, index, unit, text, max, problem };
    }),
  );
  const save = () => {
    const wrong = fields.find(({ problem }) => problem !== null);
    if (wrong !== undefined) {
      setTried(true);
      document.getElementById(wrong.id)?.focus();
      return;
    }
    saving.mutate({ ...row, soft: drafts.soft.map(Number), hard: drafts.hard.map(Number) });
  };
  return (
    <>
      <SheetHeader className="pr-10">
        <SheetTitle className="text-[17px] font-semibold">
          {row.title}: {whose}
        </SheetTitle>
        <SheetDescription>{row.counts}.</SheetDescription>
      </SheetHeader>
      <div className="grid gap-6">
        {SIDES.map((side) => (
          <fieldset key={side} className="grid gap-3">
            <legend className="font-semibold">{SIDE_TEXTS[side].title}</legend>
            <p className="text-sm text-muted-foreground">{SIDE_TEXTS[side].effect}</p>
            <div className="grid grid-cols-2 items-start gap-4">
              {fields
                .filter((field) => field.side === side)
                .map((field) => {
                  const error = tried ? field.problem : null;
                  return (
                    <Field
                      key={field.id}
                      id={field.id}
                      label={capitalised(field.unit)}
                      error={error}
                      hint={field.max === null ? "No maximum" : `At most ${count(field.max)}`}
                    >
                      <Input
                        id={field.id}
                        inputMode="numeric"
                        aria-invalid={error !== null}
                        aria-describedby={error === null ? undefined : `${field.id}-error`}
                        value={field.text}
                        onChange={(event) =>
                          setDrafts({ ...drafts, [side]: drafts[side].with(field.index, event.target.value) })
                        }
                      />
                    </Field>
                  );
                })}
            </div>
          </fieldset>
        ))}
      </div>
      <SheetFooter className="mt-0">
        {saving.isError && <ProblemBlock error={saving.error} />}
        <p className="text-sm">{effect}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={saving.isPending} onClick={save}>
            {saving.isPending ? "Saving..." : "Save"}
          </Button>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </SheetFooter>
    </>
  );
};

const LimitSheet = ({ row, onClose, ...form }: Omit<LimitFormProps, "row"> & { row: LimitRow | undefined }) => (
  <Sheet open={row !== undefined} onOpenChange={(next) => !next && onClose()}>
    <SheetContent className="overflow-y-auto sm:max-w-md">
      {row !== undefined && <LimitForm key={row.key} row={row} onClose={onClose} {...form} />}
    </SheetContent>
  </Sheet>
);

const whereFrom = (tier: string, { presetName, mostName }: TierLimits, isOwner: boolean, changed: boolean): string => {
  const source = `This tenant is on the ${tier} tier. Its limits are the ${presetName}${
    changed ? ", except where an Owner changed them" : ""
  }.`;
  if (!isOwner) return `${source} Only an Owner changes them.`;
  if (presetName === mostName) return `${source} The ${mostName} is also the most you may set.`;
  return `${source} You may set each one up to the ${mostName}.`;
};

const TenantLimitsCard = ({
  tenantId,
  tier,
  read,
  limits,
  deployment,
  isOwner,
}: {
  tenantId: string;
  tier: keyof typeof TIERS;
  read: TenantLimits;
  limits: LimitsProfile;
  deployment: DeploymentLimits;
  isOwner: boolean;
}) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const limitsKey = keys.limits(tenantId);
  const showSaved = async (saved: TenantLimits) => {
    await queryClient.cancelQueries({ queryKey: limitsKey, exact: true });
    queryClient.setQueryData(limitsKey, saved);
  };
  const change = useMutation({ mutationFn: (patch: LimitsPatch) => api.setLimits(patch), onSuccess: showSaved });
  const reset = useMutation({ mutationFn: () => api.setLimits({ reset: true }), onSuccess: showSaved });
  const names = TIERS[tier];
  const rows = tenantRows(limits, read.own ?? {}, deployment, names);
  const changed = read.source === "Custom";
  const edited = rows.find(({ row }) => row.key === editing);
  return (
    <Card className="max-w-4xl">
      <CardHeader>
        <CardTitle>Limits</CardTitle>
        <CardDescription>
          Passing a soft limit leaves a warning and refuses nothing. Past a hard limit, Tumpel refuses until there is
          room again. "At once" is what a client may send after a quiet time. "Per minute" is what it may keep sending.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p className="text-sm">{whereFrom(tier, names, isOwner, changed)}</p>
        <LimitsTable
          label="Limits"
          rows={rows.map(({ row, notes, max }) => ({
            row,
            notes,
            most: isOwner && (names.preset !== names.most || notes.length > 0) ? max : undefined,
          }))}
          onEdit={isOwner ? setEditing : null}
        />
        {isOwner && changed && (
          <Button variant="outline" size="sm" className="justify-self-start" onClick={() => setResetting(true)}>
            Reset to the {names.presetName}
          </Button>
        )}
        <section className="grid gap-2">
          <h3 className="font-semibold">Soft-limit warnings</h3>
          <WarningList tenantId={tenantId} signals={knownSignals(read)} />
        </section>
      </CardContent>
      <LimitSheet
        row={edited?.row}
        most={edited?.max}
        effect={
          editing === "hostFrames"
            ? "A connected host picks up the change within about a minute."
            : "The change counts from the next request."
        }
        whose="this tenant"
        onSave={(row) => change.mutateAsync(patchOf(limits, row))}
        onClose={() => setEditing(null)}
      />
      <ConfirmDialog
        open={resetting}
        onClose={() => setResetting(false)}
        title={`Reset every limit to the ${names.presetName}?`}
        description={`The limits an Owner changed for this tenant are dropped. The ${names.presetName} count from the next request, and on a connected host within about a minute.`}
        cancelLabel="Cancel"
        confirmLabel="Reset"
        pendingLabel="Resetting..."
        destructive={false}
        confirmDisabled={false}
        mutation={reset}
        refusalActions={null}
        onConfirm={() => reset.mutate(undefined, { onSuccess: () => setResetting(false) })}
      />
    </Card>
  );
};

const PROFILES: Record<ProfileKey, { label: string; help: string; effect: string }> = {
  configured: {
    label: "Configured defaults",
    help: "What a Configured tenant runs under until its Owner changes a limit.",
    effect:
      "This changes the limit of every Configured tenant whose Owner did not change it, within about a minute. The others keep their own.",
  },
  free: {
    label: "Free preset",
    help: "What a Free tenant runs under, and the most its Owner may set.",
    effect:
      "This changes the limit of every Free tenant within about a minute. It is also the most a Free Owner may set.",
  },
  ceiling: {
    label: "Configured ceiling",
    help: "The most an Owner of a Configured tenant may set.",
    effect:
      "If you lower it, every Configured tenant above the new number runs at that number within about a minute, also where an Owner set a higher one.",
  },
};

const PROFILE_KEYS: ProfileKey[] = ["configured", "free", "ceiling"];

const DeploymentLimitsCard = ({
  tenantId,
  limits,
  isOperator,
}: {
  tenantId: string;
  limits: DeploymentLimits;
  isOperator: boolean;
}) => {
  const id = useId();
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const [shown, setShown] = useState<ProfileKey>("configured");
  const [editing, setEditing] = useState<string | null>(null);
  const deploymentKey = keys.deploymentLimits(tenantId);
  const change = useMutation({
    mutationFn: (patch: DeploymentLimitsPatch) => api.patchDeploymentLimits(patch),
    onSuccess: async (saved) => {
      await queryClient.cancelQueries({ queryKey: deploymentKey, exact: true });
      queryClient.setQueryData(deploymentKey, saved);
    },
  });
  const tierChange = useMutation({
    mutationFn: (defaultTier: NonNullable<DeploymentLimitsPatch["defaultTier"]>) => change.mutateAsync({ defaultTier }),
  });
  const { label, help, effect } = PROFILES[shown];
  const rows = rowsOf(limits[shown]);
  const ceiling = rowsOf(limits.ceiling);
  return (
    <Card className="max-w-4xl">
      <CardHeader>
        <CardTitle>Limits of this deployment</CardTitle>
        <CardDescription>What every tenant starts from, and the most an Owner may set.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {isOperator ? (
          <div className="grid max-w-sm gap-2">
            <Field
              id={`${id}-tier`}
              label="Default tier for new tenants"
              error={null}
              hint="Existing tenants keep their tier. Saves when you choose."
            >
              <NativeSelect
                id={`${id}-tier`}
                value={tierChange.isPending ? tierChange.variables : limits.defaultTier}
                onChange={(event) => tierChange.mutate(event.target.value === "Free" ? "Free" : "Configured")}
              >
                <option value="Configured">Configured</option>
                <option value="Free">Free</option>
              </NativeSelect>
            </Field>
            {tierChange.isError && <ProblemBlock error={tierChange.error} />}
          </div>
        ) : (
          <p className="text-sm">
            New tenants start on the {limits.defaultTier} tier, and existing tenants keep theirs. Only an operator
            changes these limits.
          </p>
        )}
        <div className="grid gap-2">
          <fieldset aria-label="Show the limits of" className="flex flex-wrap gap-1">
            {PROFILE_KEYS.map((key) => (
              <Button
                key={key}
                size="sm"
                variant={key === shown ? "secondary" : "ghost"}
                aria-pressed={key === shown}
                onClick={() => setShown(key)}
              >
                {key === shown && <CheckIcon aria-hidden />}
                {PROFILES[key].label}
              </Button>
            ))}
          </fieldset>
          <p className="text-sm text-muted-foreground">{help}</p>
        </div>
        <LimitsTable
          label={label}
          rows={rows.map((row) => ({ row, notes: [], most: undefined }))}
          onEdit={isOperator ? setEditing : null}
        />
      </CardContent>
      <LimitSheet
        row={rows.find(({ key }) => key === editing)}
        most={shown === "configured" ? ceiling.find(({ key }) => key === editing) : undefined}
        effect={effect}
        whose={label}
        onSave={(row) => change.mutateAsync({ [shown]: patchOf(limits[shown], row) })}
        onClose={() => setEditing(null)}
      />
    </Card>
  );
};

const Cards = ({
  tenantId,
  whoami,
  read,
  deployment,
}: {
  tenantId: string;
  whoami: Whoami;
  read: TenantLimits;
  deployment: DeploymentLimits;
}) => {
  const { tier } = whoami.tenant;
  return (
    <>
      {tier === "Unrecognised" && <ProblemCard wording={UNRECOGNISED_EDIT} />}
      {tier !== "Unrecognised" && read.limits !== undefined && (
        <TenantLimitsCard
          tenantId={tenantId}
          tier={tier}
          read={read}
          limits={read.limits}
          deployment={deployment}
          isOwner={whoami.principal.role === "Owner"}
        />
      )}
      <DeploymentLimitsCard tenantId={tenantId} limits={deployment} isOperator={whoami.operator === true} />
    </>
  );
};

export const LimitsSettings = ({ tenantId }: { tenantId: string }) => {
  const whoami = useWhoami(tenantId);
  const limits = useLimits(tenantId);
  const deployment = useDeploymentLimits(tenantId);
  const failed = [whoami, limits, deployment].find((read) => read.isError);
  if (failed !== undefined) return <ProblemBlock error={failed.error} onRetry={() => void failed.refetch()} />;
  if (whoami.data === undefined || limits.data === undefined || deployment.data === undefined)
    return <Skeleton aria-busy className="h-96 w-full max-w-4xl" />;
  return <Cards tenantId={tenantId} whoami={whoami.data} read={limits.data} deployment={deployment.data} />;
};
