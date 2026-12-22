import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { Session, Subscription } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { HARNESS_LABELS } from "../catalog";
import { Facts } from "../components/facts";
import { Nothing, Row, Rows } from "../components/panel-rows";
import { ProblemBlock } from "../components/problem-block";
import { ReadSection } from "../components/read-section";
import { StartedBy } from "../components/started-by";
import { StateLabel } from "../components/state-label";
import { SnapshotOutcomeBadge } from "../components/status-badge";
import { Button } from "../components/ui/button";
import { useMessageScroller } from "../components/ui/message-scroller";
import { Skeleton } from "../components/ui/skeleton";
import { useNow } from "../context";
import { useCrew } from "../crew-queries";
import { formatMib, personaName, relativeTime, repositoryLabel, sessionHostName, sessionLabel } from "../fleet";
import {
  useCredentialHandovers,
  useHosts,
  useMembers,
  usePersonas,
  useSessionSubscription,
  useSnapshots,
  useStopFailures,
  useTriggers,
  useTurns,
} from "../queries";
import { RightPanel } from "../shell/right-panel";
import { shortDigest } from "./prebuild/model";
import { SessionPrebuildNote } from "./prebuild/session-layer";
import { ARCHIVABLE, type SessionAction, STOPPABLE } from "./session-actions";
import { SessionCost } from "./session-cost";
import { SessionStartup } from "./session-startup";

const EVENT_NAMES: Partial<Record<Subscription["events"][number], string>> = {
  TurnStarted: "a started turn",
  TurnCompleted: "a finished turn",
  TurnFailed: "a failed turn",
  SessionIdle: "an idle session",
  SessionStopped: "a stopped session",
  SessionFailed: "a failed session",
  SessionArchived: "an archived session",
  SubscriptionPaused: "paused work",
  SubscriptionEnded: "ended work",
  StartRefused: "a refused start",
  CapacityAvailable: "room on a host",
};

const EVENT_LIST = new Intl.ListFormat("en-GB", { type: "disjunction" });

interface Read<T> {
  data: T | undefined;
  error: Error | null;
  refetch: () => unknown;
}

const ReadRows = <T,>({ read, children }: { read: Read<T>; children: (data: T) => ReactNode }) => {
  if (read.data !== undefined) return children(read.data);
  if (read.error !== null) return <ProblemBlock error={read.error} onRetry={() => void read.refetch()} />;
  return <Skeleton className="h-16 w-full" />;
};

const imageText = (image: NonNullable<Session["lastTurnImage"]>): string => {
  if (image.kind === "Full") return `Guest image ${shortDigest(image.guestImageDigest)}`;
  if (image.kind === "Unrecognised") return UNRECOGNISED_LABEL;
  return `Base image ${shortDigest(image.baseImageDigest)} with harness layer ${shortDigest(image.harnessLayerDigest)}`;
};

const StatusFacts = ({ tenantId, session, now }: { tenantId: string; session: Session; now: number }) => {
  const personas = usePersonas(tenantId);
  const hosts = useHosts(tenantId);
  const members = useMembers(tenantId);
  const triggers = useTriggers(tenantId);
  const { harness, harnessVersion, lastTurnImage, prebuildLayer } = session;
  return (
    <>
      <Facts
        facts={{
          State: <StateLabel state={session.state} />,
          "Last activity": relativeTime(session.updatedAt, now),
          Started: relativeTime(session.createdAt, now),
          "Started by": (
            <StartedBy
              tenantId={tenantId}
              startedBy={session.startedBy}
              members={members.data ?? []}
              triggers={triggers.data ?? []}
            />
          ),
          Persona: personaName(personas.data ?? [], session.personaId),
          Harness: `${HARNESS_LABELS[harness]} ${harnessVersion}`,
          Model: session.model ?? "The harness's default",
          Host: sessionHostName(hosts.data ?? [], session),
          ...(lastTurnImage === undefined ? {} : { Image: imageText(lastTurnImage) }),
          Id: <span className="font-mono text-xs wrap-anywhere">{session.sessionId}</span>,
        }}
      />
      {prebuildLayer !== undefined && <SessionPrebuildNote layer={prebuildLayer} />}
    </>
  );
};

