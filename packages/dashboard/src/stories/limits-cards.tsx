import { PencilIcon } from "lucide-react";
import { useId, useState } from "react";
import { ConfirmDialog } from "../components/confirm-dialog";
import { Field } from "../components/field";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "../components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import {
  DEPLOYMENT_LIMITS,
  type DeploymentLimits,
  type LimitSignal,
  type LimitsProfile,
  type ProfileKey,
  type RateKey,
  type UsageLimit,
} from "./limits-fixtures";
import { count, SignalList } from "./limits-notice";

interface LimitRow {
  key: string;
  title: string;
  counts: string;
  units: string[];
  soft: number[];
  hard: number[];
}

const RATE_ROWS: { key: RateKey; title: string; counts: string }[] = [
  { key: "writes", title: "Writes", counts: "Requests that change something, per session, CLI or sign-in" },
  { key: "reads", title: "Reads", counts: "Requests that only read, per session, CLI or sign-in" },
  {
    key: "webhookDeliveries",
    title: "Webhook deliveries",
    counts: "Events a service such as GitHub sends, per service",
  },
  { key: "hostFrames", title: "Host messages", counts: "Session output and reports, per host" },
];

const USAGE_TITLES: Record<UsageLimit["measure"], string> = {
  Requests: "Requests",
  RowsWritten: "Rows written",
  RowsRead: "Rows read",
};

const rowsOf = (profile: LimitsProfile): LimitRow[] => [
  ...RATE_ROWS.map(({ key, title, counts }) => {
    const { soft, hard } = profile[key];
    return {
      key,
      title,
      counts,
      units: ["a minute", "at once"],
      soft: [soft.perMinute, soft.burst],
      hard: [hard.perMinute, hard.burst],
    };
  }),
  ...profile.usage.map(({ measure, window, soft, limit }) => ({
    key: `${measure}-${window}`,
    title: USAGE_TITLES[measure],
    counts: measure === "Requests" ? "The whole tenant" : "Database rows, the whole tenant",
    units: [window === "Hour" ? "an hour" : "a day"],
    soft: [soft],
    hard: [limit],
  })),
];

const withRow = (profile: LimitsProfile, row: LimitRow): LimitsProfile => {
  const [softFirst = 0, softBurst = 0] = row.soft;
  const [hardFirst = 0, hardBurst = 0] = row.hard;
  const rate = RATE_ROWS.find(({ key }) => key === row.key);
  if (rate !== undefined) {
    const soft = { perMinute: softFirst, burst: softBurst };
    const hard = { perMinute: hardFirst, burst: hardBurst };
    return { ...profile, [rate.key]: { soft, hard } };
  }
  return {
    ...profile,
    usage: profile.usage.map((limit) =>
      `${limit.measure}-${limit.window}` === row.key ? { ...limit, soft: softFirst, limit: hardFirst } : limit,
    ),
  };
};

const valueText = (values: number[], units: string[]): string =>
  values.map((value, index) => `${count(value)} ${units[index]}`).join(", ");

const sameValues = (row: LimitRow, other: LimitRow): boolean =>
  String([row.soft, row.hard]) === String([other.soft, other.hard]);

type Side = "soft" | "hard";

const SIDES: { side: Side; title: string; effect: string }[] = [
  { side: "soft", title: "Soft", effect: "Passing it leaves a notice and refuses nothing." },
  { side: "hard", title: "Hard", effect: "Past it, Tumpel refuses until there is room again." },
];

