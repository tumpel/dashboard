import { ChevronDownIcon } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { type SessionSummary, TURN_PAGE_SIZE, type TurnPage, type TurnSummary } from "../api/port";
import { ProblemBlock } from "../components/problem-block";
import { Button } from "../components/ui/button";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerViewport,
  useMessageScroller,
} from "../components/ui/message-scroller";
import { Skeleton } from "../components/ui/skeleton";
import { useLiveState, useNow } from "../context";
import { relativeTime } from "../fleet";
import { cn } from "../lib";
import { turnWorkOf } from "../preview-contract";
import { useOlderTurns, useTurn, useTurnReads, useWhoami } from "../queries";
import { isUnfinished } from "../session-view";
import { blocksOf, earlierText, senderOf, type TranscriptView, timeSpent, turnParts, workText } from "../transcript";
import { MessageBlock } from "./transcript-messages";
import { failureTitle, StoppedNote } from "./turn-failure";
import { WaitingPrompt } from "./waiting-prompt";

const ACTIVITY: Partial<Record<SessionSummary["state"], string>> = {
  Starting: "Starting...",
  Running: "Working...",
  Stopping: "Saving the files, then stopping...",
};

const RawTurn = ({
  title,
  prompt,
  view,
}: {
  title: string;
  prompt: string | undefined;
  view: TranscriptView | undefined;
}) => (
  <section className="grid grid-cols-[minmax(0,1fr)] gap-2">
    <h2 className="text-xs text-faint">{title}</h2>
    <ol className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-lg border bg-card p-3 font-mono text-xs">
      <li className="font-semibold wrap-anywhere whitespace-pre-wrap">{prompt}</li>
      {view?.lines.map(({ lineSeq, text }) => (
        <li key={lineSeq} className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-2">
          <span className="text-faint tabular-nums">{lineSeq}</span>
          <span className="wrap-anywhere whitespace-pre-wrap">{text}</span>
        </li>
      ))}
    </ol>
  </section>
);

type Reads = ReturnType<typeof useTurnReads>;

const isSettled = ({ prompt, steers, transcript }: Reads[number]): boolean =>
  !prompt.isPending && steers?.isPending !== true && (transcript.isError || transcript.data?.drained === true);

const rawTitleOf = ({ createdAt }: TurnSummary, now: number): string => `Started ${relativeTime(createdAt, now)}`;

const BLOCKS_KEPT_LIVE = 6;

const WorkLine = ({ open, text, onToggle }: { open: boolean; text: string; onToggle: () => void }) => (
  <button
    type="button"
    aria-expanded={open}
    onClick={onToggle}
    className="flex w-full max-w-2xl items-center gap-2 rounded-lg border bg-background/50 px-3 py-2 text-left text-xs text-muted-foreground tabular-nums outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
  >
    <span className="flex-1">{text}</span>
    <ChevronDownIcon className={cn("size-3.5 shrink-0 text-faint", open && "rotate-180")} aria-hidden />
  </button>
);

