import { type UseQueryResult, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { LoaderCircleIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Session, TranscriptText, TurnSummary } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { HARNESS_LABELS } from "../catalog.ts";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { SessionId } from "../components/session-name";
import { TriggerOriginNote } from "../components/started-by";
import { SessionStateBadge, SnapshotOutcomeBadge } from "../components/status-badge";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { Textarea } from "../components/ui/textarea";
import { useSignedOut, useTenantApi } from "../context";
import {
  formatMib,
  formatTime,
  hostName,
  personaName,
  queuedStartFailed,
  repositoryLabel,
  sessionHostName,
  sessionLabel,
  turnStateLabel,
} from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { cn } from "../lib";
import { shortDigest } from "../prebuild-rows";
import {
  keys,
  useCredentialHandovers,
  useHarnessCatalog,
  useHosts,
  usePersonas,
  useSession,
  useSnapshots,
  useStepNotices,
  useStopFailures,
  useTranscript,
  useTriggers,
  useTurn,
  useTurns,
} from "../queries";
import { nextOf, stepText } from "../step-notices";
import { ARCHIVABLE, SessionActionDialogs, STOPPABLE } from "./session-actions";
import { SessionCostTab } from "./session-cost";
import { SessionStartupCard } from "./session-startup";

const ROUTE = "/t/$tenantId/sessions/$sessionId/turns/$turnId";

export const SESSION_TABS = ["startup", "cost", "snapshots", "handovers", "stop-failures"] as const;
type SessionTab = (typeof SESSION_TABS)[number] | "transcript";

const TAB_LABELS: [SessionTab, string][] = [
  ["transcript", "Transcript"],
  ["startup", "Startup"],
  ["cost", "Cost"],
  ["snapshots", "Snapshots"],
  ["handovers", "Handovers"],
  ["stop-failures", "Stop failures"],
];

const SENDABLE: ReadonlySet<Session["state"]> = new Set(["Idle", "Suspended", "Stopped", "Archived", "Queued"]);
const canSend = (session: Session): boolean => SENDABLE.has(session.state) && !queuedStartFailed(session);
const IN_FLIGHT: ReadonlySet<TurnSummary["state"]> = new Set(["Offered", "Running"]);

const turnLabel = (turns: readonly TurnSummary[], turnId: string): string => {
  const index = turns.findIndex((turn) => turn.turnId === turnId);
  return index === -1 ? "Turn" : `Turn ${index + 1}`;
};

const crumbFor = (tenantId: string) => (
  <Link
    to="/t/$tenantId/sessions"
    params={{ tenantId }}
    search={{ state: [], hostId: [], trigger: [], personaId: [], q: [] }}
    className="hover:underline"
  >
    Sessions /
  </Link>
);

const SessionsLink = ({ tenantId }: { tenantId: string }) => (
  <Button
    size="sm"
    variant="outline"
    render={
      <Link
        to="/t/$tenantId/sessions"
        params={{ tenantId }}
        search={{ state: [], hostId: [], trigger: [], personaId: [], q: [] }}
      />
    }
  >
    Open Sessions
  </Button>
);

export const SessionLatestTurn = () => {
  const { tenantId, sessionId } = useParams({ from: "/t/$tenantId/sessions/$sessionId" });
  const turns = useTurns(tenantId, sessionId);
  if (turns.isPending) {
    return (
      <>
        <PageHeader title="Session" crumb={crumbFor(tenantId)} />
        <Skeleton className="h-96 w-full" />
      </>
    );
  }
  if (turns.isError) {
    return (
      <>
        <PageHeader title="Session" crumb={crumbFor(tenantId)} />
        <ProblemBlock
          error={turns.error}
          onRetry={() => void turns.refetch()}
          actions={<SessionsLink tenantId={tenantId} />}
        />
      </>
    );
  }
  const latest = turns.data.at(-1);
  if (latest === undefined) {
    return (
      <>
        <PageHeader title="Session" crumb={crumbFor(tenantId)} />
        <EmptyState
          title="This session has no turn"
          detail="A session answers its first turn when it starts. One without a turn did not start."
          action={<SessionsLink tenantId={tenantId} />}
        />
      </>
    );
  }
  return (
    <Navigate
      to="/t/$tenantId/sessions/$sessionId/turns/$turnId"
      params={{ tenantId, sessionId, turnId: latest.turnId }}
      search={{ compact: [], tab: [] }}
      replace
    />
  );
};

const TurnsColumn = ({
  tenantId,
  sessionId,
  turns,
  turnId,
  compact,
}: {
  tenantId: string;
  sessionId: string;
  turns: TurnSummary[];
  turnId: string;
  compact: ("0" | "1")[];
}) => (
  <nav aria-label="Turns" className="grid content-start gap-1 rounded-lg border bg-muted p-2">
    <h2 className="px-2 pt-1 text-sm font-semibold tracking-wide text-muted-foreground uppercase">Turns</h2>
    {turns.map((turn, index) => (
      <Link
        key={turn.turnId}
        to="/t/$tenantId/sessions/$sessionId/turns/$turnId"
        params={{ tenantId, sessionId, turnId: turn.turnId }}
        search={{ compact, tab: [] }}
        aria-current={turn.turnId === turnId ? "page" : undefined}
        className={cn(
          "grid rounded-md px-2 py-1.5 text-sm hover:bg-accent",
          turn.turnId === turnId && "bg-accent font-semibold",
        )}
      >
        <span>Turn {index + 1}</span>
        <span
          className={cn("text-sm text-muted-foreground", turn.state === "Failed" && "font-semibold text-destructive")}
        >
          {turnStateLabel(turn.state)}, {turn.lineCount} lines
        </span>
      </Link>
    ))}
  </nav>
);

const TranscriptLines = ({ prompt, lines }: { prompt: string; lines: TranscriptText[] }) => (
  <ol className="grid gap-1.5 font-mono text-sm">
    <li className="grid grid-cols-[4rem_1fr] gap-2">
      <span className="text-sm text-muted-foreground">prompt</span>
      <span className="font-semibold whitespace-pre-wrap">{prompt}</span>
    </li>
    {lines.map(({ lineSeq, text }) => (
      <li key={lineSeq} className="grid grid-cols-[4rem_1fr] gap-2">
        <span />
        <span className="break-words whitespace-pre-wrap">{text}</span>
      </li>
    ))}
  </ol>
);

const TurnFailureBlock = ({
  label,
  turn,
  fix,
}: {
  label: string;
  turn: Extract<TurnSummary, { state: "Failed" }>;
  fix: string;
}) => <ProblemCard wording={{ title: `${label} failed: ${turn.reason}`, detail: turn.detail, fix }} />;

const TranscriptPanel = ({
  tenantId,
  session,
  turn,
  label,
  compactable,
  compact,
  onCompact,
}: {
  tenantId: string;
  session: Session;
  turn: TurnSummary;
  label: string;
  compactable: boolean;
  compact: boolean;
  onCompact: (compact: boolean) => void;
}) => {
  const queryClient = useQueryClient();
  const signedOut = useSignedOut();
  const transcript = useTranscript(tenantId, session.sessionId, turn.turnId, compact);
  const detail = useTurn(tenantId, turn.turnId);
  const scroller = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(true);
  const view = transcript.data;
  const lineCount = view?.lines.length ?? 0;
  const finished = view?.finished ?? false;
  useEffect(() => {
    const element = scroller.current;
    if (element !== null && following && lineCount > 0) element.scrollTop = element.scrollHeight;
  }, [lineCount, following]);
  const jump = () => {
    setFollowing(true);
    const element = scroller.current;
    if (element !== null) element.scrollTop = element.scrollHeight;
  };
  const footer = (): ReactNode => {
    if (signedOut) return <span className="font-semibold">Reads stopped: signed out.</span>;
    if (transcript.isError) return <span className="font-semibold">Reads paused at line {view?.cursor ?? 0}.</span>;
    if (finished && session.state === "Stopping") {
      return (
        <span className="flex items-center gap-2">
          <LoaderCircleIcon className="size-4 animate-spin" aria-hidden />
          Taking the last snapshot...
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void queryClient.invalidateQueries({
                queryKey: keys.session(tenantId, session.sessionId),
                exact: true,
              })
            }
          >
            Refresh
          </Button>
        </span>
      );
    }
    if (finished) return <span className="text-muted-foreground">Finished.</span>;
    if (view?.unrecognised) {
      return <span className="font-semibold">Reads stopped: reload the page to update the dashboard.</span>;
    }
    return (
      <span className="flex items-center gap-2 font-semibold">
        <span className="size-2 rounded-full bg-primary" aria-hidden />
        Reading live
      </span>
    );
  };
  return (
    <div className="grid gap-3">
      <section aria-label={`${label} transcript`} className="grid rounded-lg border bg-card">
        <div className="flex items-center justify-between gap-3 border-b px-3 py-2">
          <div className="flex items-baseline gap-2">
            <h2 className="font-semibold">{label}</h2>
            <span role="status" className="text-sm text-muted-foreground">
              {turnStateLabel(turn.state)}, {lineCount} lines shown
            </span>
          </div>
          {compactable && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={compact} onChange={(event) => onCompact(event.target.checked)} />
              Compact
            </label>
          )}
        </div>
        <div
          ref={scroller}
          onScroll={(event) => {
            const element = event.currentTarget;
            setFollowing(element.scrollHeight - element.scrollTop - element.clientHeight < 24);
          }}
          className="max-h-[60vh] min-h-48 overflow-y-auto px-3 py-3"
        >
          {!transcript.isFetched && transcript.isFetching ? (
            <div aria-busy className="grid gap-2">
              {[0, 1, 2, 3, 4, 5].map((row) => (
                <Skeleton key={row} className="h-4" style={{ width: `${40 + ((row * 7) % 5) * 10}%` }} />
              ))}
            </div>
          ) : (
            <>
              {detail.isError && <ProblemBlock error={detail.error} onRetry={() => void detail.refetch()} />}
              <TranscriptLines prompt={detail.data?.prompt ?? ""} lines={view?.lines ?? []} />
            </>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 border-t px-3 py-2 text-sm">
          {footer()}
          <div className="flex flex-wrap justify-end gap-2">
            {(!finished || transcript.isError) && !signedOut && (
              <Button size="sm" variant="outline" onClick={() => void transcript.refetch()}>
                Resume
              </Button>
            )}
            {!following && (
              <Button size="sm" variant="ghost" onClick={jump}>
                Jump to latest
              </Button>
            )}
          </div>
        </div>
      </section>
      {transcript.isError && !signedOut && <ProblemBlock error={transcript.error} />}
      {finished && turn.state === "Failed" && (
        <TurnFailureBlock
          label={label}
          turn={turn}
          fix="Fix what the detail names, then send the next prompt to start a new turn."
        />
      )}
    </div>
  );
};

const QueuedNote = ({ label, turn }: { label: string; turn: TurnSummary }) => {
  if (turn.state === "Failed") return <TurnFailureBlock label={label} turn={turn} fix="Start a new session." />;
  return (
    <div className="rounded-lg border bg-muted p-3">
      <p className="font-semibold">Queued. No host has room for this session yet.</p>
      <p className="text-sm">It starts on its own as soon as a host has room.</p>
    </div>
  );
};

const composerHint = (session: Session): string => {
  if (queuedStartFailed(session)) return "This session never started. Start a new session.";
  if (session.state === "Queued") return "A send queues behind the first turn.";
  if (session.state === "Idle") return "Ctrl Enter sends. The session is Idle.";
  if (session.state === "Suspended") return "A send boots a fresh box from the retained disk.";
  if (session.state === "Stopped") return "A send boots a fresh box from the last snapshot.";
  if (session.state === "Archived")
    return "A send boots a fresh box with the transcript and without the old working tree.";
  if (session.state === "Stopping") return "The session takes no prompts while it stops.";
  if (session.state === "Failed") return "The repository could not be cloned. Start a new session.";
  return "Steer hands the prompt to the running turn. Send unlocks when the turn finishes.";
};

const Composer = ({
  tenantId,
  session,
  running,
  compact,
}: {
  tenantId: string;
  session: Session;
  running: TurnSummary | undefined;
  compact: ("0" | "1")[];
}) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [draft, setDraft] = useState("");
  const send = useMutation({
    mutationFn: (prompt: string) => api.sendTurn(session.sessionId, prompt),
    onSuccess: (turn) => {
      setDraft("");
      queryClient.setQueryData<TurnSummary[]>(keys.turns(tenantId, session.sessionId), (turns) => [
        ...(turns ?? []),
        turn,
      ]);
      void queryClient.invalidateQueries({ queryKey: keys.session(tenantId, session.sessionId), exact: true });
      void navigate({
        to: "/t/$tenantId/sessions/$sessionId/turns/$turnId",
        params: { tenantId, sessionId: session.sessionId, turnId: turn.turnId },
        search: { compact, tab: [] },
      });
    },
  });
  const steer = useMutation({
    mutationFn: ({ turnId, prompt }: { turnId: string; prompt: string }) => api.steerTurn(turnId, prompt),
    onSuccess: () => setDraft(""),
  });
  const sendable = canSend(session) && draft.trim() !== "" && !send.isPending;
  const steerable = running?.state === "Running" && draft.trim() !== "" && !steer.isPending;
  const submit = () => {
    if (sendable) send.mutate(draft.trim());
  };
  return (
    <div className="grid gap-2">
      <div className={cn("grid gap-2 rounded-lg border bg-card p-3", send.isError && "border-2 border-destructive")}>
        <Textarea
          aria-label="Next prompt"
          rows={3}
          disabled={session.state === "Stopping" || session.state === "Failed"}
          placeholder={canSend(session) ? "Next prompt" : "Write the next prompt while the turn runs"}
          value={draft}
          onChange={(event) => {
            send.reset();
            steer.reset();
            setDraft(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) submit();
          }}
        />
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">{composerHint(session)}</span>
          <div className="flex gap-2">
            {running?.state === "Running" && (
              <Button
                size="sm"
                variant="outline"
                disabled={!steerable}
                title="The running turn reads this after its next step and keeps working"
                onClick={() => steer.mutate({ turnId: running.turnId, prompt: draft.trim() })}
              >
                {steer.isPending ? "Steering..." : "Steer"}
              </Button>
            )}
            <Button size="sm" disabled={!sendable} onClick={submit}>
              {send.isPending ? "Sending..." : "Send"}
            </Button>
          </div>
        </div>
      </div>
      {send.isError && <ProblemBlock error={send.error} />}
      {steer.isError && <ProblemBlock error={steer.error} />}
      {steer.isSuccess && (
        <p className="text-xs text-muted-foreground">The running turn reads your steer after its next step.</p>
      )}
    </div>
  );
};

