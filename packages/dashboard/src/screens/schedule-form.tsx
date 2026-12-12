import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useId, useState } from "react";
import { toast } from "sonner";
import type { Persona, TriggerCreate } from "../api/port";
import { Field } from "../components/field";
import { ProblemBlock } from "../components/problem-block";
import { RepositoryPicker } from "../components/repository-picker";
import { Button } from "../components/ui/button";
import { Input, Textarea } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { useUnsavedGuard } from "../components/unsaved-guard";
import { useTenantApi } from "../context";
import { repositoryLabel } from "../fleet";
import { triggerKeys, useSessions } from "../queries";
import { htmlUrlOf, typedPathOf } from "../repository-picker";
import { cronPreview, localInputOf, type ScheduleTrigger, TIME_ZONES } from "../triggers";

type Target = "New" | "Session" | "Handover";

const isTarget = (value: string): value is Target => value === "New" || value === "Session" || value === "Handover";

const TARGET_HINTS: Record<Target, string> = {
  New: "Each run starts a new session on this repository.",
  Session: "The prompt joins the selected session's queue, behind any running turn.",
  Handover: "A new session receives this prompt and a link to the selected session's transcript.",
};

const CronPreview = ({ expression, timeZone, now }: { expression: string; timeZone: string; now: Date }) => {
  const preview = cronPreview(expression, timeZone, now);
  if (!preview.ok)
    return <p className="text-sm text-destructive">This cron expression has no runs: {preview.reason}</p>;
  return (
    <section className="grid gap-3 rounded-md bg-muted p-4" aria-label="Schedule preview">
      <div>
        <h2 className="text-sm font-medium">{preview.description}</h2>
        <p className="text-xs text-muted-foreground">Next runs in {timeZone}</p>
      </div>
      <ol className="grid gap-2 text-sm sm:grid-cols-3">
        {preview.runs.map((run) => (
          <li key={run.at} className="rounded-md border bg-card px-3 py-2">
            <time dateTime={run.at}>{run.text}</time>
          </li>
        ))}
      </ol>
    </section>
  );
};

