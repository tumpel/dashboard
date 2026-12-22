import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import type { Session } from "../api/port";
import { HARNESS_LABELS } from "../catalog";
import { ConfirmDialog } from "../components/confirm-dialog";
import { Facts } from "../components/facts";
import { ReadSection } from "../components/read-section";
import { StartupWaterfall } from "../components/startup-waterfall";
import { StateLabel } from "../components/state-label";
import { SnapshotOutcomeBadge } from "../components/status-badge";
import { Button } from "../components/ui/button";
import { formatMib, repositoryLabel } from "../fleet";
import { sessionCost } from "../metrics";
import { ARCHIVABLE, STOPPABLE } from "../screens/session-actions";
import { RightPanel } from "../shell/right-panel";
import { TENANT_ID } from "./harness";
import { type DesignSession, NOW, PERSONA_NAMES, type Subscription, sessionTitle } from "./session-page-fixtures";
import { ago } from "./session-page-transcript";

const DOLLARS = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const dollars = (microDollars: number): string => DOLLARS.format(microDollars / 1_000_000);

const Rows = ({ children }: { children: ReactNode }) => (
  <ul className="grid grid-cols-[minmax(0,1fr)] divide-y rounded-lg border px-3 text-sm">{children}</ul>
);

const Row = ({ title, aside, children }: { title: string; aside: ReactNode; children?: ReactNode }) => (
  <li className="grid grid-cols-[minmax(0,1fr)] gap-1 py-2">
    <span className="flex items-center justify-between gap-3">
      <span>{title}</span>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{aside}</span>
    </span>
    {children}
  </li>
);

