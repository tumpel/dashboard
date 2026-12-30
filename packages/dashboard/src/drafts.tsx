import { createContext, type Dispatch, type ReactNode, type SetStateAction, useContext, useState } from "react";
import { storageOf } from "./auth/token-store";

interface Draft {
  text: string;
  survivesReload: boolean;
}

type Drafts = Readonly<Record<string, Draft>>;

const DraftsContext = createContext<readonly [Drafts, Dispatch<SetStateAction<Drafts>>] | null>(null);

export const DraftsProvider = ({ children }: { children: ReactNode }) => (
  <DraftsContext.Provider value={useState<Drafts>({})}>{children}</DraftsContext.Provider>
);

const keyOf = (sessionId: string): string => `tumpel.draft.${sessionId}`;

const storedText = (sessionId: string): string => storageOf("sessionStorage")?.getItem(keyOf(sessionId)) ?? "";

const store = (sessionId: string, text: string): boolean => {
  const storage = storageOf("sessionStorage");
  storage?.removeItem(keyOf(sessionId));
  if (text === "") return true;
  try {
    storage?.setItem(keyOf(sessionId), text);
  } catch {
    return false;
  }
  return storage !== null;
};

export const useDraft = (sessionId: string) => {
  const context = useContext(DraftsContext);
  if (context === null) throw new Error("useDraft needs a DraftsProvider above it; the app shell holds one");
  const [drafts, setDrafts] = context;
  const draft = drafts[sessionId] ?? { text: storedText(sessionId), survivesReload: true };
  const write = (text: string): void => {
    const survivesReload = store(sessionId, text);
    setDrafts((current) => ({ ...current, [sessionId]: { text, survivesReload } }));
  };
  const clearSubmitted = (submitted: string): void => {
    if (storedText(sessionId) === submitted) store(sessionId, "");
    setDrafts((current) =>
      (current[sessionId]?.text ?? submitted) === submitted
        ? { ...current, [sessionId]: { text: "", survivesReload: true } }
        : current,
    );
  };
  return { ...draft, write, clearSubmitted };
};
