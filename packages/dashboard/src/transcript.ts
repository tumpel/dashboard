import type { QueryFunction } from "@tanstack/react-query";
import type { Steer, TranscriptPage, TranscriptText } from "./api/port";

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
  | { kind: "Agent"; id: string; texts: { id: string; text: string }[] }
  | { kind: "Tool"; id: string; calls: { id: string; tool: string; argument: string }[] }
  | { kind: "Note"; id: string; text: string };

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
  }
  return [...blocks, ...steers.slice(placed).map(steerBlock)];
};