const Nothing = ({ children }: { children: ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;

const hoursLeft = (expiresAt: string): string => {
  const hours = Math.round((Date.parse(expiresAt) - NOW) / 3_600_000);
  return hours < 48 ? `In ${hours} hours` : `In ${Math.round(hours / 24)} days`;
};

const SubscriptionFacts = ({ subscription }: { subscription: Subscription }) => (
  <Facts
    facts={{
      State: <StateLabel state={subscription.state} />,
      Goal: subscription.goal,
      "Wakes up on": "A finished turn, a failed turn or a failed session of the crew",
      Ends: hoursLeft(subscription.expiresAt),
      Crew: (
        <Link
          to="/t/$tenantId/personas/crews/$crewId"
          params={{ tenantId: TENANT_ID, crewId: subscription.crewId ?? "" }}
          className="text-primary hover:underline max-sm:items-start"
        >
          Webhooks crew
        </Link>
      ),
    }}
  />
);

const Actions = ({ session, onChange }: { session: Session; onChange: (state: "Stopping" | "Archived") => void }) => {
  const [asked, setAsked] = useState<"stop" | "archive" | null>(null);
  const running = session.state === "Running";
  if (session.state === "Archived") return <Nothing>This session is archived. Its transcript stays readable.</Nothing>;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {(running || STOPPABLE.has(session.state)) && (
          <Button variant="secondary" onClick={() => setAsked("stop")}>
            {running ? "Cancel the turn and stop" : "Stop the session"}
          </Button>
        )}
        <Button variant="secondary" disabled={!ARCHIVABLE.has(session.state)} onClick={() => setAsked("archive")}>
          Archive
        </Button>
      </div>
      {!ARCHIVABLE.has(session.state) && (
        <p className="text-xs text-faint">You can archive this session once its turn has ended.</p>
      )}
      <ConfirmDialog
        open={asked !== null}
        onClose={() => setAsked(null)}
        title={asked === "archive" ? "Archive this session?" : "Stop this session?"}
        description={
          asked === "archive"
            ? "This removes its box and its snapshots. The transcript stays readable. You can't resume it."
            : "Tumpel saves the files, then removes the box. The next prompt starts from those files."
        }
        cancelLabel="Cancel"
        confirmLabel={asked === "archive" ? "Archive" : "Stop the session"}
        pendingLabel="Working..."
        destructive
        confirmDisabled={false}
        mutation={null}
        refusalActions={null}
        onConfirm={() => {
          onChange(asked === "archive" ? "Archived" : "Stopping");
          setAsked(null);
        }}
      />
    </>
  );
};

export const SessionPanel = ({
  design: { session, transcript, details },
  onClose,
  onChange,
}: {
  design: DesignSession;
  onClose: () => void;
  onChange: (state: "Stopping" | "Archived") => void;
}) => {
  const total = sessionCost(details.cost.values());
  const turnName = (turnId: string): string => `Turn ${transcript.findIndex(({ turn }) => turn.turnId === turnId) + 1}`;
  return (
    <RightPanel title={sessionTitle(session)} description={repositoryLabel(session.repository)} onClose={onClose}>
      <ReadSection title="Status" description="What the session is doing and where it runs.">
        <Facts
          facts={{
            State: <StateLabel state={session.state} />,
            "Last activity": ago(session.updatedAt),
            Started: ago(session.createdAt),
            Persona: personaNameOf(session.personaId),
            Harness:
              session.harness === "Unrecognised"
                ? session.harnessVersion
                : `${HARNESS_LABELS[session.harness]} ${session.harnessVersion}`,
            Model: session.model ?? "The harness's default",
            Host: session.state === "Queued" ? "Not placed yet" : "host-a",
            Id: <span className="font-mono text-xs">{session.sessionId}</span>,
          }}
        />
      </ReadSection>
      <ReadSection title="Actions" description="Stop frees the box. Archive ends the session for good.">
        <Actions session={session} onChange={onChange} />
      </ReadSection>
      <ReadSection title="Subscription" description="What wakes this session up on its own.">
        {details.subscription === null ? (
          <Nothing>None. This session runs only when someone sends it a prompt.</Nothing>
        ) : (
          <SubscriptionFacts subscription={details.subscription} />
        )}
      </ReadSection>
      <ReadSection title="Startup" description="How long each turn took to its first output.">
        {details.startup.length === 0 ? (
          <Nothing>No turn has started yet.</Nothing>
        ) : (
          <StartupWaterfall turns={details.startup} labelOf={turnName} />
        )}
      </ReadSection>
      <ReadSection title="Cost" description="What the turns cost so far.">
        {details.cost.size === 0 ? (
          <Nothing>No cost yet. A turn reports its cost when it ends.</Nothing>
        ) : (
          <>
            <p className="text-2xl font-title tabular-nums">{dollars(total.billed)}</p>
            <Rows>
              {[...details.cost].map(([turnId, tally]) => (
                <Row key={turnId} title={turnName(turnId)} aside={dollars(tally.billed)} />
              ))}
            </Rows>
          </>
        )}
      </ReadSection>
      <ReadSection title="Snapshots" description="The files saved after each turn. A new box starts from the latest.">
        {details.snapshots.length === 0 ? (
          <Nothing>No snapshots yet. The first is saved when a turn ends.</Nothing>
        ) : (
          <Rows>
            {details.snapshots.toReversed().map(({ snapshotId, turnId, outcome, createdAt }) => (
              <Row
                key={snapshotId}
                title={turnName(turnId)}
                aside={
                  <span className="flex items-center gap-2">
                    {ago(createdAt)} <SnapshotOutcomeBadge state={outcome.state} />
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
        )}
      </ReadSection>
      <ReadSection title="Credential handovers" description="The names each turn received. Values are never shown.">
        {details.handovers.length === 0 ? (
          <Nothing>No credentials handed over yet.</Nothing>
        ) : (
          <Rows>
            {details.handovers.toReversed().map(({ credentialHandoverId, turnId, variableNames, createdAt }) => (
              <Row key={credentialHandoverId} title={turnName(turnId)} aside={ago(createdAt)}>
                <span className="font-mono text-xs wrap-anywhere text-muted-foreground">
                  {variableNames.join(", ")}
                </span>
              </Row>
            ))}
          </Rows>
        )}
      </ReadSection>
      <ReadSection title="Stop failures" description="Stops that did not work. Stop again once the host is online.">
        {details.stopFailures.length === 0 ? (
          <Nothing>None.</Nothing>
        ) : (
          <Rows>
            {details.stopFailures.map(({ stopFailureId, detail, createdAt }) => (
              <Row key={stopFailureId} title="The host did not answer" aside={ago(createdAt)}>
                <span className="text-xs text-muted-foreground">{detail}</span>
              </Row>
            ))}
          </Rows>
        )}
      </ReadSection>
    </RightPanel>
  );
};

export const personaNameOf = (personaId: string): string =>
  PERSONA_NAMES.find((persona) => persona.personaId === personaId)?.name ?? personaId;