const TurnItems = ({
  turn,
  reads: { prompt, steers, transcript },
  principalId,
  now,
  rawTitle,
  cancellable,
  failureNoted,
  children,
}: {
  turn: TurnSummary;
  reads: Reads[number];
  principalId: string | undefined;
  now: number;
  rawTitle: string | null;
  cancellable: boolean;
  failureNoted: boolean;
  children?: ReactNode;
}) => {
  const { turnId, sessionId, createdAt, state } = turn;
  const sender = senderOf(turn.sender, { principalId, sessionId });
  const work = useMemo(() => turnWorkOf(turn), [turn]);
  const connected = useLiveState().state === "Live";
  const finished = work !== undefined;
  const lines = transcript.data?.lines;
  const parts = useMemo(
    () =>
      turnParts(
        blocksOf({
          turnId,
          prompt: prompt.data?.prompt,
          promptedAt: createdAt,
          steers: steers?.data ?? [],
          lines: lines ?? [],
        }),
        work,
      ),
    [turnId, createdAt, work, prompt.data, steers?.data, lines],
  );
  const [kept] = useState(() => (state === "Running" ? Math.max(0, parts.work.length - BLOCKS_KEPT_LIVE) : 0));
  const [watched] = useState(!finished);
  const [choice, setChoice] = useState<"Open" | "Folded" | null>(null);
  const foldsAll = finished && (choice === "Folded" || !watched);
  const from = choice === "Open" ? 0 : foldsAll ? parts.work.length : kept;
  const summary = work === undefined ? earlierText(parts.work.slice(0, kept)) : workText(work);
  const failed = [prompt, steers, transcript].find((read) => read?.isError);
  const show = (blocks: typeof parts.work, live = false) =>
    blocks.map((block, index) => (
      <MessageScrollerItem key={block.id} messageId={block.id}>
        <MessageBlock block={block} turn={turn} sender={sender} now={now} live={live && index === blocks.length - 1} />
      </MessageScrollerItem>
    ));
  return (
    <>
      {rawTitle === null ? (
        <>
          {show(parts.prompt)}
          {(kept > 0 || finished) && lines !== undefined && (
            <MessageScrollerItem messageId={`${turnId}-work`}>
              {parts.work.length === 0 ? (
                <p className="px-3 text-xs text-faint tabular-nums">{summary}</p>
              ) : (
                <WorkLine open={from === 0} text={summary} onToggle={() => setChoice(from === 0 ? "Folded" : "Open")} />
              )}
            </MessageScrollerItem>
          )}
          {show(parts.work.slice(from), state === "Running" && connected)}
          {show(parts.answer)}
        </>
      ) : (
        <MessageScrollerItem messageId={turnId}>
          <RawTurn title={rawTitle} prompt={prompt.data?.prompt} view={transcript.data} />
        </MessageScrollerItem>
      )}
      {turn.state === "Offered" && cancellable && (
        <MessageScrollerItem>
          <WaitingPrompt turn={turn} />
        </MessageScrollerItem>
      )}
      {failed !== undefined && (
        <MessageScrollerItem>
          <ProblemBlock error={failed.error} onRetry={() => void failed.refetch()} />
        </MessageScrollerItem>
      )}
      {transcript.data?.unrecognised === true && (
        <MessageScrollerItem>
          <p className="px-3 text-sm">
            This dashboard cannot read the rest of this turn. Reload the page to update the dashboard.
          </p>
        </MessageScrollerItem>
      )}
      {turn.state === "Failed" && failureNoted && (
        <MessageScrollerItem>
          {turn.reason === "Cancelled" ? (
            <StoppedNote turn={turn} principalId={principalId} />
          ) : (
            <p className="px-3 text-xs text-destructive">
              {failureTitle(turn.reason)}. {turn.detail}
            </p>
          )}
        </MessageScrollerItem>
      )}
      {children}
    </>
  );
};

const LoadingTurns = ({ label }: { label: string }) => (
  <div role="status" className="grid max-w-4xl gap-3 pb-5">
    <p className="px-3 text-xs text-faint">{label}</p>
    <Skeleton className="h-14 w-3/5 justify-self-end rounded-lg" />
    <Skeleton className="h-9 w-4/5 rounded-lg" />
    <Skeleton className="h-9 w-2/3 rounded-lg" />
  </div>
);

const EarlierTurns = ({ ready, onSeen }: { ready: boolean; onSeen: () => void }) => {
  const loader = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const seen = useRef(onSeen);
  seen.current = onSeen;
  useEffect(() => {
    const target = loader.current;
    const viewport = target?.closest("[data-slot=message-scroller-viewport]");
    if (target === null || viewport == null || !ready) return;
    const observer = new IntersectionObserver((entries) => setInView(entries.at(-1)?.isIntersecting === true));
    const watch = () => observer.observe(target);
    if (viewport.scrollTop > 0 || viewport.scrollHeight <= viewport.clientHeight) watch();
    else viewport.addEventListener("scroll", watch, { once: true });
    return () => {
      viewport.removeEventListener("scroll", watch);
      observer.disconnect();
      setInView(false);
    };
  }, [ready]);
  useEffect(() => {
    if (ready && inView) seen.current();
  }, [ready, inView]);
  return (
    <div ref={loader}>
      <LoadingTurns label="Loading earlier turns..." />
    </div>
  );
};

const OpenAtMessage = ({ messageId, live }: { messageId: string; live: boolean }) => {
  const { scrollToMessage } = useMessageScroller();
  const [follows] = useState(live);
  useEffect(() => {
    if (follows) return;
    const frame = requestAnimationFrame(() => scrollToMessage(messageId));
    return () => cancelAnimationFrame(frame);
  }, [follows, scrollToMessage, messageId]);
  return null;
};

