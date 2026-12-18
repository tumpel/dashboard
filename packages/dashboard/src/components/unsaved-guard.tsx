import { useBlocker } from "@tanstack/react-router";
import { type ReactNode, useRef, useState } from "react";
import { ConfirmDialog } from "./confirm-dialog";

interface GuardLocation {
  pathname: string;
  search: unknown;
}

export type Leaves = (current: GuardLocation, next: GuardLocation) => boolean;

const pathChanges: Leaves = (current, next) => current.pathname !== next.pathname;

export const useUnsavedGuard = (
  dirty: boolean,
  leaves: Leaves = pathChanges,
): { release: () => void; leave: (proceed: () => void) => void; dialog: ReactNode } => {
  const released = useRef(false);
  const dirtyNow = useRef(dirty);
  dirtyNow.current = dirty;
  const [pending, setPending] = useState<(() => void) | null>(null);
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => dirtyNow.current && !released.current && leaves(current, next),
    enableBeforeUnload: () => dirtyNow.current && !released.current,
    withResolver: true,
  });
  const dialog = (
    <ConfirmDialog
      open={blocker.status === "blocked" || pending !== null}
      onClose={() => {
        setPending(null);
        blocker.reset?.();
      }}
      title="Leave without saving?"
      description="Your edits on this page are not saved. Leaving discards them."
      cancelLabel="Keep editing"
      confirmLabel="Discard edits"
      pendingLabel="Discard edits"
      destructive
      confirmDisabled={false}
      mutation={null}
      refusalActions={null}
      onConfirm={() => {
        if (pending === null) blocker.proceed?.();
        else {
          setPending(null);
          pending();
        }
      }}
    />
  );
  return {
    release: () => {
      released.current = true;
    },
    leave: (proceed) => {
      if (dirtyNow.current && !released.current) setPending(() => proceed);
      else proceed();
    },
    dialog,
  };
};
