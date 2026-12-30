import type { QueryFunction } from "@tanstack/react-query";
import type { CompactToolOutcome, Steer, TranscriptPage, TranscriptText, TurnSummary, TurnWork } from "./api/port";

export const TRANSCRIPT_PAGE_BYTES = 262144;

export interface TranscriptView {
  lines: TranscriptText[];
  outcomes: CompactToolOutcome[];
  cursor: number;
  finished: boolean;
  unrecognised: boolean;
  drained: boolean;
  beginning?: TranscriptView;
  endFrom?: number;
}

type Part = NonNullable<TranscriptText["parts"]>[number];

export type ToolCall = Omit<Extract<Part, { kind: "ToolCall" }>, "kind"> & {
  id: string;
  lineSeq: number;
  outcome?: CompactToolOutcome;
};

export type TranscriptBlock =
  | { kind: "Prompt"; id: string; text: string; at: number }
  | { kind: "Steer"; id: string; text: string; at: number; state: Steer["state"] }
  | { kind: "Agent"; id: string; at?: number; lineSeq: number; texts: { id: string; text: string }[] }
  | { kind: "Tool"; id: string; at?: number; calls: ToolCall[] }
  | { kind: "Note"; id: string; text: string };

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

export const EMPTY_TRANSCRIPT: TranscriptView = {
  lines: [],
  outcomes: [],
  cursor: 0,
  finished: false,
  unrecognised: false,
  drained: false,
};

export const mergePage = (view: TranscriptView, page: TranscriptPage): TranscriptView => {
  if (page.form === "Unrecognised") return { ...view, unrecognised: true };
  const isNew = ({ lineSeq }: { lineSeq: number }): boolean => lineSeq > view.cursor;
  const lines = page.form === "Raw" ? page.lines : page.turns.flatMap((turn) => turn.lines);
  const outcomes = page.form === "Raw" ? [] : page.turns.flatMap((turn) => turn.outcomes ?? []);
  return {
    ...view,
    lines: [...view.lines, ...lines.filter(isNew)],
    outcomes: [...view.outcomes, ...outcomes.filter(isNew)],
    cursor: Math.max(view.cursor, page.cursor),
    finished: view.finished || page.finished,
    unrecognised: false,
  };
};

const joinBeginning = ({ beginning = EMPTY_TRANSCRIPT, ...end }: TranscriptView): TranscriptView => {
  const isNew = ({ lineSeq }: { lineSeq: number }): boolean => lineSeq > beginning.cursor;
  return {
    ...end,
    lines: [...beginning.lines, ...end.lines.filter(isNew)],
    outcomes: [...beginning.outcomes, ...end.outcomes.filter(isNew)],
    cursor: Math.max(beginning.cursor, end.cursor),
  };
};

const mergeBeginning = (view: TranscriptView, known: TranscriptView, page: TranscriptPage): TranscriptView => {
  const beginning = mergePage(known, page);
  const [firstOfEnd] = view.lines;
  const isWhole =
    firstOfEnd === undefined || beginning.cursor <= known.cursor || beginning.cursor >= firstOfEnd.lineSeq - 1;
  return isWhole ? { ...joinBeginning({ ...view, beginning }), drained: true } : { ...view, beginning };
};

export const drainTranscript =
  (
    readPage: (after: number, signal: AbortSignal) => Promise<TranscriptPage>,
    firstLineSeq = 1,
    readEnd?: (signal: AbortSignal) => Promise<TranscriptView>,
  ): QueryFunction<TranscriptView> =>
  async ({ client, queryKey, signal }) => {
    const cachedView = (): TranscriptView =>
      client.getQueryData<TranscriptView>(queryKey) ?? { ...EMPTY_TRANSCRIPT, cursor: firstLineSeq - 1 };
    if (readEnd !== undefined && client.getQueryData(queryKey) === undefined) {
      const end = await readEnd(signal);
      const endFrom = end.lines[0]?.lineSeq;
      if (endFrom !== undefined) client.setQueryData(queryKey, { ...end, endFrom, beginning: EMPTY_TRANSCRIPT });
    }
    for (;;) {
      const { beginning, cursor } = cachedView();
      const after = beginning?.cursor ?? cursor;
      const page = await readPage(after, signal);
      if (beginning !== undefined && page.form !== "Unrecognised") {
        client.setQueryData(queryKey, mergeBeginning(cachedView(), beginning, page));
        continue;
      }
      const view = mergePage(cachedView(), page);
      if (page.form === "Unrecognised" || page.finished || page.cursor <= after) {
        return { ...joinBeginning(view), drained: true };
      }
      client.setQueryData(queryKey, view);
    }
  };

