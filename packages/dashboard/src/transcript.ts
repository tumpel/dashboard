import type { TranscriptPage, TranscriptText } from "./api/port";

export const TRANSCRIPT_READ_MS = 1000;
export const TRANSCRIPT_PAGE_BYTES = 262144;

export interface TranscriptView {
  lines: TranscriptText[];
  cursor: number;
  finished: boolean;
  unrecognised: boolean;
}

export const EMPTY_TRANSCRIPT: TranscriptView = {
  lines: [],
  cursor: 0,
  finished: false,
  unrecognised: false,
};

export const mergePage = (view: TranscriptView, page: TranscriptPage): TranscriptView => {
  if (page.form === "Unrecognised") return { ...view, unrecognised: true };
  const lines = page.form === "Raw" ? page.lines : page.turns.flatMap((turn) => turn.lines);
  return {
    lines: [...view.lines, ...lines.filter((line) => line.lineSeq > view.cursor)],
    cursor: Math.max(view.cursor, page.cursor),
    finished: view.finished || page.finished,
    unrecognised: false,
  };
};

export const mergeFrame = (
  view: TranscriptView,
  frame: { after: number; page: TranscriptPage },
): { view: TranscriptView; gap: boolean } =>
  frame.after > view.cursor ? { view, gap: true } : { view: mergePage(view, frame.page), gap: false };
