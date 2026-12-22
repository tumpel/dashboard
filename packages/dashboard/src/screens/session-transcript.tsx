import { cn } from "cn";
import { memo, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { type Session, TURN_PAGE_SIZE, type Turn, type TurnSummary } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { ProblemBlock } from "../components/problem-block";
import { Bubble, BubbleContent, BubbleGroup } from "../components/ui/bubble";
import { Button } from "../components/ui/button";
import { Message, MessageContent, MessageFooter, MessageHeader } from "../components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerViewport,
  useMessageScroller,
} from "../components/ui/message-scroller";
import { Skeleton } from "../components/ui/skeleton";
import { useNow } from "../context";
import { relativeTime } from "../fleet";
import { type useNewestTurns, useTurn, useTurnReads, useWhoami } from "../queries";
import { blocksOf, type Sender, senderOf, type TranscriptBlock, type TranscriptView } from "../transcript";
import { WaitingPrompt } from "./waiting-prompt";

const OWN: ReadonlySet<Sender> = new Set(["You", "Prompt", "Steer"]);

const STEER_NOTES: Partial<Record<Extract<TranscriptBlock, { kind: "Steer" }>["state"], string>> = {
  Pending: "The agent reads this after its next step",
  Delivered: "The agent read this",
  TurnEnded: "The turn ended before the agent read this",
};

const ACTIVITY: Partial<Record<Session["state"], string>> = {
  Starting: "Starting...",
  Running: "Working...",
  Stopping: "Saving the files, then stopping...",
};

const SentMessage = ({ sender, at, text, note }: { sender: Sender; at: string; text: string; note?: string }) => {
  const own = OWN.has(sender);
  return (
    <Message align={own ? "end" : "start"}>
      <MessageContent>
        <MessageHeader className="gap-2">
          {sender} <span className="font-normal text-faint">{at}</span>
        </MessageHeader>
        <Bubble variant={own ? "default" : "tinted"}>
          <BubbleContent className="whitespace-pre-wrap">{text}</BubbleContent>
        </Bubble>
        {note !== undefined && <MessageFooter className="font-normal text-faint">{note}</MessageFooter>}
      </MessageContent>
    </Message>
  );
};

const MessageBlock = memo(({ block, sender, now }: { block: TranscriptBlock; sender: Sender; now: number }) => {
  if (block.kind === "Note") return <p className="px-3 text-xs text-faint">{block.text}</p>;
  if (block.kind === "Prompt")
    return <SentMessage sender={sender} at={relativeTime(block.at, now)} text={block.text} />;
  if (block.kind === "Steer") {
    return (
      <SentMessage sender="Steer" at={relativeTime(block.at, now)} text={block.text} note={STEER_NOTES[block.state]} />
    );
  }
  return (
    <Message>
      <MessageContent>
        <MessageHeader>{block.kind}</MessageHeader>
        {block.kind === "Agent" ? (
          <BubbleGroup>
            {block.texts.map(({ id, text }) => (
              <Bubble key={id} variant="muted">
                <BubbleContent className="whitespace-pre-wrap">{text}</BubbleContent>
              </Bubble>
            ))}
          </BubbleGroup>
        ) : (
          <BubbleGroup className="gap-1">
            {block.calls.map(({ id, tool, argument }) => (
              <Bubble key={id} variant="outline" className="max-w-full md:max-w-[80%]">
                <BubbleContent className="flex gap-2 py-1.5 font-mono text-xs">
                  <span className="shrink-0 text-muted-foreground">{tool}</span>
                  <span className="truncate" title={argument}>
                    {argument}
                  </span>
                </BubbleContent>
              </Bubble>
            ))}
          </BubbleGroup>
        )}
      </MessageContent>
    </Message>
  );
});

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

