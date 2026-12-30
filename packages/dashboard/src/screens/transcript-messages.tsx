import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ChevronDownIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDotIcon,
  CircleXIcon,
  MessageCircleQuestionMarkIcon,
} from "lucide-react";
import { memo, type ReactNode, useState } from "react";
import type { TurnSummary } from "../api/port";
import { ProblemBlock } from "../components/problem-block";
import { TEXT_LINK, TriggerLink } from "../components/references";
import { SessionLink } from "../components/session-link";
import { TIGHT_LINKS } from "../components/tight-links";
import { Bubble, BubbleContent, BubbleGroup } from "../components/ui/bubble";
import { Fold } from "../components/ui/fold";
import { Markdown } from "../components/ui/markdown";
import { Message, MessageContent, MessageFooter, MessageHeader } from "../components/ui/message";
import { Skeleton } from "../components/ui/skeleton";
import { useTenantApi } from "../context";
import { type DeliveredEvent, type EventTone, eventText, eventTone } from "../delivered-events";
import { formatTime } from "../fleet";
import { cn } from "../lib";
import { argumentsOf, isPathCall, type Sender, type ToolCall, type TranscriptBlock, toolLabel } from "../transcript";
import { fullLineOptions } from "../transcript-queries";

const OWN: ReadonlySet<Sender> = new Set(["You", "Prompt", "Steer"]);

const STEER_NOTES: Partial<Record<Extract<TranscriptBlock, { kind: "Steer" }>["state"], string>> = {
  Pending: "The agent reads this after its next step",
  Delivered: "The agent read this",
  TurnEnded: "The turn ended before the agent read this",
};

const PROMPT_LINES = 8;
const REPEATED_PROMPT_LINES = 3;
const EVENTS_SHOWN = 5;
const CALLS_WITHOUT_FOLD = 5;
const CALLS_SHOWN = 3;

const SenderLink = ({ turn: { tenantId, sender: sentBy }, sender }: { turn: TurnSummary; sender: Sender }) => {
  if (sentBy?.kind === "Trigger") return <TriggerLink tenantId={tenantId} triggerId={sentBy.triggerId} />;
  if (sentBy?.kind === "Turn" && sender === "Another session")
    return <SessionLink tenantId={tenantId} sessionId={sentBy.sessionId} turnId={sentBy.turnId} />;
  if (sentBy?.kind === "Subscription") {
    return (
      <Link to="." search={(search) => ({ ...search, panel: ["details"] })} className={TEXT_LINK}>
        {sender}
      </Link>
    );
  }
  if (sender !== "Another person") return sender;
  return (
    <Link to="/t/$tenantId/members" params={{ tenantId }} className={TEXT_LINK}>
      {sender}
    </Link>
  );
};

const Header = ({ from, at, age }: { from: ReactNode; at: number | undefined; age: string | undefined }) => (
  <MessageHeader className={cn("gap-2", TIGHT_LINKS)}>
    {from}
    {at !== undefined && (
      <time dateTime={new Date(at).toISOString()} title={formatTime(at)} className="shrink-0 font-normal text-faint">
        {age}
      </time>
    )}
  </MessageHeader>
);

const SentMessage = ({
  sender,
  from = sender,
  at,
  age,
  text,
  note,
}: {
  sender: Sender;
  from?: ReactNode;
  at: number;
  age: string | undefined;
  text: string;
  note?: string;
}) => {
  const own = OWN.has(sender);
  return (
    <Message align={own ? "end" : "start"}>
      <MessageContent className="gap-1.5">
        <Header from={from} at={at} age={age} />
        <Bubble variant={own ? "default" : "tinted"} className="max-w-[90%] md:max-w-[80%]">
          <BubbleContent>
            <Fold lines={sender === "Subscription" ? REPEATED_PROMPT_LINES : PROMPT_LINES} more="Show the whole prompt">
              <Markdown>{text}</Markdown>
            </Fold>
          </BubbleContent>
        </Bubble>
        {note !== undefined && <MessageFooter className="font-normal text-faint">{note}</MessageFooter>}
      </MessageContent>
    </Message>
  );
};

const EVENT_ICONS: Record<EventTone, { icon: typeof CircleCheckIcon; color: string }> = {
  Good: { icon: CircleCheckIcon, color: "text-success" },
  Bad: { icon: CircleAlertIcon, color: "text-destructive" },
  Asks: { icon: MessageCircleQuestionMarkIcon, color: "text-warning" },
  Plain: { icon: CircleDotIcon, color: "text-faint" },
};

const DeliveredRow = ({ tenantId, delivered }: { tenantId: string; delivered: DeliveredEvent }) => {
  const { icon: Icon, color } = EVENT_ICONS[eventTone(delivered)];
  const { sessionId, turnId } = delivered;
  return (
    <li className="flex min-w-0 gap-2 py-1">
      <Icon className={cn("mt-1 size-4 shrink-0", color)} aria-hidden />
      <span className={cn("grid min-w-0", TIGHT_LINKS)}>
        {sessionId !== undefined && (
          <span>
            <SessionLink tenantId={tenantId} sessionId={sessionId} turnId={turnId} />
          </span>
        )}
        <span className={cn(sessionId !== undefined && "text-xs text-muted-foreground")}>{eventText(delivered)}</span>
      </span>
    </li>
  );
};