const LimitsTable = ({
  rows,
  defaults,
  onEdit,
}: {
  rows: LimitRow[];
  defaults: LimitRow[];
  onEdit: ((row: LimitRow) => void) | null;
}) => (
  <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Limit</TableHead>
          <TableHead>Soft</TableHead>
          <TableHead>Hard</TableHead>
          {onEdit !== null && <TableHead className="text-right">Actions</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const standard = defaults.find(({ key }) => key === row.key);
          return (
            <TableRow key={row.key}>
              <TableCell data-mobile="primary" className="whitespace-normal">
                <span className="grid gap-0.5">
                  <span className="font-medium">{row.title}</span>
                  <span className="text-xs font-normal text-muted-foreground">{row.counts}</span>
                  {standard !== undefined && !sameValues(row, standard) && (
                    <span className="text-xs">
                      Default:{" "}
                      {SIDES.filter(({ side }) => String(row[side]) !== String(standard[side]))
                        .map(({ side }) => `${side} ${valueText(standard[side], standard.units)}`)
                        .join("; ")}
                    </span>
                  )}
                </span>
              </TableCell>
              <TableCell data-label="Soft" className="tabular-nums">
                {valueText(row.soft, row.units)}
              </TableCell>
              <TableCell data-label="Hard" className="tabular-nums">
                {valueText(row.hard, row.units)}
              </TableCell>
              {onEdit !== null && (
                <TableCell data-mobile="action" className="text-right">
                  <Button variant="secondary" size="sm" aria-label={`Edit ${row.title}`} onClick={() => onEdit(row)}>
                    <PencilIcon aria-hidden /> Edit
                  </Button>
                </TableCell>
              )}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  </div>
);

const UNIT_LABELS: Record<string, string> = {
  "a minute": "A minute",
  "at once": "At once",
  "an hour": "An hour",
  "a day": "A day",
};

const LimitForm = ({
  row,
  highest,
  whose,
  effect,
  onSave,
  onClose,
}: {
  row: LimitRow;
  highest: LimitRow | undefined;
  whose: string;
  effect: string;
  onSave: (row: LimitRow) => void;
  onClose: () => void;
}) => {
  const id = useId();
  const [drafts, setDrafts] = useState({ soft: row.soft.map(String), hard: row.hard.map(String) });
  const numberAt = (side: Side, index: number): number => Number(drafts[side][index]);
  const errorAt = (side: Side, index: number): string | null => {
    const text = drafts[side][index] ?? "";
    const max = highest?.[side][index];
    if (!/^[1-9]\d*$/.test(text)) return "Enter a whole number of 1 or more.";
    if (max !== undefined && Number(text) > max) return `Enter ${count(max)} or less.`;
    if (side === "soft" && Number(text) > numberAt("hard", index)) {
      return `Enter ${count(numberAt("hard", index))} or less, or raise the hard number too.`;
    }
    return null;
  };
  const invalid = SIDES.some(({ side }) => row.units.some((_, index) => errorAt(side, index) !== null));
  const [tried, setTried] = useState(false);
  const save = () => {
    setTried(true);
    if (invalid) return;
    onSave({ ...row, soft: drafts.soft.map(Number), hard: drafts.hard.map(Number) });
    onClose();
  };
  return (
    <>
      <SheetHeader>
        <SheetTitle className="text-[17px] font-semibold">
          {row.title} for {whose}
        </SheetTitle>
        <SheetDescription>{row.counts}.</SheetDescription>
      </SheetHeader>
      <div className="grid gap-6">
        {SIDES.map(({ side, title, effect: sideEffect }) => (
          <fieldset key={side} className="grid gap-3">
            <legend className="font-semibold">{title}</legend>
            <p className="text-sm text-muted-foreground">{sideEffect}</p>
            <div className="grid grid-cols-2 items-start gap-4">
              {row.units.map((unit, index) => {
                const fieldId = `${id}-${side}-${index}`;
                const error = errorAt(side, index);
                const max = highest?.[side][index];
                return (
                  <Field
                    key={unit}
                    id={fieldId}
                    label={UNIT_LABELS[unit] ?? unit}
                    error={error}
                    hint={max === undefined ? null : `At most ${count(max)}`}
                  >
                    <Input
                      id={fieldId}
                      inputMode="numeric"
                      aria-invalid={error !== null}
                      aria-describedby={error === null ? undefined : `${fieldId}-error`}
                      value={drafts[side][index]}
                      onChange={(event) => {
                        const next = [...drafts[side]];
                        next[index] = event.target.value;
                        setDrafts({ ...drafts, [side]: next });
                      }}
                    />
                  </Field>
                );
              })}
            </div>
          </fieldset>
        ))}
        <p className="text-sm text-muted-foreground">
          Find out why a client passed a limit before you raise it. Then raise it in small steps.
        </p>
      </div>
      <SheetFooter className="mt-0">
        <p className="text-sm">{effect}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={save}>Save</Button>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
        {tried && invalid && (
          <p role="alert" className="text-sm text-destructive">
            Nothing saved. Correct the marked numbers first.
          </p>
        )}
      </SheetFooter>
    </>
  );
};

const LimitSheet = ({
  row,
  onClose,
  ...form
}: Omit<Parameters<typeof LimitForm>[0], "row"> & { row: LimitRow | undefined }) => (
  <Sheet open={row !== undefined} onOpenChange={(next) => !next && onClose()}>
    <SheetContent className="overflow-y-auto sm:max-w-md">
      {row !== undefined && <LimitForm key={row.key} row={row} onClose={onClose} {...form} />}
    </SheetContent>
  </Sheet>
);

export const TenantLimitsCard = ({
  initial,
  signals,
  isOwner,
  editing: initiallyEditing,
}: {
  initial: LimitsProfile;
  signals: LimitSignal[];
  isOwner: boolean;
  editing?: string;
}) => {
  const [profile, setProfile] = useState(initial);
  const [editing, setEditing] = useState(initiallyEditing);
  const [resetting, setResetting] = useState(false);
  const rows = rowsOf(profile);
  const defaults = rowsOf(DEPLOYMENT_LIMITS.configured);
  const changed = rows.some((row) => defaults.some((other) => other.key === row.key && !sameValues(row, other)));
  return (
    <Card id="limits" className="max-w-3xl scroll-mt-16">
      <CardHeader>
        <CardTitle>Limits</CardTitle>
        <CardDescription>
          Passing a soft limit leaves a notice. Past a hard limit, Tumpel refuses. "At once" is what a client may send
          after a quiet time. "A minute" is what it may keep sending.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!isOwner && <p className="text-sm text-muted-foreground">Only an Owner changes these limits.</p>}
        <LimitsTable rows={rows} defaults={defaults} onEdit={isOwner ? (row) => setEditing(row.key) : null} />
        {isOwner && changed && (
          <Button variant="outline" size="sm" className="justify-self-start" onClick={() => setResetting(true)}>
            Reset to the defaults
          </Button>
        )}
        <section id="passed-limits" className="grid scroll-mt-16 gap-2">
          <h3 className="font-semibold">Passed soft limits</h3>
          <SignalList signals={signals} />
        </section>
      </CardContent>
      <LimitSheet
        row={rows.find(({ key }) => key === editing)}
        highest={rowsOf(DEPLOYMENT_LIMITS.ceiling).find(({ key }) => key === editing)}
        effect="Counts from the next request."
        whose="this tenant"
        onSave={(row) => setProfile(withRow(profile, row))}
        onClose={() => setEditing(undefined)}
      />
      <ConfirmDialog
        open={resetting}
        onClose={() => setResetting(false)}
        title="Reset every limit to the default?"
        description="The limits you changed for this tenant are dropped. The defaults count from the next request."
        cancelLabel="Cancel"
        confirmLabel="Reset"
        pendingLabel="Resetting..."
        destructive={false}
        confirmDisabled={false}
        mutation={null}
        refusalActions={null}
        onConfirm={() => {
          setProfile(DEPLOYMENT_LIMITS.configured);
          setResetting(false);
        }}
      />
    </Card>
  );
};

const PROFILES: { key: ProfileKey; label: string; whose: string; help: string; effect: string }[] = [
  {
    key: "configured",
    label: "Configured",
    whose: "Configured tenants",
    help: "What a Configured tenant runs under where its Owner changed nothing.",
    effect: "Reaches every Configured tenant without its own value within a minute.",
  },
  {
    key: "free",
    label: "Free",
    whose: "Free tenants",
    help: "What a Free tenant runs under. Its Owner may set less, never more.",
    effect: "Reaches every Free tenant within a minute.",
  },
  {
    key: "ceiling",
    label: "Highest allowed",
    whose: "any tenant, at most",
    help: "The most an Owner of a Configured tenant may set.",
    effect: "A tenant above a lower number runs at that number within a minute.",
  },
];

export const DeploymentLimitsCard = ({
  initial,
  isOperator,
  profile: initialProfile = "configured",
  editing: initiallyEditing,
}: {
  initial: DeploymentLimits;
  isOperator: boolean;
  profile?: ProfileKey;
  editing?: string;
}) => {
  const id = useId();
  const [limits, setLimits] = useState(initial);
  const [shown, setShown] = useState(initialProfile);
  const [editing, setEditing] = useState(initiallyEditing);
  const profile = PROFILES.find(({ key }) => key === shown);
  if (profile === undefined) throw new Error(`No limits profile ${shown}; add it to PROFILES.`);
  const rows = rowsOf(limits[shown]);
  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>Limits of this deployment</CardTitle>
        <CardDescription>What every tenant starts from, and the most an Owner may set.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {isOperator ? (
          <div className="max-w-xs">
            <Field id={`${id}-tier`} label="A new tenant is" error={null} hint="Saves when you choose.">
              <NativeSelect
                id={`${id}-tier`}
                value={limits.defaultTier}
                onChange={(event) =>
                  setLimits({ ...limits, defaultTier: event.target.value === "Free" ? "Free" : "Configured" })
                }
              >
                <option value="Configured">Configured</option>
                <option value="Free">Free</option>
              </NativeSelect>
            </Field>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Only an operator changes these limits. A new tenant is {limits.defaultTier}.
          </p>
        )}
        <div className="grid gap-2">
          <fieldset aria-label="Show the limits of" className="flex flex-wrap gap-1">
            {PROFILES.map(({ key, label }) => (
              <Button
                key={key}
                size="sm"
                variant={key === shown ? "secondary" : "ghost"}
                aria-pressed={key === shown}
                onClick={() => setShown(key)}
              >
                {label}
              </Button>
            ))}
          </fieldset>
          <p className="text-sm text-muted-foreground">{profile.help}</p>
        </div>
        <LimitsTable rows={rows} defaults={[]} onEdit={isOperator ? (row) => setEditing(row.key) : null} />
      </CardContent>
      <LimitSheet
        row={rows.find(({ key }) => key === editing)}
        highest={shown === "configured" ? rowsOf(limits.ceiling).find(({ key }) => key === editing) : undefined}
        effect={profile.effect}
        whose={profile.whose}
        onSave={(row) => setLimits({ ...limits, [shown]: withRow(limits[shown], row) })}
        onClose={() => setEditing(undefined)}
      />
    </Card>
  );
};
