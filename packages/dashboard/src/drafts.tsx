import { createContext, type ReactNode, useContext, useRef, useState } from "react";
import { storageOf } from "./auth/token-store";

interface Draft {
  text: string;
  revision: number;
  survivesReload: boolean;
}

type Drafts = Readonly<Record<string, Draft>>;

interface DraftsContextValue {
  drafts: Drafts;
  write: (sessionId: string, text: string) => void;
  clearRevision: (sessionId: string, revision: number) => void;
}

const DraftsContext = createContext<DraftsContextValue | null>(null);

const keyOf = (sessionId: string): string => `tumpel.draft.${sessionId}`;

const stored = (sessionId: string): Draft => ({
  text: storageOf("sessionStorage")?.getItem(keyOf(sessionId)) ?? "",
  revision: 0,
  survivesReload: true,
});

const store = (sessionId: string, text: string): boolean => {
  const storage = storageOf("sessionStorage");
  if (text === "") {
    storage?.removeItem(keyOf(sessionId));
    return true;
  }
  try {
    storage?.setItem(keyOf(sessionId), text);
  } catch {
    return false;
  }
  return storage !== null;
};

export const DraftsProvider = ({ children }: { children: ReactNode }) => {
  const [drafts, setDrafts] = useState<Drafts>({});
  const latest = useRef(drafts);
  const revisionOf = (sessionId: string): number => latest.current[sessionId]?.revision ?? 0;
  const write = (sessionId: string, text: string): void => {
    const draft = { text, revision: revisionOf(sessionId) + 1, survivesReload: store(sessionId, text) };
    latest.current = { ...latest.current, [sessionId]: draft };
    setDrafts(latest.current);
  };
  const clearRevision = (sessionId: string, revision: number): void => {
    if (revisionOf(sessionId) === revision) write(sessionId, "");
  };
  return <DraftsContext.Provider value={{ drafts, write, clearRevision }}>{children}</DraftsContext.Provider>;
};

export const useDraft = (sessionId: string) => {
  const context = useContext(DraftsContext);
  if (context === null) throw new Error("useDraft needs a DraftsProvider above it; the app shell holds one");
  const { drafts, write, clearRevision } = context;
  return {
    ...(drafts[sessionId] ?? stored(sessionId)),
    write: (text: string) => write(sessionId, text),
    clearRevision: (revision: number) => clearRevision(sessionId, revision),
  };
};
