import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { CheckIcon, PlusIcon, XIcon } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { toast } from "sonner";
import {
  type Connector,
  failureOf,
  type PersonaSummary,
  type TriggerCreate,
  type TriggerEvent,
  type TriggerPatch,
  type TriggerSource,
  type TriggerTestResult,
} from "../api/port";
import { UNRECOGNISED_EDIT } from "../api/wording";
import { ConfirmDialog } from "../components/confirm-dialog";
import { Field } from "../components/field";
import { PageHeader } from "../components/page-header";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { RepositoryPicker } from "../components/repository-picker";
import { SESSION_TITLE_LIMIT } from "../components/session-title";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Skeleton } from "../components/ui/skeleton";
import { Textarea } from "../components/ui/textarea";
import { useUnsavedGuard } from "../components/unsaved-guard";
import { catalogOf } from "../connectors";
import { useTenantApi } from "../context";
import { repositoryLabel } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { cn } from "../lib";
import { triggerKeys, useConnectors, useOwner, usePersonas, useRepositories, useTrigger } from "../queries";
import { htmlUrlOf, typedPathOf } from "../repository-picker";
import {
  conditionLabel,
  isKnownSchedule,
  isSchedule,
  type KnownSchedule,
  type KnownTrigger,
  knownSchedule,
  knownTrigger,
  parsePayload,
  presetOf,
  presetsOf,
  promptFields,
  type SourceEvent,
  TRIGGER_EVENTS,
} from "../triggers";
import { MODEL_HINT, typedModel } from "../typed-model";
import { type ScheduleDraft, ScheduleFields, sameWhen, scheduleDraftOf, whenOf } from "./schedule-form";

export const OWNER_ONLY =
  "Only an Owner creates, changes or deletes a trigger. Anyone can test it on a sample payload.";

interface Value {
  key: number;
  text: string;
}

interface Row {
  key: number;
  custom: boolean;
  field: string;
  values: Value[];
}

let lastKey = 0;
const freshKey = (): number => {
  lastKey += 1;
  return lastKey;
};

const freshValue = (text: string): Value => ({ key: freshKey(), text });

type Picked = { kind: "GitHub"; event: TriggerEvent } | { kind: "Connector"; connectorId: string; event: string };

const SCHEDULE_TITLE = "A schedule has no event to fill a {{field}} from. Write the title in full.";
type EditedTrigger = KnownTrigger | KnownSchedule;

const pickedOf = (trigger: EditedTrigger | null): Picked => {
  if (trigger === null || trigger.source.kind === "Schedule") return { kind: "GitHub", event: "pull_request" };
  const { source } = trigger;
  if (source.kind === "GitHub") return { kind: "GitHub", event: source.event };
  return { kind: "Connector", connectorId: source.connectorId, event: source.event };
};

const rowsOf = (trigger: EditedTrigger | null): Row[] => {
  if (trigger === null || trigger.source.kind === "Schedule") return [];
  const { source } = trigger;
  return source.conditions.map((condition) => ({
    key: freshKey(),
    custom: presetOf(source, condition.field) === undefined,
    field: condition.field,
    values: condition.values.map(freshValue),
  }));
};

type RefusedField = "name" | "persona" | "model";

const FIELD_OF_CODE: Record<string, RefusedField> = {
  Conflict: "name",
  NotFound: "persona",
  ModelUnsupported: "model",
};

const refusedField = (error: Error | null): RefusedField | null => {
  if (error === null) return null;
  const failure = failureOf(error);
  return failure.kind === "Problem" ? (FIELD_OF_CODE[failure.problem.code] ?? null) : null;
};

const refusalText = (error: Error | null): string => {
  const failure = failureOf(error);
  return failure.kind === "Problem" ? `${failure.problem.detail} ${failure.problem.fix}` : "";
};

