import { PanelRightCloseIcon, PanelRightOpenIcon, XIcon } from "lucide-react";
import { type CSSProperties, type ReactNode, useCallback, useState } from "react";

import { Button } from "../components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "../components/ui/sheet";

import { useDesktop } from "./desktop";
import { resizable, storeCollapsed, storedCollapsed, storedWidth } from "./pane";

const DEFAULT_WIDTH = { third: "max(33.333%, 20rem)", "two-thirds": "66.667%" };

export function RightPanel({
  title,
  description,
  width = "third",
  onClose,
  children,
}: {
  title: string;
  description?: ReactNode;
  width?: "third" | "two-thirds";
  onClose: () => void;
  children: ReactNode;
}) {
  const name = `panel-${width}`;
  const desktop = useDesktop();
  const [collapsed, setCollapsed] = useState(() => storedCollapsed("panel"));
  const stored = storedWidth(name);

  const collapse = (next: boolean) => {
    storeCollapsed("panel", next);
    setCollapsed(next);
  };

  const resize = useCallback(
    (handle: HTMLHRElement) => {
      const pane = handle.parentElement;
      if (pane === null) throw new Error("The resize handle needs a panel around it");
      return resizable(handle, {
        name,
        edge: "start",
        min: 320,
        max: () => document.documentElement.clientWidth - 48,
        width: () => pane.getBoundingClientRect().width,
        apply: (w) => pane.style.setProperty("--panel-w", `${w}px`),
      });
    },
    [name],
  );

  if (collapsed && desktop)
    return (
      <aside
        aria-label={title}
        className="fixed top-14 right-0 bottom-0 z-20 flex w-12 flex-col items-center gap-2 py-4"
      >
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Expand ${title}`}
          aria-expanded={false}
          onClick={() => collapse(false)}
        >
          <PanelRightOpenIcon />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
          <XIcon />
        </Button>
      </aside>
    );

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        showCloseButton={false}
        style={{ "--panel-w": stored ? `${stored}px` : DEFAULT_WIDTH[width] } as CSSProperties}
        className="bg-card p-0 sm:data-[side=right]:max-w-none md:data-[side=right]:w-(--panel-w)"
      >
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6">
          <header className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-lg font-title">{title}</SheetTitle>
              {description !== undefined && <SheetDescription>{description}</SheetDescription>}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="hidden md:inline-flex"
              aria-label={`Collapse ${title}`}
              aria-expanded
              onClick={() => collapse(true)}
            >
              <PanelRightCloseIcon />
            </Button>
            <SheetClose render={<Button variant="ghost" size="icon" aria-label="Close" />}>
              <XIcon />
            </SheetClose>
          </header>
          {children}
        </div>
        <hr
          ref={resize}
          aria-orientation="vertical"
          aria-label={`Resize ${title}`}
          tabIndex={0}
          className="pane-handle -left-1 hidden md:block"
        />
      </SheetContent>
    </Sheet>
  );
}
