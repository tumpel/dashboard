import type { QueryFunction } from "@tanstack/react-query";
import type { Steer, TranscriptPage, TranscriptText, TurnSummary } from "./api/port";
import { type ToolDetail, type TurnWork, toolDetailOf } from "./preview-contract.ts";

export const TRANSCRIPT_PAGE_BYTES = 262144;

export interface TranscriptView {
  lines: TranscriptText[];
  cursor: number;
  finished: boolean;
  unrecognised: boolean;
  drained: boolean;
}

export type TranscriptBlock =
  | { kind: "Prompt"; id: string; text: string; at: number }
  | { kind: "Steer"; id: string; text: string; at: number; state: Steer["state"] }
  | { kind: "Agent"; id: string; at: number | undefined; lineSeq: number; texts: { id: string; text: string }[] }
  | { kind: "Tool"; id: string; at: number | undefined; calls: ToolCall[] }
  | { kind: "Note"; id: string; text: string };

export type ToolCall = { id: string; tool: string; argument: string } & ToolDetail;

export type Sender =
  | "You"
  | "Another person"
  | "This session"
  | "Another session"
  | "Trigger"
  | "Subscription"
  | "Prebuild"
  | "Prompt"
  | "Steer";

export const senderOf = (
  sentBy: TurnSummary["sender"],
  { principalId, sessionId }: { principalId: string | undefined; sessionId: string },
): Sender => {
  if (sentBy === undefined || sentBy.kind === "Unrecognised") return "Prompt";
  if (sentBy.kind === "Person") return sentBy.principalId === principalId ? "You" : "Another person";
  if (sentBy.kind === "Turn") return sentBy.sessionId === sessionId ? "This session" : "Another session";
  return sentBy.kind;
};

export const toolLabel = (tool: string): string => {
  const [, server, name] = /^mcp__(.+?)__(.+)$/.exec(tool) ?? [];
  if (server === undefined || name === undefined) return tool;
  return name.startsWith(`${server}_`) ? name.slice(server.length + 1) : name;
};

export const EMPTY_TRANSCRIPT: TranscriptView = {
  lines: [],
  cursor: 0,
  finished: false,
  unrecognised: false,
  drained: false,
};

export const mergePage = (view: TranscriptView, page: TranscriptPage): TranscriptView => {
  if (page.form === "Unrecognised") return { ...view, unrecognised: true };
  const lines = page.form === "Raw" ? page.lines : page.turns.flatMap((turn) => turn.lines);
  return {
    ...view,
    lines: [...view.lines, ...lines.filter((line) => line.lineSeq > view.cursor)],
    cursor: Math.max(view.cursor, page.cursor),
    finished: view.finished || page.finished,
    unrecognised: false,
  };
};

export const drainTranscript =
  (readPage: (after: number, signal: AbortSignal) => Promise<TranscriptPage>): QueryFunction<TranscriptView> =>
  async ({ client, queryKey, signal }) => {
    const cachedView = (): TranscriptView => client.getQueryData<TranscriptView>(queryKey) ?? EMPTY_TRANSCRIPT;
    for (;;) {
      const after = cachedView().cursor;
      const page = await readPage(after, signal);
      const view = mergePage(cachedView(), page);
      if (page.form === "Unrecognised" || page.finished || page.cursor === after) return { ...view, drained: true };
      client.setQueryData(queryKey, view);
    }
  };

const partsOf = ({ parts, text }: TranscriptText): NonNullable<TranscriptText["parts"]> =>
  parts === undefined || parts.some((part) => part.kind === "Unrecognised") ? [{ kind: "Text", text }] : parts;

export const timeSpent = (ms: number): string => {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = `${Math.floor(minutes / 60)} h`;
  return minutes % 60 === 0 ? hours : `${hours} ${minutes % 60} min`;
};

const steerBlock = ({ steerId, prompt, createdAt, state }: Steer): TranscriptBlock => ({
  kind: "Steer",
  id: steerId,
  text: prompt,
  at: createdAt,
  state,
});

export const blocksOf = ({
  turnId,
  prompt,
  promptedAt,
  steers,
  lines,
}: {
  turnId: string;
  prompt: string | undefined;
  promptedAt: number;
  steers: readonly Steer[];
  lines: readonly TranscriptText[];
}): TranscriptBlock[] => {
  const blocks: TranscriptBlock[] =
    prompt === undefined ? [] : [{ kind: "Prompt", id: turnId, text: prompt, at: promptedAt }];
  let placed = 0;
  for (const line of lines) {
    const { createdAt } = line;
    for (
      let next = steers[placed];
      next !== undefined && createdAt !== undefined && next.createdAt < createdAt;
      next = steers[placed]
    ) {
      blocks.push(steerBlock(next));
      placed += 1;
    }
    for (const [position, part] of partsOf(line).entries()) {
      const last = blocks.at(-1);
      const id = `${turnId}-${line.lineSeq}-${position}`;
      if (part.kind === "Report") {
        if (part.usage === undefined) blocks.push({ kind: "Note", id, text: part.text });
      }
      if (part.kind === "Text") {
        if (last?.kind === "Agent") last.texts.push({ id, text: part.text });
        else blocks.push({ kind: "Agent", id, at: createdAt, lineSeq: line.lineSeq, texts: [{ id, text: part.text }] });
      }
      if (part.kind === "ToolCall") {
        const call = { id, tool: part.tool, argument: part.argument, ...toolDetailOf(part) };
        if (last?.kind === "Tool") last.calls.push(call);
        else blocks.push({ kind: "Tool", id, at: createdAt, calls: [call] });
      }
    }
  }
  blocks.push(...steers.slice(placed).map(steerBlock));
  return blocks;
};

const counted = (count: number | undefined, one: string): string[] =>
  count === undefined || count === 0 ? [] : [`${count} ${one}${count === 1 ? "" : "s"}`];

const doneText = (first: string, toolCalls: number | undefined, failedToolCalls: number | undefined): string =>
  [
    first,
    ...counted(toolCalls, "tool call"),
    ...(failedToolCalls === undefined || failedToolCalls === 0 ? [] : [`${failedToolCalls} failed`]),
  ].join(", ");

export const workText = ({ startedAt, endedAt, toolCalls, failedToolCalls }: TurnWork): string =>
  doneText(`Worked ${timeSpent(Date.parse(endedAt) - Date.parse(startedAt))}`, toolCalls, failedToolCalls);

export const earlierText = (blocks: readonly TranscriptBlock[]): string => {
  const calls = blocks.flatMap((block) => (block.kind === "Tool" ? block.calls : []));
  return doneText("Earlier in this turn", calls.length, calls.filter(({ outcome }) => outcome?.failed).length);
};

export interface TurnParts {
  prompt: TranscriptBlock[];
  work: TranscriptBlock[];
  answer: TranscriptBlock[];
}

export const turnParts = (blocks: readonly TranscriptBlock[], work: TurnWork | undefined): TurnParts => {
  const prompt = blocks.slice(0, blocks[0]?.kind === "Prompt" ? 1 : 0);
  const rest = blocks.slice(prompt.length);
  const answer = rest.findIndex((block) => block.kind === "Agent" && block.lineSeq === work?.answerLineSeq);
  if (answer === -1) return { prompt, work: rest, answer: [] };
  return { prompt, work: rest.slice(0, answer), answer: rest.slice(answer) };
};

const PATH_ARGUMENTS: ReadonlySet<string> = new Set(["file_path", "path", "notebook_path"]);

export const isPathCall = ({ argumentName }: ToolCall): boolean =>
  argumentName !== undefined && PATH_ARGUMENTS.has(argumentName);