const TurnItems = ({
  turn,
  name,
  reads: { prompt, steers, transcript },
  principalId,
  now,
  rawTitle,
  cancellable,
  failureNoted,
}: {
  turn: TurnSummary;
  name: string;
  reads: Reads[number];
  principalId: string | undefined;
  now: number;
  rawTitle: string | null;
  cancellable: boolean;
  failureNoted: boolean;
}) => {
  const { turnId, sessionId, createdAt, updatedAt, state } = turn;
  const sender = senderOf(turn.sender, { principalId, sessionId });
  const linesComplete = !transcript.isError && transcript.data?.finished === true && !transcript.data.unrecognised;
  const blocks = useMemo(
    () =>
      blocksOf({
        turnId,
        prompt: prompt.data?.prompt,
        promptedAt: createdAt,
        steers: steers?.data ?? [],
        lines: transcript.data?.lines ?? [],
        ended: state === "Completed" ? { name, spentMs: updatedAt - createdAt, linesComplete } : undefined,
      }),
    [turnId, name, createdAt, updatedAt, state, linesComplete, prompt.data, steers?.data, transcript.data],
  );
  const failed = [prompt, steers, transcript].find((read) => read?.isError);
  return (
    <>
      {rawTitle === null ? (
        blocks.map((block) => (
          <MessageScrollerItem key={block.id} messageId={block.id}>
            <MessageBlock block={block} sender={sender} now={now} />
          </MessageScrollerItem>
        ))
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
          <p className="px-3 text-xs text-destructive">
            This turn failed: {turn.reason === "Unrecognised" ? UNRECOGNISED_LABEL : turn.reason}. {turn.detail}
          </p>
        </MessageScrollerItem>
      )}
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

const EarlierTurns = ({ ready, refreshing, onSeen }: { ready: boolean; refreshing: boolean; onSeen: () => void }) => {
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
    if (ready && inView && !refreshing) seen.current();
  }, [ready, inView, refreshing]);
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
  <MessageScroller className="mt-2 min-h-0 flex-1">
    <MessageScrollerViewport aria-label="Transcript" className="px-4 pt-3 md:px-8">
      {children}
    </MessageScrollerViewport>
    <MessageScrollerButton />
  </MessageScroller>
);

const LoadingTranscript = () => (
  <div className="flex-1 px-4 pt-3 md:px-8">
    <LoadingTurns label="Loading the transcript..." />
  </div>
);

const Activity = ({ session }: { session: Session }) => {
  const activity = ACTIVITY[session.state];
  if (activity === undefined) return null;
  return (
    <p role="status" className="flex items-center gap-2 px-3 text-xs text-muted-foreground">
      <span className="size-2 rounded-full bg-(--fabric-live) motion-safe:animate-pulse" aria-hidden />
      {activity}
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
  turn,
  compact,
  onWhole,
}: {
  tenantId: string;
  turn: Turn;
  compact: boolean;
  onWhole: () => void;
}) => {
  const now = useNow();
  const whoami = useWhoami(tenantId);
  const [reads] = useTurnReads(tenantId, turn.sessionId, [turn.turnId], compact);
  if (reads === undefined || !isSettled(reads)) return <LoadingTranscript />;
  return (
    <Frame>
      <MessageScrollerContent className="max-w-4xl gap-5 pb-4">
        <MessageScrollerItem messageId={ONE_TURN_NOTE}>
          <TurnNote onWhole={onWhole}>This is one turn of the session.</TurnNote>
        </MessageScrollerItem>
        <TurnItems
          turn={turn}
          name="This turn"
          reads={reads}
          principalId={whoami.data?.principal.principalId}
          now={now}
          cancellable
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
  turnId,
  compact,
  onWhole,
}: {
  tenantId: string;
  sessionId: string;
  turnId: string;
  compact: boolean;
  onWhole: () => void;
}) => {
  const turn = useTurn(tenantId, turnId);
  if (turn.isPending) return <LoadingTranscript />;
  if (turn.data?.sessionId === sessionId)
    return <OneTurn tenantId={tenantId} turn={turn.data} compact={compact} onWhole={onWhole} />;
  return (
    <div className="grid flex-1 content-start gap-5 px-4 pt-3 md:px-8">
      <TurnNote onWhole={onWhole}>
        {turn.isError
          ? "The turn in this address could not be read."
          : "The turn in this address is not part of this session."}
      </TurnNote>
      {turn.isError && <ProblemBlock error={turn.error} onRetry={() => void turn.refetch()} />}
    </div>
  );
};