const Frame = ({ children }: { children: ReactNode }) => (
  <MessageScroller className="mt-1.5 min-h-0 flex-1 desktop:mt-3">
    <MessageScrollerViewport aria-label="Transcript" className="px-4 pt-3 desktop:px-8">
      {children}
    </MessageScrollerViewport>
    <MessageScrollerButton />
  </MessageScroller>
);

const LoadingTranscript = () => (
  <div className="flex-1 px-4 pt-3 desktop:px-8">
    <LoadingTurns label="Loading the transcript..." />
  </div>
);

const Activity = ({ session, turn, now }: { session: SessionSummary; turn: TurnSummary | undefined; now: number }) => {
  const live = useLiveState();
  const activity = ACTIVITY[session.state];
  if (activity === undefined) return null;
  return (
    <div role="status" className="flex min-h-6 items-center gap-2 px-3 text-xs text-muted-foreground">
      {live.state === "Live" ? (
        <>
          <span className="size-2 rounded-full bg-live motion-safe:animate-pulse" aria-hidden />
          <span>
            {activity}
            {turn !== undefined && (
              <span className="text-faint tabular-nums"> {timeSpent(Math.max(0, now - turn.createdAt))}</span>
            )}
          </span>
        </>
      ) : (
        <>
          <span className="size-2 rounded-full bg-faint" aria-hidden />
          Reconnecting
        </>
      )}
    </div>
  );
};

const ONE_TURN_NOTE = "one-turn-note";

const TurnNote = ({ children, onWhole }: { children: string; onWhole: () => void }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 text-sm text-muted-foreground">
    <p>{children}</p>
    <Button size="sm" variant="secondary" onClick={onWhole}>
      Show the whole session
    </Button>
  </div>
);

const OneTurn = ({
  tenantId,
  turn,
  compact,
  onWhole,
}: {
  tenantId: string;
  turn: TurnSummary;
  compact: boolean;
  onWhole: () => void;
}) => {
  const now = useNow();
  const whoami = useWhoami(tenantId);
  const [reads] = useTurnReads(tenantId, turn.sessionId, [turn], compact);
  if (reads === undefined || !isSettled(reads)) return <LoadingTranscript />;
  return (
    <Frame>
      <MessageScrollerContent className="max-w-4xl gap-5 pb-4">
        <MessageScrollerItem messageId={ONE_TURN_NOTE}>
          <TurnNote onWhole={onWhole}>This is one turn of the session.</TurnNote>
        </MessageScrollerItem>
        <TurnItems
          turn={turn}
          reads={reads}
          principalId={whoami.data?.principal.principalId}
          now={now}
          cancellable={false}
          rawTitle={compact ? null : rawTitleOf(turn, now)}
          failureNoted
        />
      </MessageScrollerContent>
      <OpenAtMessage messageId={ONE_TURN_NOTE} live={false} />
    </Frame>
  );
};

const LinkedTurn = ({
  tenantId,
  sessionId,
  turns,
  turnId,
  compact,
  onWhole,
}: {
  tenantId: string;
  sessionId: string;
  turns: TurnPage;
  turnId: string;
  compact: boolean;
  onWhole: () => void;
}) => {
  const turn = useTurn(tenantId, turnId);
  if (turn.isPending) return <LoadingTranscript />;
  if (turn.data?.sessionId === sessionId)
    return (
      <OneTurn
        tenantId={tenantId}
        turn={turns.items.find((listed) => listed.turnId === turnId) ?? turn.data}
        compact={compact}
        onWhole={onWhole}
      />
    );
  return (
    <div className="grid flex-1 content-start gap-5 px-4 pt-3 desktop:px-8">
      <TurnNote onWhole={onWhole}>
        {turn.isError
          ? "The turn in this address could not be read."
          : "The turn in this address is not part of this session."}
      </TurnNote>
      {turn.isError && <ProblemBlock error={turn.error} onRetry={() => void turn.refetch()} />}
    </div>
  );
};

const stepBack = (newestFirst: readonly TurnSummary[], from: string | undefined): string | undefined => {
  const oldest = newestFirst.findIndex(({ turnId }) => turnId === from) + TURN_PAGE_SIZE;
  return newestFirst[Math.min(oldest, newestFirst.length - 1)]?.turnId;
};