const ConditionRow = ({
  source,
  row,
  suggestions,
  readOnly,
  onChange,
  onRemove,
}: {
  source: SourceEvent;
  row: Row;
  suggestions: readonly string[];
  readOnly: boolean;
  onChange: (row: Row) => void;
  onRemove: () => void;
}) => {
  const listId = useId();
  const label = row.custom ? "Any field" : conditionLabel(source, row.field);
  return (
    <li className="grid gap-2 rounded-md border bg-card p-2 sm:grid-cols-[12rem_1fr_auto]">
      <div className="grid content-start gap-1" title={row.field}>
        <span className="text-sm font-medium">{label}</span>
        {row.custom ? (
          <Input
            aria-label="Field path"
            placeholder="pull_request.base.ref"
            className="font-mono text-base sm:text-xs"
            value={row.field}
            disabled={readOnly}
            onChange={(change) => onChange({ ...row, field: change.target.value })}
          />
        ) : (
          <span className="font-mono text-xs text-muted-foreground">{row.field}</span>
        )}
      </div>
      <div className="flex flex-wrap items-start gap-2">
        {row.values.map((value) => (
          <Input
            key={value.key}
            aria-label={`${label} value`}
            className="w-48 text-base sm:text-sm"
            list={listId}
            value={value.text}
            disabled={readOnly}
            onChange={(change) =>
              onChange({
                ...row,
                values: row.values.map((item) =>
                  item.key === value.key ? { key: item.key, text: change.target.value } : item,
                ),
              })
            }
          />
        ))}
        <datalist id={listId}>
          {suggestions.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
        {!readOnly && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onChange({ ...row, values: [...row.values, freshValue("")] })}
          >
            <PlusIcon aria-hidden />
            value
          </Button>
        )}
      </div>
      {!readOnly && (
        <Button variant="ghost" size="sm" aria-label={`Remove ${label}`} onClick={onRemove}>
          <XIcon aria-hidden />
        </Button>
      )}
    </li>
  );
};

const TestResult = ({ source, result }: { source: SourceEvent; result: TriggerTestResult }) => {
  const failing = result.conditions.filter((condition) => !condition.holds).length;
  return (
    <div className="grid gap-3" aria-live="polite">
      <p className="font-medium">
        {result.matched
          ? "Match. A delivery of this payload starts a session."
          : `No match. ${failing} of ${result.conditions.length} conditions ${failing === 1 ? "fails" : "fail"}.`}
      </p>
      <ul className="grid gap-1 text-sm">
        {result.conditions.map((condition) => (
          <li
            key={`${condition.field}=${condition.values.join(",")}`}
            className="grid grid-cols-[1.25rem_8rem_1fr] items-baseline gap-2 sm:grid-cols-[1.25rem_8rem_16rem_1fr]"
          >
            {condition.holds ? (
              <CheckIcon className="size-4 text-success" aria-label="holds" />
            ) : (
              <XIcon className="size-4 text-destructive" aria-label="fails" />
            )}
            <span className="font-medium">{conditionLabel(source, condition.field)}</span>
            <span className="hidden font-mono text-xs text-muted-foreground sm:inline">{condition.field}</span>
            <span className={cn(!condition.holds && "text-destructive")}>
              {condition.actual.length === 0 ? "This payload has no such field" : condition.actual.join(", ")}
              {!condition.holds && ` · wanted ${condition.values.join(" or ")}`}
            </span>
          </li>
        ))}
      </ul>
      {result.missingFields.map((field) => (
        <p key={field} className="text-sm font-semibold text-destructive">
          A start fails: the payload has no <code>{field}</code>.
        </p>
      ))}
      <div className="grid gap-1">
        <p className="text-sm font-medium">Prompt the session would get</p>
        <pre className="rounded-md border bg-muted p-3 text-xs whitespace-pre-wrap wrap-anywhere">{result.prompt}</pre>
      </div>
    </div>
  );
};

type TriggerDraft = Omit<TriggerCreate, "source"> & { source: TriggerSource };

