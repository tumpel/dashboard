export type Titled<T> = T & { title?: string };

export type TitledTrigger<T> = T & { sessionTitle?: string };

export interface NextPaths {
  "/v1/sessions/{sessionId}/title": {
    put: {
      parameters: { path: { sessionId: string } };
      requestBody: { content: { "application/json": { title: string } } };
      responses: { 200: { content: { "application/json": unknown } } };
    };
  };
}

export interface TurnWork {
  startedAt: string;
  endedAt: string;
  toolCalls?: number;
  failedToolCalls?: number;
  answerLineSeq?: number;
}

type Caller =
  | { kind: "Person"; principalId: string }
  | { kind: "Turn"; sessionId: string; turnId: string }
  | { kind: "Unrecognised" };

export type Worked<T> = T extends { state: "Failed" }
  ? T & { work?: TurnWork; cancelledBy?: Caller; foldedInto?: string }
  : T & { work?: TurnWork };

export interface CompactToolOutcome {
  callId: string;
  lineSeq: number;
  failed: boolean;
  text?: string;
  isCut: boolean;
}

type Detailed<P> = P extends { kind: "ToolCall" }
  ? P & { callId?: string; argumentName?: string; description?: string; input?: string }
  : P;

export type DetailedLine<L extends { parts?: unknown[] }> = Omit<L, "parts"> & {
  parts?: Detailed<NonNullable<L["parts"]>[number]>[];
};

export type DetailedPage<P, L> = P extends { form: "Compact"; turns: (infer T)[] }
  ? Omit<P, "turns"> & { turns: (Omit<T, "lines"> & { lines: L[]; outcomes?: CompactToolOutcome[] })[] }
  : P;

export interface WorkTask {
  title: string;
  state: "Open" | "Blocked" | "Done" | "Unrecognised";
  url?: string;
  note?: string;
}

export interface WorkReport {
  title: string;
  tasks: WorkTask[];
  reportedAt: string;
}

export interface WorkProgress {
  title: string;
  total: number;
  done: number;
  blocked: number;
  reportedAt: string;
}