const SessionTurns = ({
  tenantId,
  session,
  turns,
  target,
  compact,
  ending,
}: {
  tenantId: string;
  session: SessionSummary;
  turns: TurnPage;
  target: string | undefined;
  compact: boolean;
  ending: ReactNode;
}) => {
  const now = useNow();
  const whoami = useWhoami(tenantId);
  const older = useOlderTurns(tenantId, session.sessionId);
  const [oldestAsked, setOldestAsked] = useState(() => {
    const opening = new Set([target, session.lastTurnId]);
    return (turns.items.findLast((turn) => opening.has(turn.turnId) || isUnfinished(turn)) ?? turns.items[0])?.turnId;
  });
  const listed = turns.items.toReversed();
  const first = Math.max(
    0,
    listed.findIndex(({ turnId }) => turnId === oldestAsked),
  );
  const newest = listed.at(-1);
  const reads = useTurnReads(tenantId, session.sessionId, listed.slice(first), compact);
  const settled = reads.map(isSettled);
  const [opened, setOpened] = useState(false);
  if (!opened && (target === undefined ? settled.at(-1) === true : settled.every(Boolean))) setOpened(true);
  const end = settled.lastIndexOf(true) + 1;
  const start = settled.lastIndexOf(false, end - 1) + 1;
  const { nextCursor } = turns;
  const hasEarlier = first > 0 || nextCursor !== null;
  const failedEarlier = older.isError && nextCursor !== null;
  const askEarlier = () => {
    const showBefore = (known: readonly TurnSummary[]) => setOldestAsked(stepBack(known, listed[first]?.turnId));
    if (first > 0) showBefore(turns.items);
    else if (nextCursor !== null) older.mutate(nextCursor, { onSuccess: showBefore });
  };

  if (listed.length === 0) {
    return <p className="flex-1 px-7 pt-3 text-sm text-muted-foreground md:px-11">This session has no turn yet.</p>;
  }
  if (!opened || end === 0) return <LoadingTranscript />;
  return (
    <Frame>
      {failedEarlier && <ProblemBlock className="mb-5 max-w-4xl" error={older.error} onRetry={askEarlier} />}
      {!failedEarlier && (start > 0 || hasEarlier) && (
        <EarlierTurns ready={start === 0 && hasEarlier && !older.isPending} onSeen={askEarlier} />
      )}
      {start === 0 && !hasEarlier && listed.length > TURN_PAGE_SIZE && (
        <p className="px-3 pb-5 text-xs text-faint">This is where the session started.</p>
      )}
      <MessageScrollerContent className="max-w-4xl gap-5 pb-4">
        {listed.slice(first + start, first + end).map((turn, position) => {
          const read = reads[start + position];
          if (read === undefined) return null;
          return (
            <TurnItems
              key={turn.turnId}
              turn={turn}
              reads={read}
              principalId={whoami.data?.principal.principalId}
              now={now}
              cancellable={session.state !== "Queued" && session.state !== "Starting"}
              rawTitle={compact ? null : rawTitleOf(turn, now)}
              failureNoted={
                turn.turnId !== session.lastTurnId ||
                session.state === "Archived" ||
                (turn.state === "Failed" && turn.reason === "Cancelled")
              }
            >
              {turn.state === "Running" && <Activity session={session} turn={turn} now={now} />}
            </TurnItems>
          );
        })}
        {!listed.some(({ state }) => state === "Running") && <Activity session={session} turn={undefined} now={now} />}
        {ending}
      </MessageScrollerContent>
      {target !== undefined && (
        <OpenAtMessage
          key={target}
          messageId={target}
          live={target === newest?.turnId && (newest.state === "Running" || newest.state === "Offered")}
        />
      )}
    </Frame>
  );
};

export const Transcript = ({
  tenantId,
  session,
  turns,
  target,
  compact,
  ending,
  onWhole,
}: {
  tenantId: string;
  session: SessionSummary;
  turns: TurnPage;
  target: string | undefined;
  compact: boolean;
  ending: ReactNode;
  onWhole: () => void;
}) => {
  const [alone] = useState(!turns.items.slice(0, TURN_PAGE_SIZE).some(({ turnId }) => turnId === target));
  if (alone && target !== undefined) {
    return (
      <LinkedTurn
        tenantId={tenantId}
        sessionId={session.sessionId}
        turns={turns}
        turnId={target}
        compact={compact}
        onWhole={onWhole}
      />
    );
  }
  return (
    <SessionTurns
      tenantId={tenantId}
      session={session}
      turns={turns}
      target={target}
      compact={compact}
      ending={ending}
    />
  );
};
