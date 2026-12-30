import { useQueries } from "@tanstack/react-query";
import { ChevronDownIcon } from "lucide-react";
import { type MouseEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { type LiveStatus, type SessionSummary, TURN_PAGE_SIZE, type TurnPage, type TurnSummary } from "../api/port";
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
import { useLiveStatus, useNow, useTenantApi } from "../context";
import { relativeTime } from "../fleet";
import { cn } from "../lib";
import { useOlderTurns, useTurn, useWhoami } from "../queries";
import { isUnfinished, mayNeverHaveRun } from "../session-view";
import {
  blocksOf,
  EMPTY_TRANSCRIPT,
  earlierText,
  endBlocksOf,
  holdsMessage,
  lastWorkOf,
  senderOf,
  type TranscriptBlock,
  type TranscriptView,
  turnParts,
  workText,
} from "../transcript";
import { answerOptions, steersOptions, transcriptOptions, turnOptions } from "../transcript-queries";
import { MessageBlock } from "./transcript-messages";
import { CancelledRetry, EarlierEnding } from "./turn-endings";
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

interface TranscriptRead {
  data: TranscriptView | undefined;
  error: Error | null;
  refetch: () => unknown;
}

const NOTHING_TO_READ: TranscriptRead = {
  data: { ...EMPTY_TRANSCRIPT, drained: true },
  error: null,
  refetch: () => undefined,
};

type TurnPart = "Whole" | "End" | "Answer";

const useTurnReads = (tenantId: string, sessionId: string, turns: readonly TurnSummary[], compact: boolean) => {
  const api = useTenantApi(tenantId);
  const [whole, setWhole] = useState<ReadonlySet<string>>(new Set());
  const readWhole = (turnIds: string[]) => setWhole((known) => new Set([...known, ...turnIds]));
  const unended = turns.filter(({ turnId, work }) => work === undefined && !whole.has(turnId));
  if (unended.length > 0) readWhole(unended.map(({ turnId }) => turnId));
  const prompts = useQueries({ queries: turns.map(({ turnId }) => turnOptions(api, tenantId, turnId)) });
  const steers = useQueries({
    queries: compact
      ? turns.map((turn) => ({
          ...steersOptions(api, tenantId, turn.turnId),
          ...(turn.state === "Offered" && { enabled: false, initialData: [] }),
        }))
      : [],
  });
  const wholes = useQueries({
    queries: turns.map((turn) => ({
      ...transcriptOptions(
        api,
        tenantId,
        sessionId,
        turn.turnId,
        compact,
        compact && turn.work === undefined ? turn.lineCount : 0,
      ),
      enabled: !compact || turn.work === undefined || whole.has(turn.turnId),
      ...(mayNeverHaveRun(turn) && { enabled: false, initialData: { ...EMPTY_TRANSCRIPT, drained: true } }),
    })),
  });
  const answers = useQueries({
    queries: turns.map(({ turnId, work }) => ({
      ...answerOptions(api, tenantId, sessionId, turnId, work?.answerLineSeq ?? 1),
      enabled: compact && work?.answerLineSeq !== undefined && !whole.has(turnId),
    })),
  });
  const transcriptOf = (
    turn: TurnSummary,
    index: number,
  ): { transcript: TranscriptRead | undefined; part: TurnPart } => {
    const transcript = wholes[index];
    if (transcript?.data?.beginning !== undefined) return { transcript, part: "End" };
    if (!compact || turn.work === undefined || transcript?.data?.drained) return { transcript, part: "Whole" };
    const answer = turn.work.answerLineSeq === undefined ? NOTHING_TO_READ : answers[index];
    if (!transcript?.isError) return { transcript: answer, part: "Answer" };
    const { error, refetch } = transcript;
    return { transcript: { data: answer?.data, error, refetch }, part: "Answer" };
  };
  const reads = turns.flatMap((turn, index) => {
    const prompt = prompts[index];
    const { transcript, part } = transcriptOf(turn, index);
    if (prompt === undefined || transcript === undefined) return [];
    return [{ prompt, steers: steers[index], transcript, part }];
  });
  return { reads, readWhole };
};

type TurnRead = ReturnType<typeof useTurnReads>["reads"][number];

const isReadable = ({ prompt, steers, transcript, part }: TurnRead): boolean =>
  !prompt.isPending &&
  steers?.isPending !== true &&
  (transcript.error !== null || transcript.data?.drained === true || part === "End");

const lacksStart = ({ work, state }: TurnSummary, read: TurnRead | undefined): boolean =>
  read?.part === "End" && work === undefined && state !== "Running";

const isEndingNoted = ({ turnId }: TurnSummary, { lastTurn }: SessionSummary): boolean => turnId !== lastTurn.turnId;

const rawTitleOf = ({ createdAt }: TurnSummary, now: number): string => `Started ${relativeTime(createdAt, now)}`;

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

const BLOCKS_SHOWN_WHILE_RUNNING = 6;

const TurnMessages = ({
  turn,
  read,
  principalId,
  now,
  onOpenSteps,
}: {
  turn: TurnSummary;
  read: TurnRead;
  principalId: string | undefined;
  now: number;
  onOpenSteps: () => void;
}) => {
  const { turnId, sessionId, createdAt, state, work } = turn;
  const { prompt, steers, transcript, part } = read;
  const startMissing = lacksStart(turn, read);
  const { lines = EMPTY_TRANSCRIPT.lines, outcomes = EMPTY_TRANSCRIPT.outcomes } = transcript.data ?? {};
  const connected = useLiveStatus().state === "Live";
  const parts = useMemo(
    () =>
      turnParts(
        (part === "End" ? endBlocksOf : blocksOf)({
          turnId,
          prompt: prompt.data?.prompt,
          promptedAt: createdAt,
          steers: steers?.data ?? [],
          lines,
          outcomes,
        }),
        work,
      ),
    [turnId, createdAt, work, prompt.data, steers?.data, lines, outcomes, part],
  );
  const [opensAt] = useState(() => {
    if (state !== "Running") return undefined;
    return (parts.steps.at(-BLOCKS_SHOWN_WHILE_RUNNING) ?? (part === "End" ? parts.steps[0] : undefined))?.id;
  });
  const earlier =
    opensAt === undefined
      ? 0
      : Math.max(
          0,
          parts.steps.findIndex((block) => holdsMessage(block, opensAt)),
        );
  const hasEarlier = earlier > 0 || (part === "End" && !startMissing);
  const [choice, setChoice] = useState<"Open" | "Folded" | undefined>(work === undefined ? undefined : "Folded");
  const open = choice === "Open" || (choice === undefined && !hasEarlier);
  const shown = choice === "Folded" ? [] : parts.steps.slice(open ? 0 : earlier);
  const hasSteps =
    part === "Answer" ? (work?.toolCalls ?? 0) > 0 || (steers?.data ?? []).length > 0 : parts.steps.length > 0;
  const summary =
    work === undefined ? earlierText(part === "End" ? [] : parts.steps.slice(0, earlier)) : workText(work);
  const running = state === "Running" && connected ? lastWorkOf(shown) : undefined;
  const toggle = () => {
    setChoice(open ? "Folded" : "Open");
    if (!open) onOpenSteps();
  };
  const show = (blocks: TranscriptBlock[]) =>
    blocks.map((block) => (
      <MessageScrollerItem key={block.id} messageId={block.id}>
        <MessageBlock
          block={block}
          turn={turn}
          sender={senderOf(turn.sender, { principalId, sessionId })}
          age={"at" in block && block.at !== undefined ? relativeTime(Math.min(block.at, now), now) : undefined}
          live={block === running}
        />
      </MessageScrollerItem>
    ));
  return (
    <>
      {!startMissing && show(parts.prompt)}
      {(work !== undefined || hasEarlier) && (
        <MessageScrollerItem messageId={`${turnId}-work`}>
          {hasSteps ? (
            <WorkLine open={open} text={summary} onToggle={toggle} />
          ) : (
            <p className="px-3 text-xs text-faint tabular-nums">{summary}</p>
          )}
        </MessageScrollerItem>
      )}
      {open && part !== "Whole" && !startMissing && transcript.error === null && (
        <MessageScrollerItem>
          <div role="status" className="grid max-w-2xl gap-3">
            <span className="sr-only">Loading the steps...</span>
            <Skeleton className="h-9 w-4/5 rounded-lg" />
            <Skeleton className="h-28 rounded-lg" />
          </div>
        </MessageScrollerItem>
      )}
      {show(shown)}
      {show(parts.answer)}
    </>
  );
};

const TurnItems = ({
  turn,
  read,
  principalId,
  now,
  compact,
  cancellable,
  endingNoted,
  onOpenSteps,
  children,
}: {
  turn: TurnSummary;
  read: TurnRead;
  principalId: string | undefined;
  now: number;
  compact: boolean;
  cancellable: boolean;
  endingNoted: boolean;
  onOpenSteps: () => void;
  children?: ReactNode;
}) => {
  const { prompt, steers, transcript } = read;
  const failed = [prompt, steers, transcript].find((each) => each !== undefined && each.error !== null);
  return (
    <>
      {compact ? (
        <TurnMessages turn={turn} read={read} principalId={principalId} now={now} onOpenSteps={onOpenSteps} />
      ) : (
        <MessageScrollerItem messageId={turn.turnId}>
          <RawTurn title={rawTitleOf(turn, now)} prompt={prompt.data?.prompt} view={transcript.data} />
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
      {turn.state === "Failed" && (endingNoted || turn.reason === "Cancelled") && (
        <MessageScrollerItem>
          <EarlierEnding turn={turn} principalId={principalId} />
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

const LoadingStart = () => (
  <div className="flex min-h-[calc(100%-4rem)] flex-col justify-end">
    <LoadingTurns label="Loading the earlier steps..." />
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

const OpenAtMessage = ({
  messageId,
  align = "start",
  live,
}: {
  messageId: string;
  align?: "start" | "end";
  live: boolean;
}) => {
  const { scrollToMessage } = useMessageScroller();
  const [opening] = useState({ messageId, align, live });
  useEffect(() => {
    if (opening.live) return;
    const frame = requestAnimationFrame(() => scrollToMessage(opening.messageId, { align: opening.align }));
    return () => cancelAnimationFrame(frame);
  }, [opening, scrollToMessage]);
  return null;
};

const Frame = ({ children }: { children: ReactNode }) => {
  const { scrollToMessage } = useMessageScroller();
  const holdWhatOpens = ({ target, currentTarget }: MouseEvent<HTMLDivElement>) => {
    if (!(target instanceof Element)) return;
    const message = target.closest("[aria-expanded]")?.closest<HTMLElement>("[data-message-id]");
    const messageId = message?.dataset.messageId;
    if (message == null || messageId === undefined) return;
    const scrollMargin = message.getBoundingClientRect().top - currentTarget.getBoundingClientRect().top;
    scrollToMessage(messageId, { scrollMargin });
  };
  return (
    <MessageScroller className="mt-1.5 min-h-0 flex-1 desktop:mt-3">
      <MessageScrollerViewport
        aria-label="Transcript"
        className="px-4 pt-3 desktop:px-8"
        onClickCapture={holdWhatOpens}
      >
        {children}
      </MessageScrollerViewport>
      <MessageScrollerButton />
    </MessageScroller>
  );
};

const LoadingTranscript = () => (
  <div className="flex-1 px-4 pt-3 desktop:px-8">
    <LoadingTurns label="Loading the transcript..." />
  </div>
);

const LOST: Record<Exclude<LiveStatus["state"], "Live">, string> = {
  Reconnecting: "Reconnecting",
  Stopped: "Live updates stopped",
};

const Activity = ({ session }: { session: SessionSummary }) => {
  const { state } = useLiveStatus();
  const activity = ACTIVITY[session.state];
  if (activity === undefined) return null;
  const live = state === "Live";
  return (
    <p role="status" className="flex min-h-6 items-center gap-2 px-3 text-xs text-muted-foreground">
      <span
        className={cn("size-2 rounded-full", live ? "bg-live motion-safe:animate-pulse" : "bg-faint")}
        aria-hidden
      />
      {live || session.state !== "Running" ? activity : LOST[state]}
    </p>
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
  session,
  turn,
  compact,
  ending,
  onWhole,
}: {
  tenantId: string;
  session: SessionSummary;
  turn: TurnSummary;
  compact: boolean;
  ending: ReactNode;
  onWhole: () => void;
}) => {
  const now = useNow();
  const whoami = useWhoami(tenantId);
  const {
    reads: [read],
    readWhole,
  } = useTurnReads(tenantId, turn.sessionId, [turn], compact);
  if (read === undefined || !isReadable(read)) return <LoadingTranscript />;
  const startMissing = lacksStart(turn, read);
  return (
    <Frame>
      {startMissing && read.transcript.error === null && <LoadingStart />}
      <MessageScrollerContent className="max-w-4xl gap-5 pb-4">
        {!startMissing && (
          <MessageScrollerItem messageId={ONE_TURN_NOTE}>
            <TurnNote onWhole={onWhole}>This is one turn of the session.</TurnNote>
          </MessageScrollerItem>
        )}
        <TurnItems
          turn={turn}
          read={read}
          principalId={whoami.data?.principal.principalId}
          now={now}
          compact={compact}
          cancellable={false}
          endingNoted={isEndingNoted(turn, session)}
          onOpenSteps={() => readWhole([turn.turnId])}
        />
        {(turn.state === "Running" || session.state !== "Running") && <Activity session={session} />}
        <CancelledRetry session={session} turnId={turn.turnId} />
        {ending}
      </MessageScrollerContent>
      <OpenAtMessage messageId={ONE_TURN_NOTE} live={startMissing} />
    </Frame>
  );
};

const LinkedTurn = ({
  tenantId,
  session,
  turns,
  turnId,
  compact,
  ending,
  onWhole,
}: {
  tenantId: string;
  session: SessionSummary;
  turns: TurnPage;
  turnId: string;
  compact: boolean;
  ending: ReactNode;
  onWhole: () => void;
}) => {
  const turn = useTurn(tenantId, turnId);
  if (turn.isPending) return <LoadingTranscript />;
  if (turn.data?.sessionId === session.sessionId)
    return (
      <OneTurn
        tenantId={tenantId}
        session={session}
        turn={turns.items.find((listed) => listed.turnId === turnId) ?? turn.data}
        compact={compact}
        ending={ending}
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
  const running = listed.find(({ state }) => state === "Running");
  const { reads, readWhole } = useTurnReads(tenantId, session.sessionId, listed.slice(first), compact);
  const readable = reads.map(isReadable);
  const late = listed.slice(first).findLastIndex((turn, position) => lacksStart(turn, reads[position]));
  const targetAt = listed.slice(first).findIndex(({ turnId }) => turnId === target);
  const [opened, setOpened] = useState(false);
  if (!opened && (target === undefined ? readable.at(-1) === true : readable.every(Boolean) && late <= targetAt))
    setOpened(true);
  const end = readable.lastIndexOf(true) + 1;
  const start = Math.max(readable.lastIndexOf(false, end - 1) + 1, late);
  const startMissing = start === late;
  const afterTarget = listed[first + targetAt + 1];
  const { nextCursor } = turns;
  const hasEarlier = first > 0 || nextCursor !== null;
  const failedEarlier = older.isError && nextCursor !== null;
  const askEarlier = () => {
    const showBefore = (known: readonly TurnSummary[]) => setOldestAsked(stepBack(known, listed[first]?.turnId));
    if (first > 0) showBefore(turns.items);
    else if (nextCursor !== null) older.mutate(nextCursor, { onSuccess: showBefore });
  };

  if (listed.length === 0) {
    return (
      <p className="flex-1 px-7 pt-3 text-sm text-muted-foreground desktop:px-11">This session has no turn yet.</p>
    );
  }
  if (!opened || end === 0) return <LoadingTranscript />;
  return (
    <Frame>
      {failedEarlier && <ProblemBlock className="mb-5 max-w-4xl" error={older.error} onRetry={askEarlier} />}
      {startMissing && reads[late]?.transcript.error === null && <LoadingStart />}
      {!startMissing && !failedEarlier && (start > 0 || hasEarlier) && (
        <EarlierTurns ready={start === 0 && hasEarlier && !older.isPending} onSeen={askEarlier} />
      )}
      {start === 0 && !startMissing && !hasEarlier && listed.length > TURN_PAGE_SIZE && (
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
              read={read}
              principalId={whoami.data?.principal.principalId}
              now={now}
              compact={compact}
              cancellable={session.state !== "Queued" && session.state !== "Starting"}
              endingNoted={isEndingNoted(turn, session)}
              onOpenSteps={() => readWhole([turn.turnId])}
            >
              {turn.turnId === running?.turnId && <Activity session={session} />}
              <CancelledRetry session={session} turnId={turn.turnId} />
            </TurnItems>
          );
        })}
        {running === undefined && <Activity session={session} />}
        {ending}
      </MessageScrollerContent>
      {target !== undefined && (
        <OpenAtMessage
          key={target}
          {...(late === targetAt && afterTarget !== undefined
            ? { messageId: afterTarget.turnId, align: "end" }
            : { messageId: target })}
          live={
            target === newest?.turnId && (newest.state === "Running" || newest.state === "Offered" || late === targetAt)
          }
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
        session={session}
        turns={turns}
        turnId={target}
        compact={compact}
        ending={ending}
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
