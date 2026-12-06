import { type ReactNode, useId, useState } from "react";
import type { Host } from "../api/port";
import { ConfirmDialog, type ConfirmMutation } from "./confirm-dialog";
import { Textarea } from "./ui/input";

export const HostNameConfirmDialog = ({
  host,
  title,
  description,
  confirmLabel,
  pendingLabel,
  mutation,
  onConfirm,
  onClose,
}: {
  host: Host;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  pendingLabel: string;
  mutation: ConfirmMutation;
  onConfirm: () => void;
  onClose: () => void;
}) => {
  const [typed, setTyped] = useState("");
  const confirmId = useId();
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title={title}
      description={
        <>
          {description}
          <label htmlFor={confirmId} className="mt-2 text-foreground wrap-anywhere">
            Type <span className="font-mono whitespace-pre-wrap">{host.name}</span> to confirm
          </label>
          <Textarea
            id={confirmId}
            rows={1}
            className="min-h-9"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
          />
        </>
      }
      cancelLabel="Cancel"
      confirmLabel={confirmLabel}
      pendingLabel={pendingLabel}
      destructive
      confirmDisabled={typed !== host.name}
      mutation={mutation}
      refusalActions={null}
      onConfirm={onConfirm}
    />
  );
};
