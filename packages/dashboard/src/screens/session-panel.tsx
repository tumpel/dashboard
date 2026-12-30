import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { type ReactNode, useId } from "react";
import type { SessionSummary, SessionView, Subscription, TriggerSummary } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { HARNESS_LABELS } from "../catalog";
import { PausedNote } from "../components/crew-work";
import { Facts } from "../components/facts";
import { Field } from "../components/field";
import { Nothing, Row, Rows } from "../components/panel-rows";
import { ProblemBlock } from "../components/problem-block";
import { ReadSection } from "../components/read-section";
import { HarnessLink, HostLink, PersonaLink, RepositoryLink, TEXT_LINK, TriggerLink } from "../components/references";
import { StartedBy } from "../components/started-by";
import { StateLabel } from "../components/state-label";
import { SnapshotOutcomeBadge } from "../components/status-badge";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { useMessageScroller } from "../components/ui/message-scroller";
import { Skeleton } from "../components/ui/skeleton";
import { WorkItemLink } from "../components/work-item";
import { useNow } from "../context";
import { useCrew } from "../crew-queries";
import { formatMib, relativeTime, secondName, sessionHostId, sessionLabel } from "../fleet";
import {
  useCredentialHandovers,
  useSessionEvents,
  useSessionSubscription,
  useSetTitle,
  useSnapshots,
  useStopFailures,
  useTurns,
} from "../queries";
import { RightPanel } from "../shell/right-panel";
import { ALWAYS_WAKES, chosenOf, WAKE_TEXTS } from "../wake-events";
import { shortDigest } from "./prebuild/model";
import { SessionPrebuildNote } from "./prebuild/session-layer";
import { ARCHIVABLE, type SessionAction, STOPPABLE } from "./session-actions";
import { ConditionsSection, NewsSection } from "./session-conditions";
import { SessionCost } from "./session-cost";
import { MemorySection, TurnsMemory } from "./session-memory";
import { SessionStartup } from "./session-startup";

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

const imageText = (image: NonNullable<SessionSummary["lastTurnImage"]>): string => {
  if (image.kind === "Full") return `Guest image ${shortDigest(image.guestImageDigest)}`;
  if (image.kind === "Unrecognised") return UNRECOGNISED_LABEL;
  return `Base image ${shortDigest(image.baseImageDigest)} with harness layer ${shortDigest(image.harnessLayerDigest)}`;
};

const StarterCrew = ({ tenantId, sessionId }: { tenantId: string; sessionId: string }) => {
  const crewId = useSessionSubscription(tenantId, sessionId).data?.crewId;
  return crewId !== undefined && <CrewLink tenantId={tenantId} crewId={crewId} />;
};

const TitleSection = ({ session }: { session: SessionSummary }) => {
  const id = useId();
  const name = secondName(session);
  const title = sessionLabel(session);
  const rename = useSetTitle(session);
  return (
    <ReadSection title="Title">
      <Field
        id={id}
        label="What this session is called"
        error={null}
        hint={
          name === undefined
            ? "Saves when you leave the field."
            : `Saves when you leave the field. Its short name stays ${name}.`
        }
      >
        <Input
          id={id}
          defaultValue={title}
          maxLength={120}
          onBlur={({ target }) => {
            const next = target.value.trim();
            if (next === "") target.value = title;
            else if (next !== title) rename.mutate(next);
          }}
        />
      </Field>
      {rename.isError && <ProblemBlock error={rename.error} />}
    </ReadSection>
  );
};

