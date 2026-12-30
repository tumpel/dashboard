import { PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";
import { type CSSProperties, type ReactNode, useCallback, useState } from "react";
import { cn } from "../lib";
import { resizable, storeCollapsed, storedCollapsed, storedWidth } from "../shell/pane";
import { Button } from "./ui/button";

const DEFAULT_WIDTH = 320;
const MIN_WIDTH = 288;

export const ThreeColumn = ({
  listTitle,
  name,
  list,
  item,
  empty,
}: {
  listTitle: string;
  name: string;
  list: ReactNode;
  item: ReactNode | null;
  empty: ReactNode;
}) => {
  const [collapsed, setCollapsed] = useState(() => storedCollapsed(name));
  const collapse = (next: boolean) => {
    storeCollapsed(name, next);
    setCollapsed(next);
  };
  const resize = useCallback(
    (handle: HTMLHRElement) => {
      const column = handle.parentElement;
      const row = column?.parentElement;
      if (column === null || row == null) throw new Error("The resize handle needs a list inside a row");
      return resizable(handle, {
        name,
        edge: "end",
        min: MIN_WIDTH,
        max: () => row.clientWidth / 2,
        width: () => column.getBoundingClientRect().width,
        apply: (width) => column.style.setProperty("--list-w", `${width}px`),
      });
    },
    [name],
  );
  return (
    <div className="flex h-full min-h-0">
      <section
        aria-label={listTitle}
        style={{ "--list-w": `${storedWidth(name) ?? DEFAULT_WIDTH}px` } as CSSProperties}
        className={cn(
          "relative flex min-h-0 w-full flex-col desktop:shrink-0",
          collapsed ? "desktop:w-12 desktop:items-center" : "desktop:w-[min(var(--list-w),50%)]",
          item !== null && "hidden desktop:flex",
        )}
      >
        <div className={cn("hidden h-10 shrink-0 items-center gap-2 pr-3 pl-7 desktop:flex", collapsed && "px-0")}>
          {!collapsed && <h2 className="min-w-0 flex-1 truncate text-sm font-label">{listTitle}</h2>}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={collapsed ? `Expand ${listTitle}` : `Collapse ${listTitle}`}
            aria-expanded={!collapsed}
            onClick={() => collapse(!collapsed)}
          >
            {collapsed ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
          </Button>
        </div>
        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-2 pb-24 desktop:pt-1 desktop:pb-6",
            collapsed && "desktop:hidden",
          )}
        >
          {list}
        </div>
        {!collapsed && (
          <>
            <hr
              ref={resize}
              aria-orientation="vertical"
              aria-label={`Resize ${listTitle}`}
              tabIndex={0}
              className="pane-handle left-full hidden before:absolute before:inset-y-0 before:-left-3 desktop:block pointer-coarse:before:w-11"
            />
            <span
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-full z-5 ml-1 hidden h-10 w-1 -translate-y-1/2 rounded-full bg-scrollbar desktop:pointer-coarse:block"
            />
          </>
        )}
      </section>
      <div
        className={cn(
          "flex min-h-0 min-w-0 flex-1 flex-col bg-card desktop:rounded-tl-xl",
          item === null && "hidden desktop:flex",
        )}
      >
        {item ?? empty}
      </div>
    </div>
  );
};