const TestPanel = ({ tenantId, draft }: { tenantId: string; draft: TriggerDraft }) => {
  const api = useTenantApi(tenantId);
  const payloadId = useId();
  const [text, setText] = useState("");
  const parsed = text.trim() === "" ? null : parsePayload(text);
  const test = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.testTrigger({ kind: "Draft", trigger: draft, payload }),
  });
  return (
    <Card id="test">
      <CardHeader>
        <CardTitle>Test against a sample event</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Field
          id={payloadId}
          label="Webhook payload"
          error={parsed?.ok === false ? parsed.reason : null}
          hint={
            draft.source.kind === "GitHub"
              ? "Paste a payload from your repository's recent deliveries on GitHub, under Settings, Webhooks or GitHub Apps. A test starts nothing."
              : "Paste the body of a delivery the connector's service sends. A test starts nothing."
          }
        >
          <Textarea
            id={payloadId}
            className="min-h-40 font-mono text-xs"
            spellCheck={false}
            placeholder={'{ "action": "closed", "pull_request": { "merged": true } }'}
            value={text}
            onChange={(change) => {
              setText(change.target.value);
              test.reset();
            }}
          />
        </Field>
        <div>
          <Button
            variant="outline"
            disabled={parsed?.ok !== true || test.isPending}
            onClick={() => parsed?.ok === true && test.mutate(parsed.payload)}
          >
            {test.isPending ? "Testing..." : "Run test"}
          </Button>
        </div>
        {test.isError && <ProblemBlock error={test.error} />}
        {test.isSuccess && <TestResult source={draft.source} result={test.data} />}
      </CardContent>
    </Card>
  );
};

export const DeleteTriggerDialog = ({
  tenantId,
  trigger,
}: {
  tenantId: string;
  trigger: Pick<KnownTrigger, "triggerId" | "name">;
}) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const dialog = useHashDialog();
  const remove = useMutation({
    mutationFn: () => api.deleteTrigger(trigger.triggerId),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: triggerKeys.trigger(tenantId, trigger.triggerId) });
      void queryClient.invalidateQueries({ queryKey: triggerKeys.list(tenantId) });
      toast(`${trigger.name} deleted.`);
      void navigate({ to: "/t/$tenantId/triggers", params: { tenantId } });
    },
  });
  return (
    <ConfirmDialog
      open={dialog.isOpen("delete")}
      onClose={dialog.close}
      title={`Delete ${trigger.name}?`}
      description="The trigger stops starting sessions. The sessions it started stay."
      cancelLabel="Cancel"
      confirmLabel="Delete trigger"
      pendingLabel="Deleting..."
      destructive
      confirmDisabled={false}
      mutation={remove}
      refusalActions={null}
      onConfirm={() => remove.mutate()}
    />
  );
};

