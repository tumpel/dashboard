import { Link } from "@tanstack/react-router";
import { CircleStopIcon, ListEndIcon } from "lucide-react";
import { useState } from "react";
import type { SessionSummary, TurnSummary } from "../api/port";
import { ranOutAt } from "../box-memory";
import { DismissibleAlert } from "../components/dismissible-alert";
import { ProblemBlock } from "../components/problem-block";
import { TEXT_LINK } from "../components/references";
import { SessionNameLink } from "../components/session-name";
import { Alert, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { useCrewTrail } from "../crew-trail";
import { queuedStartFailed, takesPrompts } from "../fleet";
import { cancelledByOf, foldedIntoOf } from "../preview-contract";
import { TryAgain, useRetryTurn } from "./session-composer";
import { RanOutOfMemory } from "./session-memory";

const CLOSED_ADVICE = "Fix what it names, then start a new session.";
const FAILURES: Record<string, { title: string; advice: string; closed: string }> = {
  TurnTimedOut: {
    title: "The last turn ran out of time",
    advice: "Its files are saved. Ask for a smaller step, or try the same prompt again.",
    closed: "Start a new session with a smaller step.",
  },
  HarnessOutOfMemory: {
    title: "The last turn ran out of memory",
    advice: "Ask for a smaller step, or give the next box more memory in Details and try again.",
    closed: "Start a new session with more memory or a smaller step.",
  },
  Evicted: {
    title: "The last turn stopped: the host ran short of memory",
    advice: "Its files are saved. Send the next prompt to go on from them, or try the same prompt again.",
    closed: "Start a new session.",
  },
};
const OTHER_FAILURE = {
  title: "The last turn failed",
  advice: "Fix what it names, then try the same prompt again.",
  closed: CLOSED_ADVICE,
};

type FailedTurn = Extract<SessionSummary["lastTurn"], { state: "Failed" }>;

const LastTurnFailed = ({
  session,
  lastTurn,
  onDismiss,
}: {
  session: SessionSummary;
  lastTurn: FailedTurn;
  onDismiss: () => void;
}) => {
  const retry = useRetryTurn(session);
  const { title, advice, closed } = queuedStartFailed(session)
    ? { title: "This session did not start", advice: "", closed: CLOSED_ADVICE }
    : (FAILURES[lastTurn.reason] ?? OTHER_FAILURE);
  const open = takesPrompts(session);
  return (
    <>
      <DismissibleAlert title={title} onDismiss={onDismiss}>
        <AlertDescription className="text-pretty wrap-anywhere">{lastTurn.detail}</AlertDescription>
        <p className="text-foreground">{open ? advice : closed}</p>
        {open && (
          <div className="mt-2">
            <TryAgain retry={retry} />
          </div>
        )}
      </DismissibleAlert>
      {retry.isError && <ProblemBlock error={retry.error} />}
    </>
  );
};

const CancelledRetry = ({ session }: { session: SessionSummary }) => {
  const retry = useRetryTurn(session);
  if (!takesPrompts(session)) return null;
  return (
    <div className="px-3">
      <TryAgain retry={retry} />
      {retry.isError && <ProblemBlock className="mt-2" error={retry.error} />}
    </div>
  );
};

export const FailureAlert = ({ session }: { session: SessionSummary }) => {
  const [dismissedTurnId, setDismissedTurnId] = useState<string | null>(null);
  const { lastTurn, state } = session;
  if (lastTurn.state !== "Failed" || state === "Archived" || dismissedTurnId === lastTurn.turnId) return null;
  if (foldedIntoOf(lastTurn) !== undefined) return null;
  if (lastTurn.reason === "Cancelled") return <CancelledRetry session={session} />;
  const dismiss = () => setDismissedTurnId(lastTurn.turnId);
  const ranOutMib = ranOutAt(lastTurn);
  if (ranOutMib !== undefined && takesPrompts(session))
    return <RanOutOfMemory key={lastTurn.turnId} session={session} reservedMib={ranOutMib} onDismiss={dismiss} />;
  return <LastTurnFailed key={lastTurn.turnId} session={session} lastTurn={lastTurn} onDismiss={dismiss} />;
};

export const QueuedAlert = ({ tenantId }: { tenantId: string }) => (
  <Alert>
    <AlertTitle>Waiting for a host</AlertTitle>
    <AlertDescription className="text-pretty">
      Every host is full. This session starts on its own as soon as one has room.
    </AlertDescription>
    <Button
      size="sm"
      variant="secondary"
      className="mt-2 justify-self-start"
      nativeButton={false}
      render={<Link to="/t/$tenantId/hosts" params={{ tenantId }} search={{ state: [] }} />}
    >
      See the hosts
    </Button>
  </Alert>
);

const EARLIER_TITLES: Record<string, string> = {
  TurnTimedOut: "This turn ran out of time",
  Evicted: "This turn stopped: the host ran short of memory",
  HarnessOutOfMemory: "This turn ran out of memory",
};
export const failureTitle = (reason: string): string => EARLIER_TITLES[reason] ?? "This turn failed";

export const StoppedNote = ({ turn, principalId }: { turn: TurnSummary; principalId: string | undefined }) => {
  const { tenantId, sessionId } = turn;
  const trail = useCrewTrail();
  const by = cancelledByOf(turn);
  const foldedInto = foldedIntoOf(turn);
  if (foldedInto !== undefined)
    return (
      <div className="flex items-center gap-2 px-3 text-xs text-muted-foreground">
        <ListEndIcon className="size-3.5 shrink-0" aria-hidden />
        <span className="max-sm:[&_a]:-my-3">
          Folded into{" "}
          <Link
            to="/t/$tenantId/sessions/$sessionId/turns/$turnId"
            params={{ tenantId, sessionId, turnId: foldedInto }}
            search={trail}
            className={TEXT_LINK}
          >
            the turn above
          </Link>
        </span>
      </div>
    );
  const text = () => {
    if (by === undefined) return "This turn was stopped";
    if (by.kind === "Person") return `${by.principalId === principalId ? "You" : "Another member"} stopped this turn`;
    return (
      <span className="min-w-0 max-sm:[&_a]:-my-3">
        <SessionNameLink tenantId={turn.tenantId} sessionId={by.sessionId} turnId={by.turnId} /> stopped this turn
      </span>
    );
  };
  return (
    <div className="flex items-center gap-2 px-3 text-xs text-muted-foreground">
      <CircleStopIcon className="size-3.5 shrink-0" aria-hidden /> {text()}
    </div>
  );
};