const SessionTurns = ({
  tenantId,
  session,
  turns,
  target,
  compact,
}: {
  tenantId: string;
  session: Session;
  turns: ReturnType<typeof useNewestTurns>;
  target: string | undefined;
  compact: boolean;
}) => {
  const now = useNow();
  const whoami = useWhoami(tenantId);
  const listed = turns.data ?? [];
  const reads = useTurnReads(
    tenantId,
    session.sessionId,
    listed.map(({ turnId }) => turnId),
    compact,
  );
  const settled = reads.map(isSettled);
  const [opened, setOpened] = useState(false);
  if (!opened && (target === undefined ? settled.at(-1) === true : settled.every(Boolean))) setOpened(true);
  const end = settled.lastIndexOf(true) + 1;
  const start = settled.lastIndexOf(false, end - 1) + 1;
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, isRefetching, fetchNextPage } = turns;

  if (listed.length === 0) {
    return <p className="flex-1 px-7 pt-3 text-sm text-muted-foreground md:px-11">This session has no turn yet.</p>;
  }
  if (!opened || end === 0) return <LoadingTranscript />;
  const newest = listed.at(-1);
  return (
    <Frame>
      {isFetchNextPageError && (
        <ProblemBlock className="mb-5 max-w-4xl" error={turns.error} onRetry={() => void fetchNextPage()} />
      )}
      {!isFetchNextPageError && (start > 0 || hasNextPage) && (
        <EarlierTurns
          ready={start === 0 && hasNextPage && !isFetchingNextPage}
          refreshing={isRefetching}
          onSeen={() => void fetchNextPage({ cancelRefetch: false })}
        />
      )}
      {start === 0 && !hasNextPage && listed.length > TURN_PAGE_SIZE && (
        <p className="px-3 pb-5 text-xs text-faint">This is where the session started.</p>
      )}
      <MessageScrollerContent
        className={cn("max-w-4xl gap-5 pb-4", target !== undefined && "*:[content-visibility:visible]")}
      >
        {listed.slice(start, end).map((turn, position) => {
          const read = reads[start + position];
          if (read === undefined) return null;
          return (
            <TurnItems
              key={turn.turnId}
              turn={turn}
              name={hasNextPage ? "This turn" : `Turn ${start + position + 1}`}
              reads={read}
              principalId={whoami.data?.principal.principalId}
              now={now}
              cancellable={session.state !== "Queued"}
              rawTitle={compact ? null : rawTitleOf(turn, now)}
              failureNoted={turn !== newest || session.state === "Archived"}
            />
          );
        })}
        <Activity session={session} />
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
  onWhole,
}: {
  tenantId: string;
  session: Session;
  turns: ReturnType<typeof useNewestTurns>;
  target: string | undefined;
  compact: boolean;
  onWhole: () => void;
}) => {
  const [alone, setAlone] = useState<boolean>();
  if (alone === undefined && !turns.isPending) {
    setAlone(target !== undefined && turns.data?.some(({ turnId }) => turnId === target) !== true);
  }
  if (alone === undefined) return <LoadingTranscript />;
  if (alone && target !== undefined) {
    return (
      <LinkedTurn
        tenantId={tenantId}
        sessionId={session.sessionId}
        turnId={target}
        compact={compact}
        onWhole={onWhole}
      />
    );
  }
  if (turns.isError && turns.data === undefined) {
    return (
      <div className="flex-1 px-4 pt-3 md:px-8">
        <ProblemBlock error={turns.error} onRetry={() => void turns.refetch()} />
      </div>
    );
  }
  return <SessionTurns tenantId={tenantId} session={session} turns={turns} target={target} compact={compact} />;
};
