import { Link } from "@tanstack/react-router";
import { CircleStopIcon, ListEndIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { SessionSummary } from "../api/port";
import { ranOutAt } from "../box-memory";
import { DismissibleAlert } from "../components/dismissible-alert";
import { ProblemBlock } from "../components/problem-block";
import { TEXT_LINK } from "../components/references";
import { SessionLink } from "../components/session-link";
import { TIGHT_LINKS } from "../components/tight-links";
import { Alert, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Fold } from "../components/ui/fold";
import { useCrewTrail } from "../crew-trail";
import { queuedStartFailed, takesPrompts } from "../fleet";
import { cn } from "../lib";
import { type FailedTurn, failureAdvice, turnOutcome } from "../turn-failure";
import { TryAgain, useRetryTurn } from "./session-composer";
import { RanOutOfMemory } from "./session-memory";

const DETAIL_LINES = 6;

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
  const title = queuedStartFailed(session) ? "This session did not start" : `The last turn ${turnOutcome(lastTurn)}`;
  const open = takesPrompts(session);
  return (
    <>
      <DismissibleAlert title={title} onDismiss={onDismiss}>
        <AlertDescription className="text-pretty wrap-anywhere">
          <Fold lines={DETAIL_LINES} more="Show the whole message">
            {lastTurn.detail}
          </Fold>
        </AlertDescription>
        <p className="text-foreground">
          {open ? failureAdvice(lastTurn, session.state) : "Fix what it names, then start a new session."}
        </p>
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

const RetryCancelled = ({ session }: { session: SessionSummary }) => {
  const retry = useRetryTurn(session);
  return (
    <div className="grid gap-2 px-3">
      <TryAgain retry={retry} />
      {retry.isError && <ProblemBlock error={retry.error} />}
    </div>
  );
};

export const CancelledRetry = ({ session, turnId }: { session: SessionSummary; turnId: string }) => {
  const { lastTurn } = session;
  const wasCancelled = lastTurn.state === "Failed" && lastTurn.reason === "Cancelled";
  if (lastTurn.turnId !== turnId || !wasCancelled || lastTurn.foldedInto !== undefined) return null;
  return takesPrompts(session) && <RetryCancelled session={session} />;
};

export const LastTurnEnding = ({ session }: { session: SessionSummary }) => {
  const [dismissedTurnId, setDismissedTurnId] = useState<string | null>(null);
  const { lastTurn } = session;
  if (lastTurn.state !== "Failed" || dismissedTurnId === lastTurn.turnId) return null;
  if (lastTurn.reason === "Cancelled") return null;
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

const GreyLine = ({ icon: Icon, children }: { icon: typeof CircleStopIcon; children: ReactNode }) => (
  <div className="flex items-center gap-2 px-3 text-xs text-muted-foreground">
    <Icon className="size-3.5 shrink-0" aria-hidden />
    <span className={cn("min-w-0", TIGHT_LINKS)}>{children}</span>
  </div>
);

const Stopper = ({
  tenantId,
  by,
  principalId,
}: {
  tenantId: string;
  by: NonNullable<FailedTurn["cancelledBy"]>;
  principalId: string | undefined;
}) => {
  if (by.kind === "Turn") return <SessionLink tenantId={tenantId} sessionId={by.sessionId} turnId={by.turnId} />;
  return by.kind === "Person" && by.principalId === principalId ? "You" : "Another member";
};

export const EarlierEnding = ({ turn, principalId }: { turn: FailedTurn; principalId: string | undefined }) => {
  const search = useCrewTrail();
  const { tenantId, sessionId, reason, detail, cancelledBy, foldedInto } = turn;
  if (reason !== "Cancelled")
    return (
      <p className="px-3 text-xs wrap-anywhere text-destructive">
        This turn {turnOutcome(turn)}. {detail}
      </p>
    );
  if (foldedInto !== undefined)
    return (
      <GreyLine icon={ListEndIcon}>
        Folded into{" "}
        <Link
          to="/t/$tenantId/sessions/$sessionId/turns/$turnId"
          params={{ tenantId, sessionId, turnId: foldedInto }}
          search={search}
          className={TEXT_LINK}
        >
          the turn above
        </Link>
      </GreyLine>
    );
  if (cancelledBy === undefined || cancelledBy.kind === "Unrecognised")
    return <GreyLine icon={CircleStopIcon}>This turn was stopped</GreyLine>;
  return (
    <GreyLine icon={CircleStopIcon}>
      <Stopper tenantId={tenantId} by={cancelledBy} principalId={principalId} /> stopped this turn
    </GreyLine>
  );
};
