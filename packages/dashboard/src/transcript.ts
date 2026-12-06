import type { TranscriptPage, TranscriptText } from "./api/port";

export const LIVE_READ_MS = 500;
export const DRAIN_READ_MS = 1000;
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

export const appendPage = (view: TranscriptView, page: TranscriptPage): TranscriptView => {
  if (page.form === "Unrecognised") return { ...view, unrecognised: true };
  return {
    lines: [...view.lines, ...(page.form === "Raw" ? page.lines : page.turns.flatMap((turn) => turn.lines))],
    cursor: page.cursor,
    finished: page.finished,
    unrecognised: false,
  };
};

export const nextReadIn = (
  state: { status: string; data: TranscriptView | undefined },
  turnRunning: boolean,
): number | false => {
  if (state.status === "error") return false;
  const view = state.data;
  if (view === undefined || view.finished || view.unrecognised) return false;
  return turnRunning ? LIVE_READ_MS : DRAIN_READ_MS;
};
