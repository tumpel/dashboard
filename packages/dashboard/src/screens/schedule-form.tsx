import { useId } from "react";
import type { Session } from "../api/port";
import { Field } from "../components/field";
import { ProblemBlock } from "../components/problem-block";
import { SessionListPagination } from "../components/session-list-pagination";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { formatTime, offsetIsosOf, toLocalInput } from "../fleet";
import { useSessions } from "../queries";
import { cronPreview, type KnownSchedule, TIME_ZONES } from "../triggers";

export type Target = "New" | "Session" | "Handover";

const isTarget = (value: string): value is Target => value === "New" || value === "Session" || value === "Handover";

const TARGET_HINTS: Record<Target, string> = {
  New: "Each run starts a new session on this repository.",
  Session: "The prompt joins the selected session's queue, behind any running turn.",
  Handover: "A new session receives this prompt and a link to the selected session's transcript.",
};

export interface ScheduleDraft {
  repeating: boolean;
  expression: string;
  timeZone: string;
  at: string;
  offset: number | null;
  target: Target;
  session: Pick<Session, "sessionId" | "personaId" | "model"> | null;
}

const MINUTE = 60_000;

const storedOffset = (at: string): number | null => {
  const index = offsetIsosOf(toLocalInput(at)).findIndex(
    (candidate) => Math.floor(Date.parse(candidate) / MINUTE) === Math.floor(Date.parse(at) / MINUTE),
  );
  return index === -1 ? null : index;
};

export const scheduleDraftOf = (trigger: KnownSchedule | null): ScheduleDraft => {
  const when = trigger?.source.when;
  return {
    repeating: when?.kind !== "At",
    expression: when?.kind === "Cron" ? when.expression : "0 9 * * 1-5",
    timeZone: when?.kind === "Cron" ? when.timeZone : Intl.DateTimeFormat().resolvedOptions().timeZone,
    at: when?.kind === "At" ? toLocalInput(when.at) : "",
    offset: when?.kind === "At" ? storedOffset(when.at) : null,
    target: trigger?.sessionId !== undefined ? "Session" : trigger?.handover !== undefined ? "Handover" : "New",
    session:
      trigger === null
        ? null
        : {
            sessionId: trigger.sessionId ?? trigger.handover?.sessionId ?? "",
            personaId: trigger.personaId,
            model: trigger.model,
          },
  };
};

export type When = KnownSchedule["source"]["when"];

export const whenOf = (draft: ScheduleDraft, stored: When | undefined): When | null => {
  if (draft.repeating) return { kind: "Cron", expression: draft.expression.trim(), timeZone: draft.timeZone };
  if (draft.at === "") return null;
  const offsets = offsetIsosOf(draft.at);
  const offset = offsets.length === 1 ? 0 : draft.offset;
  if (offset === null) return null;
  if (stored?.kind === "At" && draft.at === toLocalInput(stored.at) && offset === storedOffset(stored.at))
    return stored;
  const at = offsets[offset];
  return at === undefined ? null : { kind: "At", at };
};

