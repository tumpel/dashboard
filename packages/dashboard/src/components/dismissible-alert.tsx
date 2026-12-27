import { XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Alert, AlertAction, AlertTitle } from "./ui/alert";
import { Button } from "./ui/button";

export const DismissibleAlert = ({
  title,
  onDismiss,
  children,
}: {
  title: string;
  onDismiss: () => void;
  children: ReactNode;
}) => (
  <Alert variant="destructive" className="has-data-[slot=alert-action]:pr-12">
    <AlertTitle>{title}</AlertTitle>
    {children}
    <AlertAction>
      <Button size="icon-sm" variant="ghost" aria-label="Dismiss" onClick={onDismiss}>
        <XIcon />
      </Button>
    </AlertAction>
  </Alert>
);
