import { type ReactNode, useId, useState } from "react";
import { Field } from "../components/field";
import { PageHeader } from "../components/page-header";
import { Button } from "../components/ui/button";
import { Input, Textarea } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";

export const ScheduleDesignFrame = ({ children }: { children: ReactNode }) => (
  <div className="min-h-dvh bg-background">
    <main className="p-4 pb-24 sm:p-6">{children}</main>
  </div>
);

type Target = "New" | "Session" | "Handover";

const isTarget = (value: string): value is Target => value === "New" || value === "Session" || value === "Handover";

const targetText = (target: Target): string => {
  if (target === "Session") return "The prompt joins the selected session's queue, behind any running turn.";
  if (target === "Handover") {
    return "A new session receives this prompt and a link to the selected session's transcript.";
  }
  return "Each run starts a new session on this repository.";
};

export const ScheduleTriggerFormDesign = ({
  initialWhen = "Cron",
  initialTarget = "New",
}: {
  initialWhen?: "Cron" | "At";
  initialTarget?: Target;
}) => {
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
  const [when, setWhen] = useState(initialWhen);
  const [target, setTarget] = useState(initialTarget);
  return (
    <ScheduleDesignFrame>
      <PageHeader title="New trigger" crumb={<span className="text-muted-foreground">Triggers /</span>} />
      <div className="grid max-w-4xl gap-6">
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Field id={ids.name} label="Name" error={null} hint="Unique in the tenant.">
            <Input id={ids.name} defaultValue="weekday-wake-up" />
          </Field>
          <Field id={ids.source} label="Source" error={null} hint="Run a prompt at a time, without an event.">
            <NativeSelect id={ids.source} defaultValue="Schedule">
              <option value="GitHub">GitHub</option>
              <option value="Schedule">Schedule</option>
            </NativeSelect>
          </Field>
        </div>

        <fieldset className="grid gap-4 rounded-lg border bg-card p-4">
          <legend className="px-1 text-sm font-medium">When to run</legend>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={when === "Cron" ? "default" : "outline"}
              aria-pressed={when === "Cron"}
              onClick={() => setWhen("Cron")}
            >
              Repeating
            </Button>
            <Button
              type="button"
              variant={when === "At" ? "default" : "outline"}
              aria-pressed={when === "At"}
              onClick={() => setWhen("At")}
            >
              Once
            </Button>
          </div>
          {when === "Cron" ? (
            <>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <Field
                  id={ids.expression}
                  label="Cron expression"
                  error={null}
                  hint="Five fields: minute, hour, day of month, month and day of week."
                >
                  <Input id={ids.expression} className="font-mono" defaultValue="0 9 * * 1-5" />
                </Field>
                <Field id={ids.timeZone} label="Time zone" error={null} hint="Daylight saving changes are followed.">
                  <NativeSelect id={ids.timeZone} defaultValue="Europe/Amsterdam">
                    <option value="Europe/Amsterdam">Europe/Amsterdam</option>
                    <option value="UTC">UTC</option>
                    <option value="America/New_York">America/New_York</option>
                  </NativeSelect>
                </Field>
              </div>
              <section className="grid gap-3 rounded-md bg-muted p-4" aria-label="Schedule preview">
                <div>
                  <h2 className="text-sm font-medium">At 09:00, Monday through Friday</h2>
                  <p className="text-xs text-muted-foreground">Next runs in Europe/Amsterdam</p>
                </div>
                <ol className="grid gap-2 text-sm sm:grid-cols-3">
                  <li className="rounded-md border bg-card px-3 py-2">
                    <time dateTime="2026-12-09T09:00:00+01:00">Wed 9 Dec, 09:00</time>
                  </li>
                  <li className="rounded-md border bg-card px-3 py-2">
                    <time dateTime="2026-12-10T09:00:00+01:00">Thu 10 Dec, 09:00</time>
                  </li>
                  <li className="rounded-md border bg-card px-3 py-2">
                    <time dateTime="2026-12-11T09:00:00+01:00">Fri 11 Dec, 09:00</time>
                  </li>
                </ol>
              </section>
            </>
          ) : (
            <Field
              id={ids.at}
              label="Date and time"
              error={null}
              hint="Your time zone is Europe/Amsterdam. Runs once, then deletes itself. A past time runs immediately."
            >
              <Input id={ids.at} type="datetime-local" defaultValue="2026-12-09T07:00" />
            </Field>
          )}
        </fieldset>

        <fieldset className="grid gap-4">
          <legend className="mb-1 text-sm font-medium">What to run</legend>
          <Field id={ids.target} label="Target" error={null} hint={targetText(target)}>
            <NativeSelect
              id={ids.target}
              value={target}
              onChange={(change) => {
                if (isTarget(change.target.value)) setTarget(change.target.value);
              }}
            >
              <option value="New">Start a new session</option>
              <option value="Session">Send a turn to an existing session</option>
              <option value="Handover">Hand over from an existing session</option>
            </NativeSelect>
          </Field>
          {target === "New" && (
            <Field id={ids.repository} label="Repository" error={null} hint="The repository each new session opens.">
              <Input id={ids.repository} defaultValue="owner/repo-name" />
            </Field>
          )}
          {target !== "New" && (
            <Field
              id={ids.session}
              label={target === "Session" ? "Session to wake" : "Session to hand over from"}
              error={null}
              hint={target === "Session" ? "Only a session that is not deleted can receive a turn." : null}
            >
              <NativeSelect id={ids.session} defaultValue="ses_release">
                <option value="ses_release">release-follow-up · ses_release</option>
                <option value="ses_foreman">weekly-foreman · ses_foreman</option>
              </NativeSelect>
            </Field>
          )}
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Field id={ids.persona} label="Persona" error={null} hint={null}>
              <NativeSelect id={ids.persona} defaultValue="wake-up-call">
                <option value="wake-up-call">wake-up call</option>
                <option value="reviewer">reviewer</option>
              </NativeSelect>
            </Field>
            <Field id={ids.model} label="Model" error={null} hint="A model the persona's harness runs.">
              <Input id={ids.model} defaultValue="claude-opus-5-5" />
            </Field>
          </div>
          <Field
            id={ids.prompt}
            label="Prompt"
            error={null}
            hint="Sent as written on every run. Event placeholders are not available."
          >
            <Textarea
              id={ids.prompt}
              className="min-h-32 font-mono text-[13px]"
              defaultValue={
                target === "Handover"
                  ? "Take over the release follow-up. Read the linked transcript, then continue the open work."
                  : "Check which sessions ran out of usage credits and restart the ones whose limit has reset."
              }
            />
          </Field>
        </fieldset>

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline">Cancel</Button>
          <Button>Create schedule</Button>
        </div>
      </div>
    </ScheduleDesignFrame>
  );
};