const layerText = (layer: NonNullable<Session["prebuildLayer"]>): string =>
  layer.layer === "Prebuild"
    ? `The session's files start from prebuild layer ${shortDigest(layer.layerDigest)}.`
    : `The session's files start without a prebuild: ${layer.detail}.`;

const imageText = (image: NonNullable<Session["lastTurnImage"]>): string => {
  if (image.kind === "Full") return `The latest turn boots guest image ${shortDigest(image.guestImageDigest)}.`;
  if (image.kind === "Unrecognised") return `The latest turn boots an image of kind ${UNRECOGNISED_LABEL}.`;
  return `The latest turn boots base image ${shortDigest(image.baseImageDigest)} with harness layer ${shortDigest(image.harnessLayerDigest)}.`;
};

const BootNote = ({ session }: { session: Session }) => {
  const lines = [
    session.prebuildLayer && layerText(session.prebuildLayer),
    session.lastTurnImage && imageText(session.lastTurnImage),
  ].filter((line) => line !== undefined);
  if (lines.length === 0) return null;
  return <p className="mb-4 text-sm text-muted-foreground">{lines.join(" ")}</p>;
};

const NextStepNote = ({ session }: { session: Session }) => {
  const next = nextOf(session);
  if (next === undefined) return null;
  return (
    <p className="mb-4 text-sm text-muted-foreground wrap-anywhere">
      This session {stepText(next.step, next.dueAt)}. A new turn keeps it alive.
    </p>
  );
};

