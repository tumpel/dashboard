import { useSyncExternalStore } from "react";

const changes = new EventTarget();
const keyOf = (sessionId: string): string => `tumpel.draft.${sessionId}`;

const subscribe = (listener: () => void): (() => void) => {
  changes.addEventListener("change", listener);
  return () => changes.removeEventListener("change", listener);
};

const draftOf = (sessionId: string): string => window.sessionStorage.getItem(keyOf(sessionId)) ?? "";

export const keepDraft = (sessionId: string, text: string): void => {
  if (text === "") window.sessionStorage.removeItem(keyOf(sessionId));
  else window.sessionStorage.setItem(keyOf(sessionId), text);
  changes.dispatchEvent(new Event("change"));
};

export const clearSentDraft = (sessionId: string, prompt: string): void => {
  if (draftOf(sessionId).trim() === prompt) keepDraft(sessionId, "");
};

export const useDraft = (sessionId: string): string => useSyncExternalStore(subscribe, () => draftOf(sessionId));
