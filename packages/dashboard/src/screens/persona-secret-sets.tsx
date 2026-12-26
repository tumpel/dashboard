import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PencilIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import type { HarnessCatalogEntry, KnownPersona, SecretSet } from "../api/port";
import { HARNESS_LABELS } from "../catalog";
import { ProblemBlock } from "../components/problem-block";
import { SecretSetLink } from "../components/references";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Checkbox } from "../components/ui/checkbox";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "../components/ui/sheet";
import { useTenantApi } from "../context";
import { isLoginFile, knownKeys } from "../credentials";
import { expiryDate } from "../fleet";
import { accountsOf, contentsOf, setsReplacedBy } from "../persona-account";
import { keys } from "../queries";

export const RunsOn = ({
  entry,
  secretSets,
  nameOf = (secretSet) => secretSet.name,
}: {
  entry: HarnessCatalogEntry;
  secretSets: SecretSet[];
  nameOf?: (secretSet: SecretSet) => ReactNode;
}) => {
  const accounts = accountsOf(entry, secretSets);
  const now = Date.now();
  if (accounts.length === 0) {
    const names = secretSets
      .flatMap(knownKeys)
      .filter((key) => !isLoginFile(key))
      .map((key) => key.name);
    return (
      <div className="grid gap-1">
        <p className="font-medium">No account that {HARNESS_LABELS[entry.harness]} knows</p>
        {names.length > 0 && (
          <p className="text-muted-foreground wrap-anywhere">Sessions still get {names.join(", ")}.</p>
        )}
      </div>
    );
  }
  return (
    <div className="grid gap-2">
      {accounts.map((account) => (
        <div key={account.label} className="grid justify-items-start gap-1">
          <p className="text-base font-medium">{account.label}</p>
          <p className="text-muted-foreground">from {nameOf(account.secretSet)}</p>
          {account.expiresAt !== null && Date.parse(account.expiresAt) <= now && (
            <Badge variant="destructive">Expired {expiryDate(account.expiresAt)}</Badge>
          )}
        </div>
      ))}
      {accounts.length > 1 && <p className="text-muted-foreground">The session's model decides which one.</p>}
    </div>
  );
};

export const SecretSetChoices = ({
  secretSets,
  chosenIds,
  keepsOne,
  onChange,
}: {
  secretSets: SecretSet[];
  chosenIds: string[];
  keepsOne: boolean;
  onChange: (secretSetIds: string[]) => void;
}) => {
  const id = useId();
  const [firstIds] = useState(chosenIds);
  const chosenFirst = [...secretSets].sort(
    (left, right) => Number(firstIds.includes(right.secretSetId)) - Number(firstIds.includes(left.secretSetId)),
  );
  const chosen = secretSets.filter((set) => chosenIds.includes(set.secretSetId));
  return (
    <div className="grid gap-1">
      {chosenFirst.map((set) => {
        const checked = chosenIds.includes(set.secretSetId);
        const last = keepsOne && checked && chosenIds.length === 1;
        const replaced = checked ? [] : setsReplacedBy(set, chosen);
        const inputId = `${id}-${set.secretSetId}`;
        return (
          <label
            key={set.secretSetId}
            htmlFor={inputId}
            className="-mx-2 flex min-h-11 items-start gap-3 rounded-md px-2 py-2 text-sm hover:bg-muted"
          >
            <Checkbox
              id={inputId}
              className="mt-0.5"
              checked={checked}
              disabled={last}
              onCheckedChange={() => {
                const dropped = [set, ...replaced].map((each) => each.secretSetId);
                const kept = chosenIds.filter((each) => !dropped.includes(each));
                onChange(checked ? kept : [...kept, set.secretSetId]);
              }}
            />
            <span className="grid min-w-0 gap-0.5">
              <span className="font-medium wrap-anywhere">{set.name}</span>
              <span className="text-xs text-muted-foreground">{contentsOf(set)}</span>
              {last && (
                <span className="text-xs text-muted-foreground">
                  A persona needs a secret set. Pick another one first.
                </span>
              )}
              {replaced.length > 0 && (
                <span className="text-xs wrap-anywhere">
                  Replaces {replaced.map((other) => other.name).join(" and ")}
                </span>
              )}
            </span>
          </label>
        );
      })}
    </div>
  );
};

export const useSecretSetsSave = (tenantId: string, personaId: string) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const personaKey = keys.persona(tenantId, personaId);
  const mutationKey = [...personaKey, "secretSets"];
  return useMutation({
    mutationKey,
    scope: { id: mutationKey.join("/") },
    mutationFn: (secretSetIds: string[]) => api.patchPersona(personaId, { secretSetIds }),
    onSuccess: ({ secretSetId, secretSetIds }) => {
      queryClient.setQueryData<KnownPersona>(
        personaKey,
        (stored) => stored && { ...stored, secretSetId, secretSetIds },
      );
      void queryClient.invalidateQueries({ queryKey: keys.personas(tenantId) });
    },
  });
};

export type SecretSetsSave = ReturnType<typeof useSecretSetsSave>;

export const PersonaSecretSetsCard = ({
  tenantId,
  persona,
  entry,
  secretSets,
  save,
}: {
  tenantId: string;
  persona: KnownPersona;
  entry: HarnessCatalogEntry | undefined;
  secretSets: SecretSet[];
  save: SecretSetsSave;
}) => {
  const [editing, setEditing] = useState(false);
  const chosenIds = save.isPending ? save.variables : persona.secretSetIds;
  const chosen = secretSets.filter((set) => chosenIds.includes(set.secretSetId));
  const refusal = save.isError && <ProblemBlock error={save.error} onRetry={() => save.mutate(save.variables)} />;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Runs on</CardTitle>
        <CardAction>
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
            <PencilIcon aria-hidden /> Edit
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-4">
        {entry !== undefined && (
          <RunsOn
            entry={entry}
            secretSets={chosen}
            nameOf={(set) => <SecretSetLink tenantId={tenantId} secretSet={set} />}
          />
        )}
        <div className="grid gap-1">
          <h3 className="text-muted-foreground">Secret sets</h3>
          <ul className="grid gap-1">
            {chosen.map((set) => (
              <li key={set.secretSetId}>
                <SecretSetLink tenantId={tenantId} secretSet={set} />
              </li>
            ))}
          </ul>
        </div>
        {!editing && refusal}
      </CardContent>
      <Sheet
        open={editing}
        onOpenChange={(open) => {
          setEditing(open);
          if (save.isError) save.reset();
        }}
      >
        <SheetContent className="overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="text-[17px] font-semibold">Runs on</SheetTitle>
            <SheetDescription>Each change saves at once. Sessions use it from their next turn.</SheetDescription>
          </SheetHeader>
          {entry !== undefined && <RunsOn entry={entry} secretSets={chosen} />}
          <fieldset>
            <legend className="mb-1 font-medium">Secret sets</legend>
            <SecretSetChoices
              secretSets={secretSets}
              chosenIds={chosenIds}
              keepsOne
              onChange={(ids) => save.mutate(ids)}
            />
          </fieldset>
          {refusal}
        </SheetContent>
      </Sheet>
    </Card>
  );
};