const TriggerEditor = ({
  tenantId,
  trigger,
  personas,
  connectors,
  repositories,
  readOnly,
}: {
  tenantId: string;
  trigger: EditedTrigger | null;
  personas: PersonaSummary[];
  connectors: Connector[];
  repositories: string[];
  readOnly: boolean;
}) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const dialog = useHashDialog();
  const ids = {
    name: useId(),
    source: useId(),
    event: useId(),
    repository: useId(),
    persona: useId(),
    model: useId(),
    title: useId(),
    prompt: useId(),
  };
  const prompt = useRef<HTMLTextAreaElement>(null);
  const stored = trigger !== null && isKnownSchedule(trigger) ? trigger : null;
  const [name, setName] = useState(trigger?.name ?? "");
  const [picked, setPicked] = useState<Picked>(() => pickedOf(trigger));
  const [scheduling, setScheduling] = useState(stored !== null);
  const [schedule, setSchedule] = useState<ScheduleDraft>(() => scheduleDraftOf(stored));
  const [now] = useState(() => new Date());
  const [repository, setRepository] = useState(
    trigger?.source.kind === "Connector" || trigger?.source.kind === "Schedule"
      ? (trigger.source.repository ?? "")
      : "",
  );
  const [rows, setRows] = useState<Row[]>(() => rowsOf(trigger));
  const personasFor = (source: Picked): PersonaSummary[] =>
    source.kind === "GitHub" ? personas : personas.filter((item) => item.connectorIds.includes(source.connectorId));
  const [personaId, setPersonaId] = useState(trigger?.personaId ?? personas[0]?.personaId ?? "");
  const untargeted = trigger?.sessionId === undefined;
  const [model, setModel] = useState(trigger?.model ?? "");
  const modelRequired = trigger?.model !== undefined;
  const namedHint = modelRequired ? "Every session this trigger starts runs the model named here." : MODEL_HINT;
  const modelHint = untargeted ? namedHint : "Each turn runs the model its session has when the trigger fires.";
  const [title, setTitle] = useState(trigger?.sessionTitle ?? "");
  const titleRequired = trigger?.sessionTitle !== undefined;
  const [promptText, setPromptText] = useState(trigger?.prompt ?? "");
  const [dirty, setDirty] = useState(false);
  const guard = useUnsavedGuard(dirty);

  const choices = scheduling ? personas : personasFor(picked);
  const wakeUp = scheduling && schedule.target === "Session";
  const when = scheduling ? whenOf(schedule, stored?.source.when) : null;
  const conditions = rows.map((row) => ({
    field: row.field.trim(),
    values: row.values.map((value) => value.text.trim()).filter((value) => value !== ""),
  }));
  const startsSession = scheduling ? !wakeUp : untargeted;
  const titleError = scheduling && title.includes("{{") ? SCHEDULE_TITLE : null;
  const common = {
    name: name.trim(),
    personaId: wakeUp ? (schedule.session?.personaId ?? "") : personaId,
    model: wakeUp ? schedule.session?.model : typedModel(model),
    prompt: promptText,
    ...(startsSession && title.trim() !== "" && { sessionTitle: title.trim() }),
  };
  const eventDraft: TriggerDraft = {
    ...common,
    source:
      picked.kind === "GitHub"
        ? { ...picked, conditions }
        : { ...picked, conditions, ...(repository === "" ? {} : { repository }) },
  };
  const sessionId = schedule.session?.sessionId ?? "";
  const scheduleSource = when === null ? null : { kind: "Schedule" as const, when, ...(wakeUp ? {} : { repository }) };
  const draft: TriggerCreate | null = !scheduling
    ? eventDraft
    : scheduleSource === null
      ? null
      : {
          ...common,
          source: scheduleSource,
          ...(schedule.target === "Session" ? { sessionId } : {}),
          ...(schedule.target === "Handover" ? { handover: { sessionId } } : {}),
        };
  const missing = [
    common.name === "" ? "a name" : null,
    !scheduling &&
    eventDraft.source.conditions.some((condition) => condition.field === "" || condition.values.length === 0)
      ? "a field and a value in every condition"
      : null,
    scheduling && schedule.repeating && schedule.expression.trim() === "" ? "a cron expression" : null,
    scheduling && when === null ? "a date and time" : null,
    (scheduling ? !wakeUp : picked.kind === "Connector" && untargeted) && repository === "" ? "a repository" : null,
    scheduling && schedule.target !== "New" && sessionId === "" ? "a session" : null,
    common.personaId === "" ? "a persona" : null,
    modelRequired && common.model === undefined ? "a model" : null,
    startsSession && titleRequired && title.trim() === "" ? "a session title" : null,
    startsSession && titleError !== null ? "a session title without {{fields}}" : null,
    promptText.trim() === "" ? "a prompt" : null,
  ].filter((item) => item !== null);
  const sourceChanged =
    stored === null ||
    scheduleSource === null ||
    !sameWhen(stored.source.when, scheduleSource.when) ||
    (stored.source.repository ?? "") !== repository;

  const save = useMutation({
    mutationFn: ({ source, ...fields }: TriggerCreate) => {
      if (trigger === null) return api.createTrigger({ source, ...fields });
      const patch: TriggerPatch = { ...common, ...(sourceChanged ? { source } : {}) };
      return api.updateTrigger(trigger.triggerId, patch);
    },
    onSuccess: (saved) => {
      guard.release();
      queryClient.setQueryData(triggerKeys.trigger(tenantId, saved.triggerId), saved);
      void queryClient.invalidateQueries({ queryKey: triggerKeys.list(tenantId) });
      toast(trigger === null ? `${saved.name} created.` : `${saved.name} saved.`);
      void navigate({ to: "/t/$tenantId/triggers/$triggerId", params: { tenantId, triggerId: saved.triggerId } });
    },
  });
  const edit = (apply: () => void) => {
    apply();
    setDirty(true);
    save.reset();
  };
  const addRow = (field: string, custom: boolean) =>
    edit(() => setRows((current) => [...current, { key: freshKey(), custom, field, values: [freshValue("")] }]));
  const insertField = (field: string) => {
    const area = prompt.current;
    const at = area?.selectionStart ?? promptText.length;
    const end = area?.selectionEnd ?? at;
    edit(() => setPromptText(`${promptText.slice(0, at)}{{${field}}}${promptText.slice(end)}`));
    area?.focus();
  };
  const refused = refusedField(save.error);
  const placed = wakeUp && refused !== "name" ? null : refused;
  const refusal = (field: RefusedField): string | null => (placed === field ? refusalText(save.error) : null);
  const fields = scheduling ? [] : [...new Set(promptFields(picked))];
  const connector =
    picked.kind === "Connector" ? connectors.find((item) => item.connectorId === picked.connectorId) : undefined;
  const sources = connectors.filter(
    (item) => catalogOf(item).length > 0 || (picked.kind === "Connector" && item.connectorId === picked.connectorId),
  );
  const events =
    picked.kind === "GitHub"
      ? TRIGGER_EVENTS
      : [...new Set([...(connector === undefined ? [] : catalogOf(connector)), picked.event])].filter(
          (item) => item !== "",
        );
  const pickSource = (value: string) => {
    if (value === "Schedule") {
      edit(() => setScheduling(true));
      return;
    }
    if (scheduling && value === (picked.kind === "GitHub" ? "GitHub" : picked.connectorId)) {
      edit(() => setScheduling(false));
      return;
    }
    const next = connectors.find((item) => item.connectorId === value);
    edit(() => {
      setScheduling(false);
      const source: Picked =
        next === undefined
          ? { kind: "GitHub", event: "pull_request" }
          : { kind: "Connector", connectorId: next.connectorId, event: catalogOf(next)[0] ?? "" };
      setRows([]);
      setPicked(source);
      if (source.kind === "Connector") setPersonaId(personasFor(source)[0]?.personaId ?? "");
    });
  };
  const pickEvent = (value: string) => {
    if (picked.kind === "Connector") {
      edit(() => setPicked({ ...picked, event: value }));
      return;
    }
    const next = TRIGGER_EVENTS.find((item) => item === value);
    if (next !== undefined) edit(() => setPicked({ kind: "GitHub", event: next }));
  };
  const unused = presetsOf(picked).filter((item) => !rows.some((row) => !row.custom && row.field === item.field));

  return (
    <>
      {readOnly && <p className="mb-4 text-sm text-muted-foreground">{OWNER_ONLY}</p>}
      <div className="grid max-w-4xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Trigger</CardTitle>
          </CardHeader>
          <CardContent className="grid items-start gap-4 sm:grid-cols-3">
            <Field
              id={ids.name}
              label="Name"
              error={refusal("name")}
              hint="Unique in the tenant, such as agent-review."
            >
              <Input
                id={ids.name}
                className="text-base sm:text-sm"
                value={name}
                disabled={readOnly}
                onChange={(change) => edit(() => setName(change.target.value))}
              />
            </Field>
            <Field id={ids.source} label="Source" error={null} hint={null}>
              <NativeSelect
                id={ids.source}
                value={scheduling ? "Schedule" : picked.kind === "GitHub" ? "GitHub" : picked.connectorId}
                disabled={readOnly || trigger?.source.kind === "Schedule"}
                onChange={(change) => pickSource(change.target.value)}
              >
                <option value="GitHub">GitHub</option>
                {sources.map((item) => (
                  <option key={item.connectorId} value={item.connectorId}>
                    {item.name}
                  </option>
                ))}
                {(trigger === null || trigger.source.kind === "Schedule") && <option value="Schedule">Schedule</option>}
                {picked.kind === "Connector" && connector === undefined && (
                  <option value={picked.connectorId}>{picked.connectorId}</option>
                )}
              </NativeSelect>
            </Field>
            {!scheduling && (
              <Field
                id={ids.event}
                label="Event"
                error={null}
                hint={
                  picked.kind === "GitHub"
                    ? "The GitHub webhook event to listen to."
                    : "An event from the connector's catalog, shown under Connectors."
                }
              >
                <NativeSelect
                  id={ids.event}
                  value={picked.event}
                  disabled={readOnly}
                  onChange={(change) => pickEvent(change.target.value)}
                >
                  {events.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            )}
          </CardContent>
        </Card>

        {scheduling ? (
          <ScheduleFields
            tenantId={tenantId}
            draft={schedule}
            now={now}
            readOnly={readOnly}
            targetLocked={trigger !== null}
            onChange={(next) => edit(() => setSchedule(next))}
          />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>When all of these hold</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2">
              {rows.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No condition: every {picked.event} event starts a session.
                </p>
              )}
              <ul className="grid gap-2">
                {rows.map((row) => (
                  <ConditionRow
                    key={row.key}
                    source={picked}
                    row={row}
                    readOnly={readOnly}
                    suggestions={
                      row.field === "repository.full_name"
                        ? repositories
                        : (presetOf(picked, row.field)?.suggestions ?? [])
                    }
                    onChange={(next) =>
                      edit(() => setRows((current) => current.map((item) => (item.key === row.key ? next : item))))
                    }
                    onRemove={() => edit(() => setRows((current) => current.filter((item) => item.key !== row.key)))}
                  />
                ))}
              </ul>
              {!readOnly && (
                <div>
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
                      <PlusIcon aria-hidden />
                      Add condition
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      {unused.map((item) => (
                        <DropdownMenuItem key={item.field} title={item.field} onClick={() => addRow(item.field, false)}>
                          {item.label}
                          <span className="ml-auto font-mono text-xs text-muted-foreground">{item.field}</span>
                        </DropdownMenuItem>
                      ))}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => addRow("", true)}>Any field…</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                A condition holds when the payload's value at its field equals one of its values. A field that crosses a
                list, such as pull_request.labels.name, holds when any element matches.
              </p>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>{scheduling ? "What to run" : "Start a session"}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            {(scheduling ? !wakeUp : picked.kind === "Connector" && untargeted) &&
              (readOnly ? (
                <Field id={ids.repository} label="Repository" error={null} hint={null}>
                  <Input id={ids.repository} value={repositoryLabel(repository)} disabled />
                </Field>
              ) : (
                <RepositoryPicker
                  tenantId={tenantId}
                  id={ids.repository}
                  selected={typedPathOf(repository)}
                  acceptsTyped
                  nextFocusId={ids.persona}
                  onPick={(choice) => edit(() => setRepository(htmlUrlOf(choice)))}
                />
              ))}
            {!wakeUp && (
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <Field
                  id={ids.persona}
                  label="Persona"
                  error={refusal("persona")}
                  hint={
                    choices.length > 0
                      ? null
                      : picked.kind === "GitHub"
                        ? "No persona yet. Create one under Personas first."
                        : "No persona has this connector. Add it to one under Personas first."
                  }
                >
                  <NativeSelect
                    id={ids.persona}
                    value={personaId}
                    disabled={readOnly}
                    onChange={(change) => edit(() => setPersonaId(change.target.value))}
                  >
                    {choices.map((persona) => (
                      <option key={persona.personaId} value={persona.personaId}>
                        {persona.name}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Field
                  id={ids.model}
                  label={modelRequired ? "Model" : "Model (optional)"}
                  error={refusal("model")}
                  hint={modelHint}
                >
                  <Input
                    id={ids.model}
                    className="text-base sm:text-sm"
                    value={model}
                    disabled={readOnly}
                    onChange={(change) => edit(() => setModel(change.target.value))}
                  />
                </Field>
              </div>
            )}
            {startsSession && (
              <Field
                id={ids.title}
                label={titleRequired ? "Session title" : "Session title (optional)"}
                error={titleError}
                hint={
                  titleRequired
                    ? "What every session this trigger starts is called. You can change it, but not remove it."
                    : scheduling
                      ? "What every run is called. Without one, the first line of the prompt shows."
                      : "What each session is called, such as Review {{pull_request.title}}. Without one, or when the event lacks a field, the first line of the prompt shows."
                }
              >
                <Input
                  id={ids.title}
                  className="text-base sm:text-sm"
                  value={title}
                  maxLength={SESSION_TITLE_LIMIT}
                  disabled={readOnly}
                  onChange={(change) => edit(() => setTitle(change.target.value))}
                />
              </Field>
            )}
            <Field
              id={ids.prompt}
              label="Prompt"
              error={null}
              hint={
                scheduling
                  ? "Sent as written on every run. Event placeholders are not available."
                  : "Each {{field}} is filled from the event. A start whose event lacks one is refused."
              }
            >
              <Textarea
                ref={prompt}
                id={ids.prompt}
                className="min-h-32 font-mono text-[13px]"
                value={promptText}
                disabled={readOnly}
                onChange={(change) => edit(() => setPromptText(change.target.value))}
              />
            </Field>
            {!readOnly && fields.length > 0 && (
              <div>
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
                    Insert field
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {fields.map((field) => (
                      <DropdownMenuItem key={field} className="font-mono text-xs" onClick={() => insertField(field)}>
                        {field}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="grid gap-3">
          {save.isError && placed === null && <ProblemBlock error={save.error} />}
          {missing.length > 0 && dirty && (
            <p className="text-sm text-muted-foreground">
              {trigger === null ? "Create" : "Save"} needs {missing.join(", ")}.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {trigger !== null && !readOnly && (
              <Button variant="destructive" render={<Link to="." hash="delete" />}>
                Delete trigger
              </Button>
            )}
            <div className="flex-1" />
            <Button
              variant="outline"
              render={
                <Link
                  to={trigger === null ? "/t/$tenantId/triggers" : "/t/$tenantId/triggers/$triggerId"}
                  params={{ tenantId, triggerId: trigger?.triggerId ?? "" }}
                />
              }
            >
              Cancel
            </Button>
            {!scheduling && (
              <Button variant="outline" render={<Link to="." hash="test" />}>
                Test
              </Button>
            )}
            {!readOnly && (
              <Button
                disabled={save.isPending || draft === null || missing.length > 0}
                onClick={() => draft !== null && save.mutate(draft)}
              >
                {save.isPending ? "Saving..." : trigger === null ? "Create" : "Save"}
              </Button>
            )}
          </div>
        </div>
        {!scheduling && dialog.isOpen("test") && <TestPanel tenantId={tenantId} draft={eventDraft} />}
      </div>
      {trigger !== null && !readOnly && <DeleteTriggerDialog tenantId={tenantId} trigger={trigger} />}
      {guard.dialog}
    </>
  );
};

const FormSkeleton = () => (
  <div className="grid max-w-4xl gap-6" aria-busy>
    <Card>
      <CardHeader>
        <Skeleton className="h-6 w-20" />
      </CardHeader>
      <CardContent className="grid items-start gap-4 sm:grid-cols-3">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <Skeleton className="h-6 w-40" />
      </CardHeader>
      <CardContent className="grid gap-2">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <Skeleton className="h-6 w-32" />
      </CardHeader>
      <CardContent className="grid gap-4">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-32 w-full" />
      </CardContent>
    </Card>
  </div>
);

const TriggerFrame = ({ tenantId, title, children }: { tenantId: string; title: string; children: ReactNode }) => (
  <>
    <PageHeader
      title={title}
      crumb={
        <Link to="/t/$tenantId/triggers" params={{ tenantId }} className="hover:underline">
          Triggers /
        </Link>
      }
    />
    {children}
  </>
);

const TriggerPage = ({
  tenantId,
  title,
  trigger,
}: {
  tenantId: string;
  title: string;
  trigger: EditedTrigger | null;
}) => {
  const owner = useOwner(tenantId);
  const personas = usePersonas(tenantId);
  const connectors = useConnectors(tenantId);
  const repositories = useRepositories(tenantId);
  const body = (): ReactNode => {
    if (personas.isError) return <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />;
    if (personas.isPending || connectors.isPending) return <FormSkeleton />;
    return (
      <>
        {connectors.isError && (
          <ProblemCard
            className="mb-4"
            wording={{
              title: "Connectors did not load",
              detail: "The Source offers GitHub only.",
              fix: "Retry, or check the connectors under Connectors.",
            }}
            onRetry={() => void connectors.refetch()}
          />
        )}
        {repositories.isError && (
          <ProblemCard
            className="mb-4"
            wording={{
              title: "Repositories did not load",
              detail: "The Repository condition offers no repositories to pick, so type owner/name instead.",
              fix: "Retry, or check the GitHub connection under Connections.",
            }}
            onRetry={() => void repositories.refetch()}
          />
        )}
        <TriggerEditor
          key={`${trigger?.triggerId ?? "new"}-${trigger?.updatedAt ?? 0}`}
          tenantId={tenantId}
          trigger={trigger}
          personas={personas.data}
          connectors={connectors.data ?? []}
          repositories={(repositories.data ?? []).map((repository) => `${repository.owner}/${repository.name}`)}
          readOnly={!owner}
        />
      </>
    );
  };
  return (
    <TriggerFrame tenantId={tenantId} title={trigger?.name ?? title}>
      {body()}
    </TriggerFrame>
  );
};

export const NewTriggerScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/triggers/new" });
  return <TriggerPage tenantId={tenantId} title="New trigger" trigger={null} />;
};

export const EditTriggerScreen = () => {
  const { tenantId, triggerId } = useParams({ from: "/t/$tenantId/triggers/$triggerId/edit" });
  const trigger = useTrigger(tenantId, triggerId);
  if (trigger.isError) {
    return (
      <TriggerFrame tenantId={tenantId} title="Trigger">
        <ProblemBlock error={trigger.error} onRetry={() => void trigger.refetch()} />
      </TriggerFrame>
    );
  }
  if (trigger.isPending) {
    return (
      <TriggerFrame tenantId={tenantId} title="Trigger">
        <FormSkeleton />
      </TriggerFrame>
    );
  }
  const known = isSchedule(trigger.data) ? knownSchedule(trigger.data) : knownTrigger(trigger.data);
  if (known === null) {
    return (
      <TriggerFrame tenantId={tenantId} title={trigger.data.name}>
        <ProblemCard wording={UNRECOGNISED_EDIT} />
      </TriggerFrame>
    );
  }
  return <TriggerPage tenantId={tenantId} title="Trigger" trigger={known} />;
};
