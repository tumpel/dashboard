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
import { TEXT_LINK, TriggerLink } from "../components/references";
import { AboutSession, SessionNameLink } from "../components/session-name";
import { Bubble, BubbleContent, BubbleGroup } from "../components/ui/bubble";
import { Fold } from "../components/ui/fold";
import { Markdown } from "../components/ui/markdown";
import { Message, MessageContent, MessageFooter, MessageHeader } from "../components/ui/message";
import { useCrewTrail } from "../crew-trail";
import { type DeliveredEvent, deliveredEvents, type EventTone, eventText, eventTone } from "../delivered-events";
import { formatTime, relativeTime } from "../fleet";
import { cn } from "../lib";
import { isPathCall, type Sender, type ToolCall, type TranscriptBlock, toolLabel } from "../transcript";

const OWN: ReadonlySet<Sender> = new Set(["You", "Prompt", "Steer"]);

const STEER_NOTES: Partial<Record<Extract<TranscriptBlock, { kind: "Steer" }>["state"], string>> = {
  Pending: "The agent reads this after its next step",
  Delivered: "The agent read this",
  TurnEnded: "The turn ended before the agent read this",
};

const SenderLink = ({
  tenantId,
  sentBy,
  sender,
}: {
  tenantId: string;
  sentBy: TurnSummary["sender"];
  sender: Sender;
}) => {
  if (sentBy?.kind === "Trigger") return <TriggerLink tenantId={tenantId} triggerId={sentBy.triggerId} />;
  if (sentBy?.kind === "Turn") {
    if (sender === "This session") return sender;
    return <SessionNameLink tenantId={tenantId} sessionId={sentBy.sessionId} turnId={sentBy.turnId} />;
  }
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

const PROMPT_LINES = 8;
const REPEATED_PROMPT_LINES = 3;
const EVENTS_SHOWN = 5;
const CALLS_WITHOUT_FOLD = 5;
const CALLS_SHOWN = 3;
const HEADER = "gap-2 max-sm:[&_a]:-my-3";

const TimeOf = ({ at, now }: { at: number | undefined; now: number }) =>
  at !== undefined && (
    <time dateTime={new Date(at).toISOString()} title={formatTime(at)} className="shrink-0 font-normal text-faint">
      {relativeTime(Math.min(at, now), now)}
    </time>
  );

const SentMessage = ({
  sender,
  from = sender,
  at,
  now,
  text,
  note,
}: {
  sender: Sender;
  from?: ReactNode;
  at: number;
  now: number;
  text: string;
  note?: string;
}) => {
  const own = OWN.has(sender);
  return (
    <Message align={own ? "end" : "start"}>
      <MessageContent className="gap-1.5">
        <MessageHeader className={HEADER}>
          {from} <TimeOf at={at} now={now} />
        </MessageHeader>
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
  const trail = useCrewTrail();
  const { icon: Icon, color } = EVENT_ICONS[eventTone(delivered)];
  const { sessionId, turnId } = delivered;
  const text = (
    <>
      <Icon className={cn("mt-1 size-4 shrink-0", color)} aria-hidden />
      <span className="grid min-w-0">
        {sessionId !== undefined && (
          <span className="text-pretty text-primary underline-offset-4 wrap-anywhere group-hover/event:underline">
            <AboutSession tenantId={tenantId} sessionId={sessionId} />
          </span>
        )}
        <span className={cn(sessionId !== undefined && "text-xs text-muted-foreground")}>{eventText(delivered)}</span>
      </span>
    </>
  );
  const row = "group/event flex w-full min-w-0 items-start! gap-2 py-1";
  if (sessionId === undefined) return <span className={row}>{text}</span>;
  if (turnId === undefined)
    return (
      <Link to="/t/$tenantId/sessions/$sessionId" params={{ tenantId, sessionId }} search={trail} className={row}>
        {text}
      </Link>
    );
  return (
    <Link
      to="/t/$tenantId/sessions/$sessionId/turns/$turnId"
      params={{ tenantId, sessionId, turnId }}
      search={trail}
      className={row}
    >
      {text}
    </Link>
  );
};

const WokenMessage = ({
  turn: { tenantId, sender: sentBy },
  events,
  at,
  now,
  text,
}: {
  turn: TurnSummary;
  events: DeliveredEvent[];
  at: number;
  now: number;
  text: string;
}) => {
  const [all, setAll] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const shown = all ? events : events.slice(0, EVENTS_SHOWN);
  return (
    <Message>
      <MessageContent className="gap-1.5">
        <MessageHeader className={HEADER}>
          <SenderLink tenantId={tenantId} sentBy={sentBy} sender="Subscription" /> <TimeOf at={at} now={now} />
        </MessageHeader>
        <Bubble variant="tinted" className={cn("max-w-full md:max-w-[80%]", promptOpen && "w-full")}>
          <BubbleContent className="grid w-full grid-cols-[minmax(0,1fr)] py-1.5">
            <ul className="grid grid-cols-[minmax(0,1fr)]">
              {shown.map((delivered) => (
                <li key={delivered.eventId}>
                  <DeliveredRow tenantId={tenantId} delivered={delivered} />
                </li>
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

const ROW =
  "flex w-full min-w-0 gap-2 px-3 py-2 text-left text-xs outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-sm:items-center";
const INSET = "bg-[color-mix(in_srgb,currentColor_5%,transparent)]";

const Failed = () => (
  <span className="inline-flex shrink-0 items-center gap-1 font-medium text-destructive">
    <CircleXIcon className="size-3.5" aria-hidden /> Failed
  </span>
);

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
      failed ? "bg-destructive/8 text-destructive" : INSET,
    )}
  >
    {children}
  </pre>
);

const ToolRow = ({ call, live }: { call: ToolCall; live: boolean }) => {
  const [open, setOpen] = useState(false);
  const { outcome, result, tool, argument } = call;
  const failed = outcome?.failed === true;
  const text = result ?? outcome?.text;
  return (
    <li className={cn(failed && "bg-destructive/6")}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={ROW}>
        <span className="max-w-[45%] min-w-9 shrink-0 truncate font-mono text-faint">{toolLabel(tool)}</span>
        <CallText call={call} />
        {failed && <Failed />}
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
        <div className="px-3 pb-2 font-mono text-xs text-destructive">
          <p className="line-clamp-2 whitespace-pre-line wrap-anywhere">{outcome.text}</p>
        </div>
      )}
      {open && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2 px-3 pb-3 text-xs">
          {toolLabel(tool) !== tool && <p className="font-mono text-faint wrap-anywhere">{tool}</p>}
          <Printed>{argument}</Printed>
          {text !== undefined && text !== "" && <Printed failed={failed}>{text}</Printed>}
          {text === "" && <p className="text-faint">It printed nothing.</p>}
          {outcome?.isCut === true && <p className="text-faint">The result is longer than this.</p>}
        </div>
      )}
    </li>
  );
};

const ToolCalls = ({ calls, live }: { calls: ToolCall[]; live: boolean }) => {
  const [all, setAll] = useState(false);
  const kept = calls.filter((call, index) => index >= calls.length - CALLS_SHOWN || call.outcome?.failed === true);
  const others = calls.length > CALLS_WITHOUT_FOLD ? calls.length - kept.length : 0;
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
        {(others > 0 && !all ? kept : calls).map((call, index, shown) => (
          <ToolRow key={call.id} call={call} live={live && index === shown.length - 1} />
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
    now,
    live,
  }: {
    block: TranscriptBlock;
    turn: TurnSummary;
    sender: Sender;
    now: number;
    live: boolean;
  }) => {
    if (block.kind === "Note") return <p className="px-3 text-xs text-faint">{block.text}</p>;
    if (block.kind === "Prompt") {
      const events = deliveredEvents(turn.sender);
      if (events.length > 0)
        return <WokenMessage turn={turn} events={events} at={block.at} now={now} text={block.text} />;
      return (
        <SentMessage
          sender={sender}
          from={<SenderLink tenantId={turn.tenantId} sentBy={turn.sender} sender={sender} />}
          at={block.at}
          now={now}
          text={block.text}
        />
      );
    }
    if (block.kind === "Steer")
      return <SentMessage sender="Steer" at={block.at} now={now} text={block.text} note={STEER_NOTES[block.state]} />;
    return (
      <Message>
        <MessageContent className="gap-1.5">
          <MessageHeader className={HEADER}>
            {block.kind} <TimeOf at={block.at} now={now} />
          </MessageHeader>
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
            <ToolCalls calls={block.calls} live={live} />
          )}
        </MessageContent>
      </Message>
    );
  },
);
