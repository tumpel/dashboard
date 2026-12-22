import { useEffect, useState } from "react";
import type { TranscriptText } from "../api/port";
import { Bubble, BubbleContent, BubbleGroup } from "../components/ui/bubble";
import { Message, MessageContent, MessageFooter, MessageHeader } from "../components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
  useMessageScrollerScrollable,
} from "../components/ui/message-scroller";
import { Skeleton } from "../components/ui/skeleton";
import { NOW, type Sender, type TurnTranscript } from "./session-page-fixtures";

type Block =
  | { kind: "Sender"; id: string; sender: Sender; text: string; at: number; unread: boolean }
  | { kind: "Agent"; id: string; texts: { id: string; text: string }[] }
  | { kind: "Tool"; id: string; calls: { id: string; tool: string; argument: string }[] }
  | { kind: "Note"; id: string; text: string };

const RELATIVE = new Intl.RelativeTimeFormat("en", { numeric: "always", style: "short" });

export const ago = (epochMs: number): string => {
  const minutes = Math.round((NOW - epochMs) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return RELATIVE.format(-minutes, "minute");
  if (minutes < 48 * 60) return RELATIVE.format(-Math.round(minutes / 60), "hour");
  return RELATIVE.format(-Math.round(minutes / 1440), "day");
};

const partsOf = ({ parts, text }: TranscriptText): NonNullable<TranscriptText["parts"]> =>
  parts ?? [{ kind: "Text", text }];

const blocksOf = ({ turn, sender, steers, lines }: TurnTranscript): Block[] => {
  const blocks: Block[] = [
    { kind: "Sender", id: turn.turnId, sender, text: turn.prompt, at: turn.createdAt, unread: false },
  ];
  for (const line of lines) {
    for (const [position, part] of partsOf(line).entries()) {
      const last = blocks.at(-1);
      const id = `${turn.turnId}-${line.lineSeq}-${position}`;
      if (part.kind === "Report") blocks.push({ kind: "Note", id, text: part.text });
      if (part.kind === "Text") {
        if (last?.kind === "Agent") last.texts.push({ id, text: part.text });
        else blocks.push({ kind: "Agent", id, texts: [{ id, text: part.text }] });
      }
      if (part.kind === "ToolCall") {
        if (last?.kind === "Tool") last.calls.push({ id, tool: part.tool, argument: part.argument });
        else blocks.push({ kind: "Tool", id, calls: [{ id, tool: part.tool, argument: part.argument }] });
      }
    }
    for (const { steer, sender: from, afterLine } of steers) {
      if (afterLine !== line.lineSeq) continue;
      blocks.push({
        kind: "Sender",
        id: steer.steerId,
        sender: from,
        text: steer.prompt,
        at: steer.createdAt,
        unread: steer.state === "Pending",
      });
    }
  }
  return blocks;
};

const MessageBlock = ({ block }: { block: Block }) => {
  if (block.kind === "Note") return <p className="px-3 text-xs text-faint">{block.text}</p>;
  if (block.kind === "Sender") {
    const own = block.sender === "You";
    return (
      <Message align={own ? "end" : "start"}>
        <MessageContent>
          <MessageHeader className="gap-2">
            {block.sender} <span className="font-normal text-faint">{ago(block.at)}</span>
          </MessageHeader>
          <Bubble variant={own ? "default" : "tinted"}>
            <BubbleContent className="whitespace-pre-wrap">{block.text}</BubbleContent>
          </Bubble>
          {block.unread && (
            <MessageFooter className="font-normal text-faint">The agent reads this after its next step</MessageFooter>
          )}
        </MessageContent>
      </Message>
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
};

const RawTurn = ({ transcript: { turn, raw }, index }: { transcript: TurnTranscript; index: number }) => (
  <section className="grid grid-cols-[minmax(0,1fr)] gap-2">
    <h2 className="text-xs text-faint">
      Turn {index}, {ago(turn.createdAt)}
    </h2>
    <ol className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-lg border bg-card p-3 font-mono text-xs">
      <li className="font-semibold wrap-anywhere whitespace-pre-wrap">{turn.prompt}</li>
      {raw.map(({ lineSeq, text }) => (
        <li key={lineSeq} className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-2">
          <span className="text-faint tabular-nums">{lineSeq}</span>
          <span className="wrap-anywhere whitespace-pre-wrap">{text}</span>
        </li>
      ))}
    </ol>
  </section>
);

const EarlierTurns = ({ loads, onLoaded }: { loads: boolean; onLoaded: () => void }) => {
  const { start, end } = useMessageScrollerScrollable();
  const atTop = !start && end;
  useEffect(() => {
    if (!atTop || !loads) return;
    const timer = setTimeout(onLoaded, 700);
    return () => clearTimeout(timer);
  }, [atTop, loads, onLoaded]);
  return (
    <div role="status" className="grid gap-3">
      <p className="px-3 text-xs text-faint">Loading earlier turns...</p>
      <Skeleton className="h-14 w-3/5 justify-self-end rounded-lg" />
      <Skeleton className="h-9 w-4/5 rounded-lg" />
      <Skeleton className="h-9 w-2/3 rounded-lg" />
    </div>
  );
};

export const TURNS_SHOWN = 2;

export const Transcript = ({
  transcript,
  raw,
  working,
  loadsEarlier,
}: {
  transcript: TurnTranscript[];
  raw: boolean;
  working: boolean;
  loadsEarlier: boolean;
}) => {
  const [shown, setShown] = useState(TURNS_SHOWN);
  const [showMore] = useState(() => () => setShown((count) => count + TURNS_SHOWN));
  const hidden = Math.max(0, transcript.length - shown);
  const visible = transcript.slice(hidden);
  return (
    <MessageScrollerProvider autoScroll defaultScrollPosition="end">
      <MessageScroller className="mt-2 min-h-0 flex-1">
        <MessageScrollerViewport aria-label="Transcript" className="scroll-fade-y px-4 pt-3 md:px-8">
          <MessageScrollerContent className="max-w-4xl gap-5 pb-4">
            {hidden > 0 && (
              <MessageScrollerItem key={`earlier-${hidden}`} messageId={`earlier-${hidden}`}>
                <EarlierTurns loads={loadsEarlier} onLoaded={showMore} />
              </MessageScrollerItem>
            )}
            {hidden === 0 && transcript.length > TURNS_SHOWN && (
              <p className="px-3 text-xs text-faint">This is where the session started.</p>
            )}
            {raw
              ? visible.map((item, index) => (
                  <MessageScrollerItem key={item.turn.turnId} messageId={item.turn.turnId}>
                    <RawTurn transcript={item} index={hidden + index + 1} />
                  </MessageScrollerItem>
                ))
              : visible.flatMap(blocksOf).map((block) => (
                  <MessageScrollerItem key={block.id} messageId={block.id}>
                    <MessageBlock block={block} />
                  </MessageScrollerItem>
                ))}
            {working && (
              <p role="status" className="flex items-center gap-2 px-3 text-xs text-muted-foreground">
                <span className="size-2 rounded-full bg-(--fabric-live) motion-safe:animate-pulse" aria-hidden />
                Working...
              </p>
            )}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  );
};