const StepNotices = ({ tenantId, sessionId }: { tenantId: string; sessionId: string }) => {
  const notices = useStepNotices(tenantId, sessionId);
  if (!notices.isSuccess || notices.data.notices.length === 0) return null;
  return (
    <ul className="mb-4 grid gap-1 text-sm text-muted-foreground" aria-label="Step notices">
      {notices.data.notices.toReversed().map((notice) => (
        <li key={notice.eventId} className="wrap-anywhere">
          Notice: this session {stepText(notice.step, notice.dueAt)}.
        </li>
      ))}
    </ul>
  );
};

const ArchivedNote = () => (
  <div className="rounded-lg border bg-muted p-3">
    <p className="font-semibold">This session is archived. The transcript stays readable.</p>
    <p className="text-sm">A send starts a fresh box with the transcript and without the old working tree.</p>
  </div>
);

const UnrecognisedStateNote = () => (
  <div className="rounded-lg border bg-muted p-3">
    <p className="font-semibold">This session is in a state this dashboard does not recognise.</p>
    <p className="text-sm">The transcript stays readable. Reload the page to update the dashboard.</p>
  </div>
);

const TabPanel = ({ query, children }: { query: UseQueryResult<unknown>; children: ReactNode }) => {
  if (query.isPending) return <Skeleton className="h-40 w-full" />;
  if (query.isError) return <ProblemBlock error={query.error} onRetry={() => void query.refetch()} />;
  return children;
};

