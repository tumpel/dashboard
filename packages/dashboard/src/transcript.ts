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

const linesOf = (page: Exclude<TranscriptPage, { form: "Unrecognised" }>): TranscriptText[] =>
  page.form === "Raw" ? page.lines : page.turns.flatMap((turn) => turn.lines);

export const appendPage = (view: TranscriptView, page: TranscriptPage): TranscriptView => {
  if (page.form === "Unrecognised") return { ...view, unrecognised: true };
  return {
    lines: [...view.lines, ...linesOf(page)],
    cursor: page.cursor,
    finished: page.finished,
    unrecognised: false,
  };
};

export const mergePage = (view: TranscriptView, page: TranscriptPage): TranscriptView => {
  if (page.form === "Unrecognised") return { ...view, unrecognised: true };
  return {
    lines: [...view.lines, ...linesOf(page).filter((line) => line.lineSeq > view.cursor)],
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
