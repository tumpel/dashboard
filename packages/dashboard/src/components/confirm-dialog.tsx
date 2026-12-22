import { type ReactNode, useId, useState } from "react";
import { ProblemBlock } from "./problem-block";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";

export interface ConfirmMutation {
  isPending: boolean;
  error: Error | null;
  reset: () => void;
}

export const ConfirmDialog = ({
  open,
  onClose,
  title,
  description,
  cancelLabel,
  confirmLabel,
  pendingLabel,
  destructive,
  confirmDisabled,
  requireName,
  mutation,
  refusalActions,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: ReactNode;
  cancelLabel: string;
  confirmLabel: string;
  pendingLabel: string;
  destructive: boolean;
  confirmDisabled: boolean;
  requireName?: string;
  mutation: ConfirmMutation | null;
  refusalActions: ReactNode;
  onConfirm: () => void;
}) => {
  const refusal = mutation?.error ?? null;
  const pending = mutation?.isPending ?? false;
  const nameId = useId();
  const [typed, setTyped] = useState("");
  const close = () => {
    mutation?.reset();
    setTyped("");
    onClose();
  };
  const nameMatches = requireName === undefined || typed === requireName;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription render={<div className="grid gap-1" />}>{description}</DialogDescription>
        {requireName !== undefined && refusal === null && (
          <div className="grid gap-2 text-sm">
            <label htmlFor={nameId} className="font-medium">
              Type <span className="wrap-anywhere font-semibold">{requireName}</span> to confirm
            </label>
            <Input
              id={nameId}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        )}
        {refusal !== null && <ProblemBlock error={refusal} actions={refusalActions} />}
        <DialogFooter>
          <Button variant="outline" onClick={close} autoFocus>
            {refusal === null ? cancelLabel : "Close"}
          </Button>
          {refusal === null && (
            <Button
              variant={destructive ? "destructive" : "default"}
              disabled={confirmDisabled || !nameMatches || pending}
              onClick={onConfirm}
            >
              {pending ? pendingLabel : confirmLabel}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