const SnapshotsTab = ({
  tenantId,
  sessionId,
  turns,
}: {
  tenantId: string;
  sessionId: string;
  turns: TurnSummary[];
}) => {
  const snapshots = useSnapshots(tenantId, sessionId);
  const rows = [...(snapshots.data ?? [])].sort((a, b) => b.snapshotSeq - a.snapshotSeq);
  return (
    <TabPanel query={snapshots}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No snapshots yet. A turn's box is snapshotted when the turn ends.
        </p>
      ) : (
        <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Seq</TableHead>
                <TableHead>Turn</TableHead>
                <TableHead>Outcome</TableHead>
                <TableHead>Uploaded</TableHead>
                <TableHead>When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((snapshot) => (
                <TableRow key={snapshot.snapshotId}>
                  <TableCell data-label="Seq">{snapshot.snapshotSeq}</TableCell>
                  <TableCell data-mobile="primary">{turnLabel(turns, snapshot.turnId)}</TableCell>
                  <TableCell data-mobile="summary">
                    <span className="flex flex-wrap items-center gap-2">
                      <SnapshotOutcomeBadge state={snapshot.outcome.state} />
                      {snapshot.outcome.state === "Failed" && (
                        <span className="text-sm">
                          {snapshot.outcome.reason}: {snapshot.outcome.detail}
                        </span>
                      )}
                    </span>
                  </TableCell>
                  <TableCell data-label="Uploaded">
                    {snapshot.outcome.state === "Stored"
                      ? formatMib(Math.round((snapshot.outcome.uploadedBytes / 1024 ** 2) * 10) / 10)
                      : ""}
                  </TableCell>
                  <TableCell data-label="When">{formatTime(snapshot.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </TabPanel>
  );
};

const HandoversTab = ({
  tenantId,
  sessionId,
  turns,
  hostNameOf,
}: {
  tenantId: string;
  sessionId: string;
  turns: TurnSummary[];
  hostNameOf: (hostId: string) => string;
}) => {
  const handovers = useCredentialHandovers(tenantId, sessionId);
  const rows = [...(handovers.data ?? [])].reverse();
  return (
    <TabPanel query={handovers}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No credential handovers yet.</p>
      ) : (
        <div className="grid gap-2">
          <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Turn</TableHead>
                  <TableHead>Variables handed over</TableHead>
                  <TableHead>Repository token</TableHead>
                  <TableHead>Host</TableHead>
                  <TableHead>When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((handover) => (
                  <TableRow key={handover.credentialHandoverId}>
                    <TableCell data-mobile="primary">{turnLabel(turns, handover.turnId)}</TableCell>
                    <TableCell data-label="Variables handed over" className="font-mono text-[13px]">
                      {handover.variableNames.join(", ")}
                    </TableCell>
                    <TableCell data-mobile="summary">{handover.repositoryCredentialSource}</TableCell>
                    <TableCell data-label="Host">{hostNameOf(handover.hostId)}</TableCell>
                    <TableCell data-label="When">{formatTime(handover.createdAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="text-xs text-muted-foreground">Names only. Values are never recorded or shown.</p>
        </div>
      )}
    </TabPanel>
  );
};

const StopFailuresTab = ({ tenantId, sessionId }: { tenantId: string; sessionId: string }) => {
  const failures = useStopFailures(tenantId, sessionId);
  const rows = [...(failures.data ?? [])].reverse();
  return (
    <TabPanel query={failures}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No stop failures.</p>
      ) : (
        <div className="grid gap-2">
          <div data-mobile-table="true" className="w-full overflow-x-auto rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reason</TableHead>
                  <TableHead>Detail</TableHead>
                  <TableHead>When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((failure) => (
                  <TableRow key={failure.stopFailureId}>
                    <TableCell data-mobile="primary">{failure.reason}</TableCell>
                    <TableCell data-label="Detail" className="whitespace-normal">
                      {failure.detail}
                    </TableCell>
                    <TableCell data-label="When">{formatTime(Date.parse(failure.failedAt))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="text-sm">A failed stop returns the session to Idle. Stop again once the host is Online.</p>
        </div>
      )}
    </TabPanel>
  );
};

const SessionTabs = ({ tab, onPick }: { tab: SessionTab; onPick: (tab: SessionTab) => void }) => (
  <div role="tablist" aria-label="Session" className="mb-4 grid grid-cols-3 gap-1 border-b sm:flex">
    {TAB_LABELS.map(([value, label]) => (
      <button
        key={value}
        type="button"
        role="tab"
        aria-selected={tab === value}
        onClick={() => onPick(value)}
        className={cn(
          "-mb-px border-b-2 px-1 py-2 text-sm whitespace-nowrap sm:px-3",
          tab === value ? "border-primary font-semibold" : "border-transparent text-muted-foreground",
        )}
      >
        {label}
      </button>
    ))}
  </div>
);

export const SessionDetailScreen = () => {
  const { tenantId, sessionId, turnId } = useParams({ from: ROUTE });
  const search = useSearch({ from: ROUTE });
  const dialog = useHashDialog();
  const navigate = useNavigate({ from: ROUTE });
  const session = useSession(tenantId, sessionId);
  const turns = useTurns(tenantId, sessionId);
  const personas = usePersonas(tenantId);
  const hosts = useHosts(tenantId);
  const catalog = useHarnessCatalog(tenantId);
  const triggers = useTriggers(tenantId);
  const crumb = crumbFor(tenantId);
  if (session.isPending || turns.isPending || catalog.isPending) {
    return (
      <>
        <PageHeader title="Session" crumb={crumb} />
        <div className="grid gap-3 md:grid-cols-[10rem_1fr]">
          <Skeleton className="h-48" />
          <Skeleton className="h-96" />
        </div>
      </>
    );
  }
  if (session.isError || turns.isError || catalog.isError) {
    const failed = session.isError ? session : turns.isError ? turns : catalog;
    return (
      <>
        <PageHeader title="Session" crumb={crumb} />
        <ProblemBlock
          error={failed.error}
          onRetry={() => void failed.refetch()}
          actions={<SessionsLink tenantId={tenantId} />}
        />
      </>
    );
  }
  const data = session.data;
  const turnList = turns.data;
  const turn = turnList.find((item) => item.turnId === turnId);
  const tab: SessionTab = search.tab[0] ?? "transcript";
  const compactable = catalog.data.some((entry) => entry.harness === data.harness && entry.compactTranscript);
  const compact = compactable && search.compact[0] !== "0";
  const label = turnLabel(turnList, turnId);
  const hostNameOf = (hostId: string) => hostName(hosts.data ?? [], hostId);
  const actions =
    data.state === "Archived" || data.state === "Unrecognised" ? undefined : (
      <>
        <Button
          variant="outline"
          disabled={!ARCHIVABLE.has(data.state)}
          title={ARCHIVABLE.has(data.state) ? undefined : "Wait until the session reads Idle, Suspended or Stopped"}
          onClick={() => void navigate({ search: (current) => current, hash: "archive" })}
        >
          Archive
        </Button>
        {(STOPPABLE.has(data.state) || data.state === "Running") && (
          <Button variant="destructive" onClick={() => void navigate({ search: (current) => current, hash: "stop" })}>
            {data.state === "Running" ? "Cancel turn and stop" : "Stop session"}
          </Button>
        )}
      </>
    );
  const transcriptTab = () => {
    if (turn === undefined) {
      return (
        <EmptyState
          title="No such turn in this session"
          detail={`Turn ${turnId} is not one of this session's turns.`}
          action={
            <Button render={<Link to="/t/$tenantId/sessions/$sessionId" params={{ tenantId, sessionId }} />}>
              Open the latest turn
            </Button>
          }
        />
      );
    }
    return (
      <div className="grid gap-3 md:grid-cols-[10rem_1fr]">
        <TurnsColumn
          tenantId={tenantId}
          sessionId={sessionId}
          turns={turnList}
          turnId={turnId}
          compact={search.compact}
        />
        <div className="grid min-w-0 content-start gap-3">
          <SessionStartupCard tenantId={tenantId} session={data} turns={turnList} turnId={turnId} />
          {data.state === "Queued" ? (
            <QueuedNote label={label} turn={turn} />
          ) : (
            <TranscriptPanel
              key={`${turnId}-${compact}`}
              tenantId={tenantId}
              session={data}
              turn={turn}
              label={label}
              compactable={compactable}
              compact={compact}
              onCompact={(next) =>
                void navigate({ search: (current) => ({ ...current, compact: [next ? "1" : "0"] }), replace: true })
              }
            />
          )}
          {data.state === "Archived" && <ArchivedNote />}
          {data.state === "Unrecognised" ? (
            <UnrecognisedStateNote />
          ) : (
            <Composer
              tenantId={tenantId}
              session={data}
              running={turnList.find((turn) => IN_FLIGHT.has(turn.state))}
              compact={search.compact}
            />
          )}
        </div>
      </div>
    );
  };
  return (
    <>
      <PageHeader title={sessionLabel(data)} crumb={crumb} detail={<SessionId session={data} />} actions={actions} />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <SessionStateBadge state={data.state} />
        <span className="min-w-0 wrap-anywhere">
          {repositoryLabel(data.repository)} / {personaName(personas.data ?? [], data.personaId)} /{" "}
          {HARNESS_LABELS[data.harness]} {data.harnessVersion} / {data.model} /{" "}
          {sessionHostName(hosts.data ?? [], data)}
        </span>
      </div>
      <TriggerOriginNote tenantId={tenantId} startedBy={data.startedBy} triggers={triggers.data ?? []} />
      <BootNote session={data} />
      <NextStepNote session={data} />
      <StepNotices tenantId={tenantId} sessionId={sessionId} />
      {personas.isError && (
        <ProblemBlock className="mb-4" error={personas.error} onRetry={() => void personas.refetch()} />
      )}
      {triggers.isError && (
        <ProblemBlock className="mb-4" error={triggers.error} onRetry={() => void triggers.refetch()} />
      )}
      <SessionTabs
        tab={tab}
        onPick={(next) =>
          void navigate({ search: (current) => ({ ...current, tab: next === "transcript" ? [] : [next] }) })
        }
      />
      {tab === "transcript" && transcriptTab()}
      {tab === "startup" && <SessionStartupCard tenantId={tenantId} session={data} turns={turnList} />}
      {tab === "cost" && <SessionCostTab tenantId={tenantId} session={data} turns={turnList} />}
      {tab === "snapshots" && <SnapshotsTab tenantId={tenantId} sessionId={sessionId} turns={turnList} />}
      {tab === "handovers" && (
        <HandoversTab tenantId={tenantId} sessionId={sessionId} turns={turnList} hostNameOf={hostNameOf} />
      )}
      {tab === "stop-failures" && <StopFailuresTab tenantId={tenantId} sessionId={sessionId} />}
      <SessionActionDialogs
        tenantId={tenantId}
        sessionId={sessionId}
        action={dialog.isOpen("stop") ? "stop" : dialog.isOpen("archive") ? "archive" : null}
        running={data.state === "Running"}
        queued={data.state === "Queued"}
        onClose={dialog.close}
        onDeleted={() =>
          void navigate({
            to: "/t/$tenantId/sessions",
            params: { tenantId },
            search: { state: [], hostId: [], trigger: [], personaId: [], q: [] },
          })
        }
      />
    </>
  );
};
