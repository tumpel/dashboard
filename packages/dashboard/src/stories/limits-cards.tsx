import { CheckIcon, PencilIcon } from "lucide-react";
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
  type Tier,
  type UsageLimit,
} from "./limits-fixtures";
import { capitalised, count, SignalList } from "./limits-notice";

interface LimitRow {
  key: string;
  title: string;
  counts: string;
  units: string[];
  soft: number[];
  hard: number[];
}

const RATE_ROWS: { key: RateKey; title: string; counts: string }[] = [
  { key: "writes", title: "Writes", counts: "Requests that change something, per session, sign-in or CLI" },
  { key: "reads", title: "Reads", counts: "Requests that only read, per session, sign-in or CLI" },
  {
    key: "webhookDeliveries",
    title: "Webhook deliveries",
    counts: "Events a service such as GitHub sends, per service",
  },
  {
    key: "hostFrames",
    title: "Host messages",
    counts: "What a host sends to Tumpel, such as session output and status reports, per host",
  },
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
      units: ["per minute", "at once"],
      soft: [soft.perMinute, soft.burst],
      hard: [hard.perMinute, hard.burst],
    };
  }),
  ...profile.usage.map(({ measure, window, soft, limit }) => ({
    key: `${measure}-${window}`,
    title: USAGE_TITLES[measure],
    counts: measure === "Requests" ? "The whole tenant together" : "Database rows, the whole tenant together",
    units: [`per ${window.toLowerCase()}`],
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

type Side = "soft" | "hard";

const sameSide = (row: LimitRow, other: LimitRow, side: Side): boolean => String(row[side]) === String(other[side]);

const loweredTo = (row: LimitRow, most: LimitRow): LimitRow => {
  const lower = (side: Side): number[] => row[side].map((value, index) => Math.min(value, most[side][index] ?? value));
  return { ...row, soft: lower("soft"), hard: lower("hard") };
};

const rowFor = (rows: LimitRow[], key: string): LimitRow => {
  const row = rows.find((other) => other.key === key);
  if (row === undefined) throw new Error(`No limit ${key} in this profile; add it to the fixture.`);
  return row;
};

const SIDES: { side: Side; title: string; effect: string }[] = [
  { side: "soft", title: "Soft", effect: "Passing it leaves a warning and refuses nothing." },
  { side: "hard", title: "Hard", effect: "Past it, Tumpel refuses until there is room again." },
];

const sideValues = (row: LimitRow, other: LimitRow): string =>
  SIDES.filter(({ side }) => !sameSide(row, other, side))
    .map(({ side }) => `${side} ${valueText(row[side], row.units)}`)
    .join("; ");

interface TierLimits {
  preset: ProfileKey;
  presetName: string;
  most: ProfileKey;
  mostName: string;
}

const TIERS: Record<Tier, TierLimits> = {
  Configured: {
    preset: "configured",
    presetName: "Configured defaults",
    most: "ceiling",
    mostName: "Configured ceiling",
  },
  Free: { preset: "free", presetName: "Free preset", most: "free", mostName: "Free preset" },
};

interface ShownLimit {
  row: LimitRow;
  notes: string[];
  most: LimitRow | null;
}

const LimitsTable = ({ rows, onEdit }: { rows: ShownLimit[]; onEdit: ((row: LimitRow) => void) | null }) => (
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
            {SIDES.map(({ side, title }) => (
              <TableCell key={side} data-label={title} className="tabular-nums">
                <span className="grid gap-0.5 max-sm:text-right">
                  {valueText(row[side], row.units)}
                  {most !== null && (
                    <span className="text-xs text-muted-foreground">
                      {sameSide(row, most, side) ? "The maximum" : `At most ${valueText(most[side], most.units)}`}
                    </span>
                  )}
                </span>
              </TableCell>
            ))}
            {onEdit !== null && (
              <TableCell data-mobile="action" className="text-right">
                <Button variant="secondary" size="sm" aria-label={`Edit ${row.title}`} onClick={() => onEdit(row)}>
                  <PencilIcon aria-hidden /> Edit
                </Button>
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </div>
);

const LimitForm = ({
  row,
  most,
  whose,
  effect,
  onSave,
  onClose,
}: {
  row: LimitRow;
  most: LimitRow | null;
  whose: string;
  effect: string;
  onSave: (row: LimitRow) => void;
  onClose: () => void;
}) => {
  const id = useId();
  const [drafts, setDrafts] = useState({ soft: row.soft.map(String), hard: row.hard.map(String) });
  const [tried, setTried] = useState(false);
  const fields = SIDES.flatMap(({ side }) =>
    row.units.map((unit, index) => {
      const text = drafts[side][index] ?? "";
      const max = most?.[side][index];
      const hard = Number(drafts.hard[index]);
      const problem = (): string | null => {
        if (!/^[1-9]\d*$/.test(text)) return "Enter a whole number of 1 or more.";
        if (max !== undefined && Number(text) > max) return `Enter ${count(max)} or less.`;
        if (side === "soft" && Number(text) > hard)
          return `Enter ${count(hard)} or less, or raise the hard number too.`;
        return null;
      };
      return { id: `${id}-${side}-${index}`, side, index, unit, text, max, problem: problem() };
    }),
  );
  const save = () => {
    const wrong = fields.find(({ problem }) => problem !== null);
    if (wrong !== undefined) {
      setTried(true);
      document.getElementById(wrong.id)?.focus();
      return;
    }
    onSave({ ...row, soft: drafts.soft.map(Number), hard: drafts.hard.map(Number) });
    onClose();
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
        {SIDES.map(({ side, title, effect: sideEffect }) => (
          <fieldset key={side} className="grid gap-3">
            <legend className="font-semibold">{title}</legend>
            <p className="text-sm text-muted-foreground">{sideEffect}</p>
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
                      hint={field.max === undefined ? "No maximum" : `At most ${count(field.max)}`}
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
        <p className="text-sm">{effect}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={save}>Save</Button>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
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

const whereFrom = (tier: Tier, isOwner: boolean, changed: boolean): string => {
  const { presetName, mostName } = TIERS[tier];
  const source = `This tenant is on the ${tier} tier. Its limits are the ${presetName}${
    changed ? ", except where an Owner changed them" : ""
  }.`;
  if (!isOwner) return `${source} Only an Owner changes them.`;
  if (presetName === mostName) return `${source} The ${mostName} is also the most you may set.`;
  return `${source} You may set each one up to the ${mostName}.`;
};

export const TenantLimitsCard = ({
  tier,
  initial,
  signals,
  isOwner,
  editing: initiallyEditing,
}: {
  tier: Tier;
  initial: LimitsProfile;
  signals: LimitSignal[];
  isOwner: boolean;
  editing?: string;
}) => {
  const [profile, setProfile] = useState(initial);
  const [editing, setEditing] = useState(initiallyEditing);
  const [resetting, setResetting] = useState(false);
  const { preset, presetName, most, mostName } = TIERS[tier];
  const defaults = rowsOf(DEPLOYMENT_LIMITS[preset]);
  const highest = rowsOf(DEPLOYMENT_LIMITS[most]);
  const rows = rowsOf(profile).map((wanted) => {
    const standard = rowFor(defaults, wanted.key);
    const max = rowFor(highest, wanted.key);
    const row = loweredTo(wanted, max);
    const lowered = sideValues(wanted, row);
    const original = sideValues(standard, row);
    const notes = [
      ...(lowered === "" ? [] : [`An Owner set ${lowered}. The ${mostName} lowers it.`]),
      ...(original === "" ? [] : [`${capitalised(presetName)}: ${original}`]),
    ];
    return { row, notes, max, showsMost: isOwner && (preset !== most || notes.length > 0) };
  });
  const changed = rows.some(({ notes }) => notes.length > 0);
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
        <p className="text-sm">{whereFrom(tier, isOwner, changed)}</p>
        <LimitsTable
          rows={rows.map(({ row, notes, max, showsMost }) => ({ row, notes, most: showsMost ? max : null }))}
          onEdit={isOwner ? (row) => setEditing(row.key) : null}
        />
        {isOwner && changed && (
          <Button variant="outline" size="sm" className="justify-self-start" onClick={() => setResetting(true)}>
            Reset to the {presetName}
          </Button>
        )}
        <section className="grid gap-2">
          <h3 className="font-semibold">Soft-limit warnings</h3>
          <SignalList signals={signals} />
        </section>
      </CardContent>
      <LimitSheet
        row={edited?.row}
        most={edited?.max ?? null}
        effect={
          editing === "hostFrames"
            ? "A connected host picks up the change within about a minute."
            : "The change counts from the next request."
        }
        whose="this tenant"
        onSave={(row) => setProfile(withRow(profile, row))}
        onClose={() => setEditing(undefined)}
      />
      <ConfirmDialog
        open={resetting}
        onClose={() => setResetting(false)}
        title={`Reset every limit to the ${presetName}?`}
        description={`The limits an Owner changed for this tenant are dropped. The ${presetName} count from the next request, and on a connected host within about a minute.`}
        cancelLabel="Cancel"
        confirmLabel="Reset"
        pendingLabel="Resetting..."
        destructive={false}
        confirmDisabled={false}
        mutation={null}
        refusalActions={null}
        onConfirm={() => {
          setProfile(DEPLOYMENT_LIMITS[preset]);
          setResetting(false);
        }}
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

const HIGHEST_RATE = 5000;

const highestStorable = (row: LimitRow): LimitRow | null => {
  if (row.units.length === 1) return null;
  const highest = row.units.map(() => HIGHEST_RATE);
  return { ...row, soft: highest, hard: highest };
};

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
  const { label, help, effect } = PROFILES[shown];
  const rows = rowsOf(limits[shown]);
  const edited = rows.find(({ key }) => key === editing);
  const most = (row: LimitRow): LimitRow | null =>
    shown === "configured" ? rowFor(rowsOf(limits.ceiling), row.key) : highestStorable(row);
  return (
    <Card className="max-w-4xl">
      <CardHeader>
        <CardTitle>Limits of this deployment</CardTitle>
        <CardDescription>What every tenant starts from, and the most an Owner may set.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {isOperator ? (
          <div className="max-w-sm">
            <Field
              id={`${id}-tier`}
              label="Default tier for new tenants"
              error={null}
              hint="Existing tenants keep their tier. Saves when you choose."
            >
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
          rows={rows.map((row) => ({ row, notes: [], most: null }))}
          onEdit={isOperator ? (row) => setEditing(row.key) : null}
        />
      </CardContent>
      <LimitSheet
        row={edited}
        most={edited === undefined ? null : most(edited)}
        effect={effect}
        whose={label}
        onSave={(row) => setLimits({ ...limits, [shown]: withRow(limits[shown], row) })}
        onClose={() => setEditing(undefined)}
      />
    </Card>
  );
};