const Actions = ({ session, onAsk }: { session: Session; onAsk: (action: SessionAction) => void }) => {
  if (session.state === "Archived") return <Nothing>This session is archived. Its transcript stays readable.</Nothing>;
  if (session.state === "Unrecognised") return <Nothing>Reload the page to update the dashboard.</Nothing>;
  const running = session.state === "Running";
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {(running || STOPPABLE.has(session.state)) && (
          <Button variant="secondary" onClick={() => onAsk("stop")}>
            {running ? "Cancel the turn and stop" : "Stop the session"}
          </Button>
        )}
        <Button variant="secondary" disabled={!ARCHIVABLE.has(session.state)} onClick={() => onAsk("archive")}>
          Archive
        </Button>
      </div>
      {!ARCHIVABLE.has(session.state) && (
        <p className="text-xs text-faint">You can archive this session once its turn has ended.</p>
      )}
    </>
  );
};

const WaitingActions = ({ tenantId, sessionId }: Pick<Session, "tenantId" | "sessionId">) => {
  const navigate = useNavigate();
  const filters = useSearch({ from: "/t/$tenantId/sessions" });
  const { scrollToEnd } = useMessageScroller();
  const showPrompt = () => {
    void navigate({
      to: "/t/$tenantId/sessions/$sessionId",
      params: { tenantId, sessionId },
      search: ({ compact }) => ({ ...filters, compact, panel: [] }),
    });
    scrollToEnd();
  };
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled>
          Stop the session
        </Button>
        <Button
          variant="secondary"
          onClick={() => void navigate({ to: ".", search: (current) => current, hash: "archive" })}
        >
          Archive
        </Button>
      </div>
      <p className="text-xs text-faint">A prompt is waiting to start. Cancel it first, then stop this session.</p>
      <Button variant="secondary" className="justify-self-start" onClick={showPrompt}>
        Show the waiting prompt
      </Button>
    </>
  );
};

const CrewLink = ({ tenantId, crewId }: { tenantId: string; crewId: string }) => {
  const crew = useCrew(tenantId, crewId);
  return (
    <Link
      to="/t/$tenantId/crews/$crewId"
      params={{ tenantId, crewId }}
      className="text-primary hover:underline max-sm:items-start"
    >
      {crew.data?.name ?? "Open the crew"}
    </Link>
  );
};

const Capitalised = ({ children }: { children: string }) => (
  <span className="inline-block first-letter:uppercase">{children}</span>
);

const SubscriptionFacts = ({
  tenantId,
  subscription,
  now,
}: {
  tenantId: string;
  subscription: Subscription;
  now: number;
}) => {
  const { state, goal, events, crewId } = subscription;
  const ends = Date.parse(subscription.state === "Ended" ? subscription.endedAt : subscription.expiresAt);
  return (
    <Facts
      facts={{
        State: <StateLabel state={state} />,
        Goal: goal,
        "Wakes up on": (
          <Capitalised>
            {EVENT_LIST.format(events.map((event) => EVENT_NAMES[event] ?? UNRECOGNISED_LABEL))}
          </Capitalised>
        ),
        [state === "Ended" ? "Ended" : "Ends"]: <Capitalised>{relativeTime(ends, now)}</Capitalised>,
        ...(crewId === undefined ? {} : { Crew: <CrewLink tenantId={tenantId} crewId={crewId} /> }),
      }}
    />
  );
};