const MoreButton = ({ open, onClick, children }: { open: boolean; onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    aria-expanded={open}
    onClick={onClick}
    className="-mx-1 inline-flex items-center gap-1 rounded-md px-1 py-1 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
  >
    <ChevronDownIcon className={cn("size-3.5", open && "rotate-180")} aria-hidden />
    {children}
  </button>
);

const WokenMessage = ({
  turn,
  events,
  at,
  age,
  text,
}: {
  turn: TurnSummary;
  events: DeliveredEvent[];
  at: number;
  age: string | undefined;
  text: string;
}) => {
  const [all, setAll] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const shown = all ? events : events.slice(0, EVENTS_SHOWN);
  return (
    <Message>
      <MessageContent className="gap-1.5">
        <Header from={<SenderLink turn={turn} sender="Subscription" />} at={at} age={age} />
        <Bubble variant="tinted" className={cn("max-w-full md:max-w-[80%]", promptOpen && "w-full")}>
          <BubbleContent className="grid w-full grid-cols-[minmax(0,1fr)] py-1.5">
            <ul className="grid grid-cols-[minmax(0,1fr)]">
              {shown.map((delivered) => (
                <DeliveredRow key={delivered.eventId} tenantId={turn.tenantId} delivered={delivered} />
              ))}
            </ul>
            <div className="flex flex-wrap gap-x-4">
              {shown.length < events.length && (
                <MoreButton open={false} onClick={() => setAll(true)}>
                  Show {events.length - shown.length} more
                </MoreButton>
              )}
              <MoreButton open={promptOpen} onClick={() => setPromptOpen(!promptOpen)}>
                {promptOpen ? "Hide the full prompt" : "Show the full prompt"}
              </MoreButton>
            </div>
            {promptOpen && (
              <div className="pt-1.5 pb-1">
                <Markdown>{text}</Markdown>
              </div>
            )}
          </BubbleContent>
        </Bubble>
      </MessageContent>
    </Message>
  );
};

const ROW =
  "flex w-full min-w-0 gap-2 px-3 py-2 text-left text-xs outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-sm:items-center";

const CallText = ({ call }: { call: ToolCall }) => {
  if (call.description !== undefined)
    return <span className="line-clamp-2 min-w-0 flex-1 wrap-anywhere">{call.description}</span>;
  if (isPathCall(call))
    return (
      <span dir="rtl" className="min-w-0 flex-1 truncate text-left font-mono">
        <bdi>{call.argument}</bdi>
      </span>
    );
  return <span className="line-clamp-3 min-w-0 flex-1 font-mono break-all">{call.argument}</span>;
};

const Printed = ({ children, failed = false }: { children: string; failed?: boolean }) => (
  <pre
    className={cn(
      "max-h-72 overflow-auto rounded-md px-3 py-2 font-mono whitespace-pre-wrap wrap-anywhere",
      failed ? "bg-destructive/8 text-destructive" : "bg-[color-mix(in_srgb,currentColor_5%,transparent)]",
    )}
  >
    {children}
  </pre>
);

const useFullLine = ({ tenantId, sessionId, turnId }: TurnSummary, lineSeq: number | undefined) => {
  const api = useTenantApi(tenantId);
  return useQuery({
    ...fullLineOptions(api, tenantId, sessionId, turnId, lineSeq ?? 0),
    enabled: lineSeq !== undefined,
  });
};

const CallResult = ({ turn, call }: { turn: TurnSummary; call: ToolCall }) => {
  const { callId, outcome } = call;
  const read = useFullLine(turn, outcome?.lineSeq);
  if (outcome === undefined)
    return turn.state === "Running" ? null : <p className="text-faint">No result was reported.</p>;
  if (read.isPending) return <Skeleton className="h-8 w-full" />;
  if (read.isError) return <ProblemBlock error={read.error} onRetry={() => void read.refetch()} />;
  const { text, isCut } = read.data.outcomes.find((full) => full.callId === callId) ?? outcome;
  if (text === undefined)
    return <p className="text-faint">{isCut ? "The result is not available here." : "It printed nothing."}</p>;
  return (
    <>
      <Printed failed={outcome.failed}>{text}</Printed>
      {isCut && <p className="text-faint">The result is longer than this.</p>}
    </>
  );
};

const OpenedCall = ({ turn, call }: { turn: TurnSummary; call: ToolCall }) => {
  const { callId, lineSeq, tool } = call;
  const read = useFullLine(turn, callId === undefined ? undefined : lineSeq);
  const full = read.data?.parts.find((part) => part.kind === "ToolCall" && part.callId === callId);
  const shown = argumentsOf(call, full?.kind === "ToolCall" ? full.input : undefined);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2 px-3 pb-3 text-xs">
      {toolLabel(tool) !== tool && <p className="font-mono text-faint wrap-anywhere">{tool}</p>}
      {shown.map(({ name, text }) => (
        <div key={name ?? ""} className="grid grid-cols-[minmax(0,1fr)] gap-1">
          {name !== undefined && <p className="font-mono text-faint">{name}</p>}
          <Printed>{text}</Printed>
        </div>
      ))}
      {read.isError && <ProblemBlock error={read.error} onRetry={() => void read.refetch()} />}
      <CallResult turn={turn} call={call} />
    </div>
  );
};

