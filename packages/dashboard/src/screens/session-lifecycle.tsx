import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useId, useState } from "react";
import { toast } from "sonner";
import type { SessionLifecycleTimers, SessionLifecycleTimersSet } from "../api/port";
import { Field } from "../components/field";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Skeleton } from "../components/ui/skeleton";
import { useTenantApi } from "../context";
import { memberKeys, useOwner } from "../queries";

const MAX_SECONDS = 2_147_483_647;

const TIMERS = [
  { key: "idleSeconds", label: "Idle to suspended", hint: "How long an idle session keeps its box before it suspends." },
  {
    key: "suspendedSeconds",
    label: "Suspended to stopped",
    hint: "How long a suspended session keeps its disk before it stops.",
  },
  {
    key: "stoppedSeconds",
    label: "Stopped to archived",
    hint: "How long a stopped session keeps its snapshot before it archives.",
  },
] as const;

type Draft = Record<(typeof TIMERS)[number]["key"], string>;

const draftOf = (timers: SessionLifecycleTimersSet): Draft => ({
  idleSeconds: String(timers.idleSeconds),
  suspendedSeconds: String(timers.suspendedSeconds),
  stoppedSeconds: String(timers.stoppedSeconds),
});

const secondsOf = (text: string): number | null => {
  const seconds = Number(text);
  return Number.isInteger(seconds) && seconds >= 1 && seconds <= MAX_SECONDS ? seconds : null;
};

const spoken = (seconds: number): string => {
  if (seconds % 3600 === 0) return `${seconds / 3600} h`;
  if (seconds % 60 === 0) return `${seconds / 60} min`;
  return `${seconds} s`;
};

const TimersForm = ({
  tenantId,
  timers,
  owner,
}: {
  tenantId: string;
  timers: SessionLifecycleTimers;
  owner: boolean;
}) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const formId = useId();
  const [draft, setDraft] = useState<Draft>(draftOf(timers));
  const save = useMutation({
    mutationFn: (body: SessionLifecycleTimersSet) => api.setSessionLifecycle(body),
    onSuccess: (saved) => {
      queryClient.setQueryData(memberKeys.sessionLifecycle(tenantId), saved);
      setDraft(draftOf(saved));
      toast("Timers saved. A step already announced keeps its time.");
    },
  });
  const idleSeconds = secondsOf(draft.idleSeconds);
  const suspendedSeconds = secondsOf(draft.suspendedSeconds);
  const stoppedSeconds = secondsOf(draft.stoppedSeconds);
  const valid = idleSeconds !== null && suspendedSeconds !== null && stoppedSeconds !== null;
  return (
    <form
      className="grid max-w-lg gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (idleSeconds === null || suspendedSeconds === null || stoppedSeconds === null) return;
        save.mutate({ idleSeconds, suspendedSeconds, stoppedSeconds });
      }}
    >
      {TIMERS.map(({ key, label, hint }) => {
        const seconds = secondsOf(draft[key]);
        return (
          <Field
            key={key}
            id={`${formId}-${key}`}
            label={`${label} (seconds)`}
            error={seconds === null ? "Enter a whole number of seconds from 1 to 2147483647." : null}
            hint={`${hint} Now ${spoken(seconds ?? timers[key])}.`}
          >
            <Input
              id={`${formId}-${key}`}
              inputMode="numeric"
              value={draft[key]}
              readOnly={!owner}
              aria-invalid={seconds === null}
              onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
            />
          </Field>
        );
      })}
      {owner ? (
        <div>
          <Button type="submit" disabled={!valid || save.isPending}>
            {save.isPending ? "Saving..." : "Save timers"}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">An Owner changes these timers.</p>
      )}
      {save.isError && <ProblemBlock error={save.error} />}
    </form>
  );
};

export const SessionLifecycleScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/session-lifecycle" });
  const api = useTenantApi(tenantId);
  const owner = useOwner(tenantId);
  const timers = useQuery({
    queryKey: memberKeys.sessionLifecycle(tenantId),
    queryFn: () => api.getSessionLifecycle(),
  });
  return (
    <>
      <PageHeader title="Session timers" />
      <p className="mb-4 max-w-lg text-sm text-muted-foreground">
        A session moves from Idle to Suspended, Stopped and Archived. Each step waits for its own timer. A new turn
        starts every timer again. The foreman gets a notice before each step.
      </p>
      {timers.isPending && <Skeleton className="h-64 w-full max-w-lg" />}
      {timers.isError && <ProblemBlock error={timers.error} onRetry={() => void timers.refetch()} />}
      {timers.isSuccess && <TimersForm key={timers.data.updatedAt} tenantId={tenantId} timers={timers.data} owner={owner} />}
    </>
  );
};