export const ScheduleEditor = ({
  tenantId,
  trigger,
  personas,
  readOnly,
  initialName,
  onPickEvents,
}: {
  tenantId: string;
  trigger: ScheduleTrigger | null;
  personas: Persona[];
  readOnly: boolean;
  initialName: string;
  onPickEvents: (name: string) => void;
}) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const sessionList = useSessions(tenantId);
  const sessions = sessionList.data ?? [];
  const ids = {
    name: useId(),
    source: useId(),
    expression: useId(),
    timeZone: useId(),
    at: useId(),
    target: useId(),
    repository: useId(),
    session: useId(),
    persona: useId(),
    model: useId(),
    prompt: useId(),
  };
  const when = trigger?.source.when;
  const [now] = useState(() => new Date());
  const [name, setName] = useState(trigger?.name ?? initialName);
  const [repeating, setRepeating] = useState(when?.kind !== "At");
  const [expression, setExpression] = useState(when?.kind === "Cron" ? when.expression : "0 9 * * 1-5");
  const [timeZone, setTimeZone] = useState(
    when?.kind === "Cron" ? when.timeZone : Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
  const [at, setAt] = useState(when?.kind === "At" ? localInputOf(when.at) : "");
  const [target, setTarget] = useState<Target>(
    trigger?.sessionId !== undefined ? "Session" : trigger?.handover !== undefined ? "Handover" : "New",
  );
  const [repository, setRepository] = useState(trigger?.source.repository ?? "");
  const [picked, setSessionId] = useState(trigger?.sessionId ?? trigger?.handover?.sessionId ?? "");
  const [personaId, setPersonaId] = useState(trigger?.personaId ?? personas[0]?.personaId ?? "");
  const [model, setModel] = useState(trigger?.model ?? "");
  const [prompt, setPrompt] = useState(trigger?.prompt ?? "");
  const [dirty, setDirty] = useState(false);
  const guard = useUnsavedGuard(dirty);

  const sessionId = picked === "" ? (sessions[0]?.sessionId ?? "") : picked;
  const session = sessions.find((item) => item.sessionId === sessionId);
  const wakeUp = target === "Session";
  const draft: TriggerCreate = {
    name: name.trim(),
    source: {
      kind: "Schedule",
      when: repeating
        ? { kind: "Cron", expression: expression.trim(), timeZone }
        : { kind: "At", at: at === "" ? "" : new Date(at).toISOString() },
      ...(wakeUp ? {} : { repository }),
    },
    ...(target === "Session" ? { sessionId } : {}),
    ...(target === "Handover" ? { handover: { sessionId } } : {}),
    personaId: wakeUp ? (session?.personaId ?? "") : personaId,
    model: wakeUp ? (session?.model ?? "") : model.trim(),
    prompt,
  };
  const missing = [
    draft.name === "" ? "a name" : null,
    repeating && expression.trim() === "" ? "a cron expression" : null,
    !repeating && at === "" ? "a date and time" : null,
    !wakeUp && repository === "" ? "a repository" : null,
    target !== "New" && sessionId === "" ? "a session" : null,
    draft.personaId === "" ? "a persona" : null,
    draft.model === "" ? "a model" : null,
    prompt.trim() === "" ? "a prompt" : null,
  ].filter((item) => item !== null);

  const save = useMutation({
    mutationFn: () => (trigger === null ? api.createTrigger(draft) : api.updateTrigger(trigger.triggerId, draft)),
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

  return (
    <>
      <div className="grid max-w-4xl gap-6">
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Field id={ids.name} label="Name" error={null} hint="Unique in the tenant.">
            <Input
              id={ids.name}
              value={name}
              disabled={readOnly}
              onChange={(change) => edit(() => setName(change.target.value))}
            />
          </Field>
          <Field id={ids.source} label="Source" error={null} hint="Run a prompt at a time, without an event.">
            <NativeSelect
              id={ids.source}
              value="Schedule"
              disabled={readOnly || trigger !== null}
              onChange={() => onPickEvents(name)}
            >
              <option value="GitHub">GitHub or a connector</option>
              <option value="Schedule">Schedule</option>
            </NativeSelect>
          </Field>
        </div>

        <fieldset className="grid gap-4 rounded-lg border bg-card p-4">
          <legend className="px-1 text-sm font-medium">When to run</legend>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={repeating ? "default" : "outline"}
              aria-pressed={repeating}
              disabled={readOnly}
              onClick={() => edit(() => setRepeating(true))}
            >
              Repeating
            </Button>
            <Button
              type="button"
              variant={repeating ? "outline" : "default"}
              aria-pressed={!repeating}
              disabled={readOnly}
              onClick={() => edit(() => setRepeating(false))}
            >
              Once
            </Button>
          </div>
          {repeating ? (
            <>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <Field
                  id={ids.expression}
                  label="Cron expression"
                  error={null}
                  hint="Five fields: minute, hour, day of month, month and day of week."
                >
                  <Input
                    id={ids.expression}
                    className="font-mono"
                    value={expression}
                    disabled={readOnly}
                    onChange={(change) => edit(() => setExpression(change.target.value))}
                  />
                </Field>
                <Field id={ids.timeZone} label="Time zone" error={null} hint="Daylight saving changes are followed.">
                  <NativeSelect
                    id={ids.timeZone}
                    value={timeZone}
                    disabled={readOnly}
                    onChange={(change) => edit(() => setTimeZone(change.target.value))}
                  >
                    {TIME_ZONES.map((zone) => (
                      <option key={zone} value={zone}>
                        {zone}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              </div>
              <CronPreview expression={expression.trim()} timeZone={timeZone} now={now} />
            </>
          ) : (
            <Field
              id={ids.at}
              label="Date and time"
              error={null}
              hint={`Your time zone is ${Intl.DateTimeFormat().resolvedOptions().timeZone}. Runs once, then deletes itself. A past time runs immediately.`}
            >
              <Input
                id={ids.at}
                type="datetime-local"
                value={at}
                disabled={readOnly}
                onChange={(change) => edit(() => setAt(change.target.value))}
              />
            </Field>
          )}
        </fieldset>

        <fieldset className="grid gap-4">
          <legend className="mb-1 text-sm font-medium">What to run</legend>
          <Field id={ids.target} label="Target" error={null} hint={TARGET_HINTS[target]}>
            <NativeSelect
              id={ids.target}
              value={target}
              disabled={readOnly || trigger !== null}
              onChange={(change) => {
                const next = change.target.value;
                if (isTarget(next)) edit(() => setTarget(next));
              }}
            >
              <option value="New">Start a new session</option>
              <option value="Session">Send a turn to an existing session</option>
              <option value="Handover">Hand over from an existing session</option>
            </NativeSelect>
          </Field>
          {target !== "New" && (
            <Field
              id={ids.session}
              label={target === "Session" ? "Session to wake" : "Session to hand over from"}
              error={null}
              hint={sessions.length === 0 ? "No session yet. Start one under Sessions first." : null}
            >
              <NativeSelect
                id={ids.session}
                value={sessionId}
                disabled={readOnly}
                onChange={(change) => edit(() => setSessionId(change.target.value))}
              >
                {sessions.map((item) => (
                  <option key={item.sessionId} value={item.sessionId}>
                    {item.name === undefined ? item.sessionId : `${item.name} · ${item.sessionId}`}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          {!wakeUp &&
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
                error={null}
                hint={personas.length > 0 ? null : "No persona yet. Create one under Personas first."}
              >
                <NativeSelect
                  id={ids.persona}
                  value={personaId}
                  disabled={readOnly}
                  onChange={(change) => edit(() => setPersonaId(change.target.value))}
                >
                  {personas.map((persona) => (
                    <option key={persona.personaId} value={persona.personaId}>
                      {persona.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field id={ids.model} label="Model" error={null} hint="A model the persona's harness runs.">
                <Input
                  id={ids.model}
                  value={model}
                  disabled={readOnly}
                  onChange={(change) => edit(() => setModel(change.target.value))}
                />
              </Field>
            </div>
          )}
          <Field
            id={ids.prompt}
            label="Prompt"
            error={null}
            hint="Sent as written on every run. Event placeholders are not available."
          >
            <Textarea
              id={ids.prompt}
              className="min-h-32 font-mono text-[13px]"
              value={prompt}
              disabled={readOnly}
              onChange={(change) => edit(() => setPrompt(change.target.value))}
            />
          </Field>
        </fieldset>

        <div className="grid gap-3">
          {sessionList.isLoadingError && (
            <ProblemBlock error={sessionList.error} onRetry={() => void sessionList.refetch()} />
          )}
          {save.isError && <ProblemBlock error={save.error} />}
          {missing.length > 0 && dirty && (
            <p className="text-sm text-muted-foreground">
              {trigger === null ? "Create" : "Save"} needs {missing.join(", ")}.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex-1" />
            <Button variant="outline" asChild>
              <Link
                to={trigger === null ? "/t/$tenantId/triggers" : "/t/$tenantId/triggers/$triggerId"}
                params={{ tenantId, triggerId: trigger?.triggerId ?? "" }}
              >
                Cancel
              </Link>
            </Button>
            {!readOnly && (
              <Button disabled={save.isPending || missing.length > 0} onClick={() => save.mutate()}>
                {save.isPending ? "Saving..." : trigger === null ? "Create schedule" : "Save"}
              </Button>
            )}
          </div>
        </div>
      </div>
      {guard.dialog}
    </>
  );
};