const partsOf = ({ parts, text }: TranscriptText): Part[] =>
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
  outcomes,
  endFrom,
}: {
  turnId: string;
  prompt: string | undefined;
  promptedAt: number;
  steers: readonly Steer[];
  lines: readonly TranscriptText[];
  outcomes: readonly CompactToolOutcome[];
  endFrom?: number | undefined;
}): TranscriptBlock[] => {
  const blocks: TranscriptBlock[] =
    prompt === undefined ? [] : [{ kind: "Prompt", id: turnId, text: prompt, at: promptedAt }];
  const callsById = new Map<string, ToolCall[]>();
  let placed = 0;
  let endStart = 0;
  for (const line of lines) {
    const { createdAt: at, lineSeq } = line;
    for (
      let next = steers[placed];
      next !== undefined && at !== undefined && next.createdAt < at;
      next = steers[placed]
    ) {
      blocks.push(steerBlock(next));
      placed += 1;
    }
    if (lineSeq === endFrom) endStart = blocks.length;
    for (const [position, part] of partsOf(line).entries()) {
      const last = blocks.length > endStart ? blocks.at(-1) : undefined;
      const id = `${turnId}-${lineSeq}-${position}`;
      if (part.kind === "Report" && part.usage === undefined) blocks.push({ kind: "Note", id, text: part.text });
      if (part.kind === "Text") {
        if (last?.kind === "Agent") last.texts.push({ id, text: part.text });
        else blocks.push({ kind: "Agent", id, at, lineSeq, texts: [{ id, text: part.text }] });
      }
      if (part.kind === "ToolCall") {
        const { kind: _, ...detail } = part;
        const call: ToolCall = { ...detail, id, lineSeq };
        if (last?.kind === "Tool") last.calls.push(call);
        else blocks.push({ kind: "Tool", id, at, calls: [call] });
        if (call.callId !== undefined) callsById.set(call.callId, [...(callsById.get(call.callId) ?? []), call]);
      }
    }
  }
  for (const outcome of outcomes) {
    const call = callsById.get(outcome.callId)?.findLast(({ lineSeq }) => lineSeq <= outcome.lineSeq);
    if (call !== undefined) call.outcome = outcome;
  }
  blocks.push(...steers.slice(placed).map(steerBlock));
  return blocks;
};

export const endBlocksOf = (turn: Parameters<typeof blocksOf>[0]): TranscriptBlock[] => {
  const from = turn.lines[0]?.createdAt ?? turn.promptedAt;
  return blocksOf({ ...turn, steers: turn.steers.filter(({ createdAt }) => createdAt >= from) });
};

export const countBefore = (steps: readonly TranscriptBlock[], opensAt: string | undefined): number => {
  if (opensAt === undefined) return 0;
  const position = steps.findIndex(({ id }) => id === opensAt);
  return position === -1 ? steps.length : position;
};

export const lastWorkOf = (blocks: readonly TranscriptBlock[]): TranscriptBlock | undefined =>
  blocks.findLast(({ kind }) => kind !== "Steer");

const workDone = (first: string, toolCalls = 0, failedToolCalls = 0): string =>
  [
    first,
    ...(toolCalls === 0 ? [] : [`${toolCalls} tool call${toolCalls === 1 ? "" : "s"}`]),
    ...(failedToolCalls === 0 ? [] : [`${failedToolCalls} failed`]),
  ].join(", ");

export const workText = ({ startedAt, endedAt, toolCalls, failedToolCalls }: TurnWork): string =>
  workDone(`Worked ${timeSpent(Date.parse(endedAt) - Date.parse(startedAt))}`, toolCalls, failedToolCalls);

export const earlierText = (blocks: readonly TranscriptBlock[]): string => {
  const calls = blocks.flatMap((block) => (block.kind === "Tool" ? block.calls : []));
  return workDone("Earlier in this turn", calls.length, calls.filter(({ outcome }) => outcome?.failed).length);
};

export const turnParts = (
  blocks: readonly TranscriptBlock[],
  work: TurnWork | undefined,
): Record<"prompt" | "steps" | "answer", TranscriptBlock[]> => {
  const prompt = blocks.slice(0, blocks[0]?.kind === "Prompt" ? 1 : 0);
  const rest = blocks.slice(prompt.length);
  const answer = rest.findIndex((block) => block.kind === "Agent" && block.lineSeq === work?.answerLineSeq);
  if (answer === -1) return { prompt, steps: rest, answer: [] };
  return { prompt, steps: rest.slice(0, answer), answer: rest.slice(answer) };
};

const TOOL_OF_A_SERVER = /^(?:mcp__(.+?)__|([^.]+)\.)(.+)$/;

export const toolLabel = (tool: string): string => {
  const [, mcpServer, server = mcpServer, name] = TOOL_OF_A_SERVER.exec(tool) ?? [];
  if (name === undefined) return tool;
  return name.startsWith(`${server}_`) ? name.slice(`${server}_`.length) : name;
};

const PATH_ARGUMENTS: ReadonlySet<string | undefined> = new Set(["file_path", "filePath", "path", "notebook_path"]);

export const isPathCall = ({ argumentName }: ToolCall): boolean => PATH_ARGUMENTS.has(argumentName);

export interface ToolArgument {
  name?: string;
  text: string;
}

const argumentRecord = (input: string): Record<string, unknown> | undefined => {
  try {
    const value: unknown = JSON.parse(input);
    return typeof value === "object" && value !== null ? { ...value } : undefined;
  } catch {
    return undefined;
  }
};

export const argumentsOf = ({ argument, description }: ToolCall, input: string | undefined): ToolArgument[] => {
  if (input === undefined) return [{ text: argument }];
  const record = argumentRecord(input);
  if (record === undefined) return [{ text: input }];
  const shown = Object.entries(record).filter(([name]) => name !== "description" || description === undefined);
  return shown.map(([name, value]) => ({
    ...(shown.length > 1 && { name }),
    text: typeof value === "string" ? value : JSON.stringify(value, null, 2),
  }));
};