const StatusFacts = ({ tenantId, session, now }: { tenantId: string; session: SessionSummary; now: number }) => {
  const hostId = sessionHostId(session);
  const { harness, harnessVersion, lastTurnImage, prebuildLayer, origin, spineItem } = session;
  const items = [
    ...new Set([spineItem, origin.kind === "Issue" ? origin.htmlUrl : undefined].filter((each) => each !== undefined)),
  ];
  return (
    <>
      <Facts
        facts={{
          State: <StateLabel state={session.state} />,
          ...(items.length > 0 && {
            "Work item": items.map((address) => <WorkItemLink key={address} address={address} />),
          }),
          "Last activity": relativeTime(session.updatedAt, now),
          Started: relativeTime(session.createdAt, now),
          "Started by": <StartedBy tenantId={tenantId} startedBy={session.startedBy} />,
          ...(session.startedBy.kind === "Turn" && {
            Crew: <StarterCrew tenantId={tenantId} sessionId={session.startedBy.sessionId} />,
          }),
          Repository: <RepositoryLink repository={session.repository} />,
          Persona: <PersonaLink tenantId={tenantId} personaId={session.personaId} />,
          Harness: (
            <HarnessLink tenantId={tenantId}>
              {HARNESS_LABELS[harness]} {harnessVersion}
            </HarnessLink>
          ),
          Model: session.model ?? "The harness's default",
          Host: hostId === undefined ? "Not placed yet" : <HostLink tenantId={tenantId} hostId={hostId} />,
          ...(lastTurnImage === undefined ? {} : { Image: imageText(lastTurnImage) }),
          Id: <span className="font-mono text-xs wrap-anywhere">{session.sessionId}</span>,
        }}
      />
      {prebuildLayer !== undefined && (
        <SessionPrebuildNote tenantId={tenantId} repository={session.repository} layer={prebuildLayer} />
      )}
    </>
  );
};

const WaitingNote = ({ tenantId, sessionId }: Pick<SessionSummary, "tenantId" | "sessionId">) => {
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
      <p className="text-xs text-faint">A prompt is waiting to start. Cancel it first, then stop this session.</p>
      <Button variant="secondary" className="justify-self-start" onClick={showPrompt}>
        Show the waiting prompt
      </Button>
    </>
  );
};

const Actions = ({
  session,
  waiting,
  onAsk,
}: {
  session: SessionSummary;
  waiting: boolean;
  onAsk: (action: SessionAction) => void;
}) => {
  if (session.state === "Archived") return <Nothing>This session is archived. Its transcript stays readable.</Nothing>;
  if (session.state === "Unrecognised") return <Nothing>Reload the page to update the dashboard.</Nothing>;
  const running = session.state === "Running";
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {(running || STOPPABLE.has(session.state)) && (
          <Button variant="secondary" disabled={waiting} onClick={() => onAsk("stop")}>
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
      {waiting && <WaitingNote tenantId={session.tenantId} sessionId={session.sessionId} />}
    </>
  );
};

const CrewLink = ({ tenantId, crewId }: { tenantId: string; crewId: string }) => {
  const crew = useCrew(tenantId, crewId);
  return (
    <Link to="/t/$tenantId/crews/$crewId" params={{ tenantId, crewId }} className={TEXT_LINK}>
      {crew.data?.name ?? "Open the crew"}
    </Link>
  );
};

const Capitalised = ({ children }: { children: string }) => (
  <span className="inline-block first-letter:uppercase">{children}</span>
);

const Lines = ({ lines }: { lines: string[] }) => (
  <ul className="grid gap-1.5">
    {lines.map((line) => (
      <li key={line}>{line}</li>
    ))}
  </ul>
);

const wakeLines = (events: Subscription["events"]): string[] => {
  const lines = [
    ...chosenOf(events).map((event) => WAKE_TEXTS[event].label),
    ...(events.includes("Unrecognised") ? [UNRECOGNISED_LABEL] : []),
  ];
  return lines.length === 0 ? ["Nothing"] : lines;
};

const isPaused = ({ source }: TriggerSummary): boolean => source.kind === "Schedule" && source.state.kind === "Paused";

const NoSubscription = ({ tenantId, triggers }: { tenantId: string; triggers: TriggerSummary[] }) => {
  const waking = triggers.filter((trigger) => !isPaused(trigger));
  if (waking.length === 0) return <Nothing>None. This session runs only when someone sends it a prompt.</Nothing>;
  return (
    <div className="grid justify-items-start gap-1 text-sm">
      <Nothing>None, but this session goes on by itself. This starts its next turn:</Nothing>
      {waking.map(({ triggerId }) => (
        <TriggerLink key={triggerId} tenantId={tenantId} triggerId={triggerId} />
      ))}
    </div>
  );
};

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
        ...(state !== "Ended" && {
          "Wakes up when": <Lines lines={wakeLines(events)} />,
          "And always when": <Lines lines={ALWAYS_WAKES.map(({ label }) => label)} />,
        }),
        [state === "Ended" ? "Ended" : "Ends"]: <Capitalised>{relativeTime(ends, now)}</Capitalised>,
        ...(crewId === undefined ? {} : { Crew: <CrewLink tenantId={tenantId} crewId={crewId} /> }),
      }}
    />
  );
};