export const SessionPanel = ({
  tenantId,
  session,
  onClose,
}: {
  tenantId: string;
  session: Session;
  onClose: () => void;
}) => {
  const { sessionId } = session;
  const now = useNow();
  const navigate = useNavigate();
  const turns = useTurns(tenantId, sessionId);
  const subscription = useSessionSubscription(tenantId, sessionId);
  const snapshots = useSnapshots(tenantId, sessionId);
  const handovers = useCredentialHandovers(tenantId, sessionId);
  const stopFailures = useStopFailures(tenantId, sessionId);
  const turnName = (turnId: string): string => {
    const index = turns.data?.findIndex((turn) => turn.turnId === turnId) ?? -1;
    return index === -1 ? "Turn" : `Turn ${index + 1}`;
  };
  return (
    <RightPanel title={sessionLabel(session)} description={repositoryLabel(session.repository)} onClose={onClose}>
      <ReadSection title="Status" description="What the session is doing and where it runs.">
        <StatusFacts tenantId={tenantId} session={session} now={now} />
      </ReadSection>
      <ReadSection title="Actions" description="Stop frees the box. Archive ends the session for good.">
        {session.state === "Idle" &&
        [session.lastTurn, ...(turns.data ?? [])].some(({ state }) => state === "Offered") ? (
          <WaitingActions tenantId={tenantId} sessionId={session.sessionId} />
        ) : (
          <Actions
            session={session}
            onAsk={(action) => void navigate({ to: ".", search: (current) => current, hash: action })}
          />
        )}
      </ReadSection>
      <ReadSection title="Subscription" description="What wakes this session up on its own.">
        <ReadRows read={subscription}>
          {(found) =>
            found === null ? (
              <Nothing>None. This session runs only when someone sends it a prompt.</Nothing>
            ) : (
              <SubscriptionFacts tenantId={tenantId} subscription={found} now={now} />
            )
          }
        </ReadRows>
      </ReadSection>
      <ReadSection title="Startup" description="How long each turn took to its first output.">
        <SessionStartup tenantId={tenantId} session={session} turnName={turnName} />
      </ReadSection>
      <ReadSection title="Cost" description="What the turns cost so far.">
        <ReadRows read={turns}>{(found) => <SessionCost turns={found} turnName={turnName} />}</ReadRows>
      </ReadSection>
      <ReadSection title="Snapshots" description="The files saved after each turn. A new box starts from the latest.">
        <ReadRows read={snapshots}>
          {(found) =>
            found.length === 0 ? (
              <Nothing>No snapshots yet. The first is saved when a turn ends.</Nothing>
            ) : (
              <Rows>
                {found
                  .toSorted((left, right) => right.snapshotSeq - left.snapshotSeq)
                  .map(({ snapshotId, turnId, outcome, createdAt }) => (
                    <Row
                      key={snapshotId}
                      title={turnName(turnId)}
                      aside={
                        <span className="flex items-center gap-2">
                          {relativeTime(createdAt, now)} <SnapshotOutcomeBadge state={outcome.state} />
                        </span>
                      }
                    >
                      <span className="text-xs text-muted-foreground">
                        {outcome.state === "Stored" && formatMib(Math.round(outcome.uploadedBytes / 1024 ** 2))}
                        {outcome.state === "Failed" && outcome.detail}
                      </span>
                    </Row>
                  ))}
              </Rows>
            )
          }
        </ReadRows>
      </ReadSection>
      <ReadSection title="Credential handovers" description="The names each turn received. Values are never shown.">
        <ReadRows read={handovers}>
          {(found) =>
            found.length === 0 ? (
              <Nothing>No credentials handed over yet.</Nothing>
            ) : (
              <Rows>
                {found.map(({ credentialHandoverId, turnId, variableNames, createdAt }) => (
                  <Row key={credentialHandoverId} title={turnName(turnId)} aside={relativeTime(createdAt, now)}>
                    <span className="font-mono text-xs wrap-anywhere text-muted-foreground">
                      {variableNames.join(", ")}
                    </span>
                  </Row>
                ))}
              </Rows>
            )
          }
        </ReadRows>
      </ReadSection>
      <ReadSection title="Stop failures" description="Stops that did not work. Stop again once the host is online.">
        <ReadRows read={stopFailures}>
          {(found) =>
            found.length === 0 ? (
              <Nothing>None.</Nothing>
            ) : (
              <Rows>
                {found.map(({ stopFailureId, reason, detail, createdAt }) => (
                  <Row
                    key={stopFailureId}
                    title={reason === "NotAnswered" ? "The host did not answer" : "The stop failed"}
                    aside={relativeTime(createdAt, now)}
                  >
                    <span className="text-xs text-muted-foreground">{detail}</span>
                  </Row>
                ))}
              </Rows>
            )
          }
        </ReadRows>
      </ReadSection>
    </RightPanel>
  );
};