export const sameWhen = (left: When, right: When): boolean => {
  if (left.kind === "Cron" && right.kind === "Cron") {
    return left.expression.trim() === right.expression.trim() && left.timeZone === right.timeZone;
  }
  return left.kind === "At" && right.kind === "At" && Date.parse(left.at) === Date.parse(right.at);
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

const SessionPicker = ({
  tenantId,
  target,
  session,
  disabled,
  onPick,
}: {
  tenantId: string;
  target: Exclude<Target, "New">;
  session: ScheduleDraft["session"];
  disabled: boolean;
  onPick: (session: ScheduleDraft["session"]) => void;
}) => {
  const id = useId();
  const sessions = useSessions(tenantId);
  const listed: Session[] = sessions.data ?? [];
  return (
    <div className="grid gap-2">
      <Field
        id={id}
        label={target === "Session" ? "Session to wake" : "Session to hand over from"}
        error={null}
        hint={listed.length === 0 ? "No session yet. Start one under Sessions first." : null}
      >
        <NativeSelect
          id={id}
          value={session?.sessionId ?? ""}
          disabled={disabled}
          onChange={(event) => onPick(listed.find((item) => item.sessionId === event.target.value) ?? null)}
        >
          {session === null && <option value="">Pick a session</option>}
          {listed.map((item) => (
            <option key={item.sessionId} value={item.sessionId}>
              {item.name === undefined ? item.sessionId : `${item.name} · ${item.sessionId}`}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {sessions.isLoadingError && <ProblemBlock error={sessions.error} onRetry={() => void sessions.refetch()} />}
      <SessionListPagination sessions={sessions} />
    </div>
  );
};

export const ScheduleFields = ({
  tenantId,
  draft,
  now,
  readOnly,
  targetLocked,
  onChange,
}: {
  tenantId: string;
  draft: ScheduleDraft;
  now: Date;
  readOnly: boolean;
  targetLocked: boolean;
  onChange: (draft: ScheduleDraft) => void;
}) => {
  const ids = {
    expression: useId(),
    timeZone: useId(),
    at: useId(),
    offset: useId(),
    target: useId(),
  };
  const offsets = draft.repeating || draft.at === "" ? [] : offsetIsosOf(draft.at);
  const change = (fields: Partial<ScheduleDraft>) => onChange({ ...draft, ...fields });
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>When to run</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={draft.repeating ? "default" : "outline"}
              aria-pressed={draft.repeating}
              disabled={readOnly}
              onClick={() => change({ repeating: true })}
            >
              Repeating
            </Button>
            <Button
              type="button"
              variant={draft.repeating ? "outline" : "default"}
              aria-pressed={!draft.repeating}
              disabled={readOnly}
              onClick={() => change({ repeating: false })}
            >
              Once
            </Button>
          </div>
          {draft.repeating ? (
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
                    className="font-mono text-base sm:text-sm"
                    value={draft.expression}
                    disabled={readOnly}
                    onChange={(event) => change({ expression: event.target.value })}
                  />
                </Field>
                <Field id={ids.timeZone} label="Time zone" error={null} hint="Daylight saving changes are followed.">
                  <NativeSelect
                    id={ids.timeZone}
                    value={draft.timeZone}
                    disabled={readOnly}
                    onChange={(event) => change({ timeZone: event.target.value })}
                  >
                    {TIME_ZONES.map((zone) => (
                      <option key={zone} value={zone}>
                        {zone}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              </div>
              <CronPreview expression={draft.expression.trim()} timeZone={draft.timeZone} now={now} />
            </>
          ) : (
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <Field
                id={ids.at}
                label="Date and time"
                error={
                  draft.at !== "" && offsets.length === 0
                    ? "This time does not exist in your time zone. Pick another."
                    : null
                }
                hint={`Your time zone is ${Intl.DateTimeFormat().resolvedOptions().timeZone}. Runs once, then deletes itself. A past time runs immediately.`}
              >
                <Input
                  id={ids.at}
                  type="datetime-local"
                  className="text-base sm:text-sm"
                  value={draft.at}
                  disabled={readOnly}
                  onChange={(event) => change({ at: event.target.value, offset: null })}
                />
              </Field>
              {offsets.length > 1 && (
                <Field
                  id={ids.offset}
                  label="Offset"
                  error={null}
                  hint="This time happens twice as the clocks go back. Pick which one."
                >
                  <NativeSelect
                    id={ids.offset}
                    value={draft.offset === null ? "" : String(draft.offset)}
                    disabled={readOnly}
                    onChange={(event) => change({ offset: Number(event.target.value) })}
                  >
                    {draft.offset === null && <option value="">Pick one</option>}
                    {offsets.map((at, index) => (
                      <option key={at} value={String(index)}>
                        {formatTime(Date.parse(at))}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              )}
            </div>
          )}
        </CardContent>
      </Card>
      <Field id={ids.target} label="Target" error={null} hint={TARGET_HINTS[draft.target]}>
        <NativeSelect
          id={ids.target}
          value={draft.target}
          disabled={readOnly || targetLocked}
          onChange={(event) => {
            const next = event.target.value;
            if (isTarget(next)) change({ target: next });
          }}
        >
          <option value="New">Start a new session</option>
          <option value="Session">Send a turn to an existing session</option>
          <option value="Handover">Hand over from an existing session</option>
        </NativeSelect>
      </Field>
      {draft.target !== "New" && (
        <SessionPicker
          tenantId={tenantId}
          target={draft.target}
          session={draft.session}
          disabled={readOnly || targetLocked}
          onPick={(session) => change({ session })}
        />
      )}
    </>
  );
};