export const SessionPanel = ({
  tenantId,
  view,
  onClose,
}: {
  tenantId: string;
  view: SessionView;
  onClose: () => void;
}) => {
  const { session, smartSubscription } = view;
  const now = useNow();
  const navigate = useNavigate();
  const turns = useTurns(tenantId, view);
  const subscription = useSessionSubscription(tenantId, session.sessionId);
  const events = useSessionEvents(tenantId, session.sessionId);
  const snapshots = useSnapshots(tenantId, view);
  const handovers = useCredentialHandovers(tenantId, view);
  const stopFailures = useStopFailures(tenantId, view);
  const filters = useSearch({ from: "/t/$tenantId/sessions" });
  const turnLink = (turnId: string): ReactNode => {
    const newer = turns.data?.findIndex((turn) => turn.turnId === turnId) ?? -1;
    return (
      <Link
        to="/t/$tenantId/sessions/$sessionId/turns/$turnId"
        params={{ tenantId, sessionId: session.sessionId, turnId }}
        search={({ compact }) => ({ ...filters, compact, panel: [] })}
        className={TEXT_LINK}
      >
        {turns.data === undefined || newer === -1 ? "Turn" : `Turn ${turns.data.length - newer}`}
      </Link>
    );
  };
  return (
    <RightPanel title={sessionLabel(session)} onClose={onClose}>
      {subscription.data?.state === "Paused" && (
        <PausedNote
          className="mt-2"
          tenantId={tenantId}
          work={subscription.data}
          onResumed={() => void subscription.refetch()}
        />
      )}
      <ReadSection title="Status" description="What the session is doing and where it runs.">
        <StatusFacts tenantId={tenantId} session={session} now={now} />
      </ReadSection>
      <TitleSection key={session.sessionId} session={session} />
      {smartSubscription !== undefined && (
        <ConditionsSection tenantId={tenantId} subscription={smartSubscription} events={events} turnLink={turnLink} />
      )}
      <ReadSection title="Actions" description="Stop frees the box. Archive ends the session for good.">
        <Actions
          session={session}
          waiting={session.state === "Idle" && view.turns.items.some(({ state }) => state === "Offered")}
          onAsk={(action) => void navigate({ to: ".", search: (current) => current, hash: action })}
        />
      </ReadSection>
      <MemorySection view={view}>
        <ReadRows read={turns}>{(found) => <TurnsMemory turns={found} />}</ReadRows>
      </MemorySection>
      <ReadSection title="Subscription" description="What wakes this session up on its own.">
        <ReadRows read={subscription}>
          {(found) =>
            found === null ? (
              <NoSubscription tenantId={tenantId} triggers={view.triggers.items} />
            ) : (
              <SubscriptionFacts tenantId={tenantId} subscription={found} now={now} />
            )
          }
        </ReadRows>
      </ReadSection>
      <NewsSection session={session} events={events} showsError={smartSubscription === undefined} turnLink={turnLink} />
      <ReadSection title="Startup" description="How long each turn took to its first output.">
        <SessionStartup tenantId={tenantId} session={session} turnLink={turnLink} />
      </ReadSection>
      <ReadSection title="Cost" description="What the turns cost so far.">
        <ReadRows read={turns}>{(found) => <SessionCost turns={found.toReversed()} turnLink={turnLink} />}</ReadRows>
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
                      title={turnLink(turnId)}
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
                  <Row key={credentialHandoverId} title={turnLink(turnId)} aside={relativeTime(createdAt, now)}>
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
