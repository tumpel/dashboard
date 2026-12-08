import { CalendarClockIcon, PauseIcon, PlayIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Field } from "../components/field";
import { PageHeader } from "../components/page-header";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Input, Textarea } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { cn } from "../lib";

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

interface ScheduleRow {
  id: string;
  name: string;
  schedule: string;
  timeZone: string;
  paused: boolean;
  nextRun: string | null;
  lastRun: string | null;
  target: string;
}

const SCHEDULES: ScheduleRow[] = [
  {
    id: "trg_schedule01",
    name: "weekday-wake-up",
    schedule: "0 9 * * 1-5",
    timeZone: "Europe/Amsterdam",
    paused: false,
    nextRun: "Wed 9 Dec, 09:00 CET",
    lastRun: "Tue 8 Dec, 09:00 CET",
    target: "New session · owner/repo-name",
  },
  {
    id: "trg_schedule02",
    name: "release-follow-up",
    schedule: "*/30 * * * *",
    timeZone: "UTC",
    paused: true,
    nextRun: null,
    lastRun: "Tue 8 Dec, 13:30 UTC",
    target: "Send a turn · release-follow-up",
  },
  {
    id: "trg_schedule03",
    name: "usage-reset-wake-up",
    schedule: "Once · 9 Dec, 07:00",
    timeZone: "Europe/Amsterdam",
    paused: false,
    nextRun: "Wed 9 Dec, 07:00 CET",
    lastRun: null,
    target: "Hand over · release-follow-up",
  },
];

const ScheduleState = ({ paused }: { paused: boolean }) => (
  <Badge variant={paused ? "outline" : "success"}>
    <span className={cn("size-1.5 rounded-full", paused ? "bg-muted-foreground" : "bg-success")} aria-hidden />
    {paused ? "Paused" : "Armed"}
  </Badge>
);

export const ScheduleListDesign = () => (
  <ScheduleDesignFrame>
    <PageHeader title="Triggers" actions={<Button>New trigger</Button>} />
    <Table mobile>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Schedule</TableHead>
          <TableHead>State</TableHead>
          <TableHead>Next run</TableHead>
          <TableHead>Last run</TableHead>
          <TableHead>Target</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {SCHEDULES.map((schedule) => (
          <TableRow key={schedule.id}>
            <TableCell mobile="primary">
              <a href={`#${schedule.id}`} className="font-medium hover:underline">
                {schedule.name}
              </a>
            </TableCell>
            <TableCell label="Schedule">
              <div className="grid justify-items-start gap-0.5">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClockIcon className="size-4 text-muted-foreground" aria-hidden />
                  <span className="font-mono text-xs">{schedule.schedule}</span>
                </span>
                <span className="text-xs text-muted-foreground">{schedule.timeZone}</span>
              </div>
            </TableCell>
            <TableCell label="State" mobile="summary">
              <ScheduleState paused={schedule.paused} />
            </TableCell>
            <TableCell label="Next run">
              {schedule.nextRun ?? <span className="text-muted-foreground">Not scheduled</span>}
            </TableCell>
            <TableCell label="Last run">
              {schedule.lastRun ?? <span className="text-muted-foreground">Never</span>}
            </TableCell>
            <TableCell label="Target" className="max-w-64 whitespace-normal">
              {schedule.target}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </ScheduleDesignFrame>
);

const DetailItem = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid content-start gap-1">
    <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
    <dd className="text-sm break-words">{children}</dd>
  </div>
);

export const ScheduleDetailDesign = ({ initiallyPaused = false }: { initiallyPaused?: boolean }) => {
  const [paused, setPaused] = useState(initiallyPaused);
  return (
    <ScheduleDesignFrame>
      <PageHeader
        title="weekday-wake-up"
        crumb={<span className="text-muted-foreground">Triggers /</span>}
        actions={
          <>
            <Button variant="outline" onClick={() => setPaused((current) => !current)}>
              {paused ? <PlayIcon aria-hidden /> : <PauseIcon aria-hidden />}
              {paused ? "Resume schedule" : "Pause schedule"}
            </Button>
            <Button variant="outline">Edit</Button>
          </>
        }
      />
      <div className="grid max-w-5xl gap-6">
        <section className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-3" aria-label="Schedule status">
          <div className="grid content-start gap-1">
            <span className="text-xs font-medium text-muted-foreground">State</span>
            <div aria-live="polite">
              <ScheduleState paused={paused} />
            </div>
          </div>
          <div className="grid content-start gap-1">
            <span className="text-xs font-medium text-muted-foreground">Next run</span>
            <span className="text-sm">{paused ? "Not scheduled" : "Wed 9 Dec, 09:00 CET"}</span>
          </div>
          <div className="grid content-start gap-1">
            <span className="text-xs font-medium text-muted-foreground">Last run</span>
            <span className="text-sm">Tue 8 Dec, 09:00 CET</span>
          </div>
          {paused && (
            <p className="text-sm text-muted-foreground sm:col-span-3">
              Paused on Tue 8 Dec, 14:20 CET. Resume finds the next matching time from now.
            </p>
          )}
        </section>

        <section className="grid gap-4" aria-labelledby="schedule-details">
          <h2 id="schedule-details" className="font-semibold">
            Schedule
          </h2>
          <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            <DetailItem label="Cron expression">
              <code>0 9 * * 1-5</code>
            </DetailItem>
            <DetailItem label="Time zone">Europe/Amsterdam</DetailItem>
            <DetailItem label="Target">Start a new session on owner/repo-name</DetailItem>
            <DetailItem label="Persona and model">wake-up call · claude-opus-5-5</DetailItem>
            <div className="sm:col-span-2">
              <DetailItem label="Prompt">
                <p className="max-w-2xl whitespace-pre-wrap">
                  Check which sessions ran out of usage credits and restart the ones whose limit has reset.
                </p>
              </DetailItem>
            </div>
          </dl>
        </section>

        <section className="grid gap-3" aria-labelledby="schedule-runs">
          <h2 id="schedule-runs" className="font-semibold">
            Runs
          </h2>
          <Table mobile>
            <TableHeader>
              <TableRow>
                <TableHead>Due</TableHead>
                <TableHead>Started</TableHead>
                <TableHead>Session</TableHead>
                <TableHead>State</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell label="Due">Tue 8 Dec, 09:00 CET</TableCell>
                <TableCell label="Started">Tue 8 Dec, 09:00 CET</TableCell>
                <TableCell mobile="primary">
                  <a href="#session-1" className="font-medium hover:underline">
                    wise owl
                  </a>
                </TableCell>
                <TableCell label="State" mobile="summary">
                  <Badge variant="success">Completed</Badge>
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell label="Due">Mon 7 Dec, 09:00 CET</TableCell>
                <TableCell label="Started">Mon 7 Dec, 09:00 CET</TableCell>
                <TableCell mobile="primary">
                  <a href="#session-2" className="font-medium hover:underline">
                    quiet heron
                  </a>
                </TableCell>
                <TableCell label="State" mobile="summary">
                  <Badge variant="success">Completed</Badge>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
          <p className="text-xs text-muted-foreground">Newest first. The due time identifies each scheduled run.</p>
        </section>
      </div>
    </ScheduleDesignFrame>
  );
};