const ToolRow = ({ turn, call, live }: { turn: TurnSummary; call: ToolCall; live: boolean }) => {
  const [open, setOpen] = useState(false);
  const { outcome, tool } = call;
  const failed = outcome?.failed === true;
  return (
    <li className={cn(failed && "bg-destructive/6")}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={ROW}>
        <span className="max-w-[45%] min-w-9 shrink-0 truncate font-mono text-faint">{toolLabel(tool)}</span>
        <CallText call={call} />
        {failed && (
          <span className="inline-flex shrink-0 items-center gap-1 font-medium text-destructive">
            <CircleXIcon className="size-3.5" aria-hidden /> Failed
          </span>
        )}
        {outcome === undefined && live && (
          <span className="size-1.5 shrink-0 self-center rounded-full bg-live motion-safe:animate-pulse">
            <span className="sr-only">Still running</span>
          </span>
        )}
        <ChevronDownIcon
          className={cn("mt-0.5 size-3.5 shrink-0 text-faint max-sm:mt-0", open && "rotate-180")}
          aria-hidden
        />
      </button>
      {!open && failed && outcome.text !== undefined && (
        <p className="mx-3 mb-2 line-clamp-2 font-mono text-xs whitespace-pre-line wrap-anywhere text-destructive">
          {outcome.text}
        </p>
      )}
      {open && <OpenedCall turn={turn} call={call} />}
    </li>
  );
};

const ToolCalls = ({ turn, calls, live }: { turn: TurnSummary; calls: ToolCall[]; live: boolean }) => {
  const [all, setAll] = useState(false);
  const kept = calls.filter(({ outcome }, index) => index >= calls.length - CALLS_SHOWN || outcome?.failed === true);
  const others = calls.length > CALLS_WITHOUT_FOLD ? calls.length - kept.length : 0;
  const shown = others > 0 && !all ? kept : calls;
  return (
    <div className="grid w-full max-w-2xl grid-cols-[minmax(0,1fr)] overflow-hidden rounded-lg border bg-background/50">
      {others > 0 && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={ROW}>
          <span className="flex-1 text-muted-foreground tabular-nums">
            {all ? "Hide" : "Show"} {others} more {others === 1 ? "call" : "calls"}
          </span>
          <ChevronDownIcon className={cn("size-3.5 shrink-0 text-faint", all && "rotate-180")} aria-hidden />
        </button>
      )}
      <ul className="grid grid-cols-[minmax(0,1fr)]">
        {shown.map((call) => (
          <ToolRow key={call.id} turn={turn} call={call} live={live && call === calls.at(-1)} />
        ))}
      </ul>
    </div>
  );
};

export const MessageBlock = memo(
  ({
    block,
    turn,
    sender,
    age,
    live,
  }: {
    block: TranscriptBlock;
    turn: TurnSummary;
    sender: Sender;
    age: string | undefined;
    live: boolean;
  }) => {
    if (block.kind === "Note") return <p className="px-3 text-xs text-faint wrap-anywhere">{block.text}</p>;
    if (block.kind === "Prompt") {
      const events = turn.sender?.kind === "Subscription" ? (turn.sender.events ?? []) : [];
      if (events.length > 0)
        return <WokenMessage turn={turn} events={events} at={block.at} age={age} text={block.text} />;
      const from = <SenderLink turn={turn} sender={sender} />;
      return <SentMessage sender={sender} from={from} at={block.at} age={age} text={block.text} />;
    }
    if (block.kind === "Steer")
      return <SentMessage sender="Steer" at={block.at} age={age} text={block.text} note={STEER_NOTES[block.state]} />;
    return (
      <Message>
        <MessageContent className="gap-1.5">
          <Header from={block.kind} at={block.at} age={age} />
          {block.kind === "Agent" ? (
            <BubbleGroup>
              {block.texts.map(({ id, text }) => (
                <Bubble key={id} variant="muted" className="max-w-full md:max-w-[88%]">
                  <BubbleContent>
                    <Markdown>{text}</Markdown>
                  </BubbleContent>
                </Bubble>
              ))}
            </BubbleGroup>
          ) : (
            <ToolCalls turn={turn} calls={block.calls} live={live} />
          )}
        </MessageContent>
      </Message>
    );
  },
);
