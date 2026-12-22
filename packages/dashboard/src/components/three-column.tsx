import { ArrowLeftIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../lib";
import { Button } from "./ui/button";

export const ThreeColumn = ({
  list,
  item,
  selected,
  back,
  onBack,
}: {
  list: ReactNode;
  item: ReactNode;
  selected: boolean;
  back: string;
  onBack: () => void;
}) => (
  <div className="@container flex h-full min-h-0">
    <section
      aria-label={back}
      className={cn(
        "min-h-0 w-full flex-col gap-3 overflow-y-auto px-4 pt-2 pb-24 @md:px-6 @md:pt-5 @3xl:flex @3xl:w-80 @3xl:shrink-0 @3xl:pb-6",
        selected ? "hidden" : "flex",
      )}
    >
      {list}
    </section>
    <section className={cn("min-h-0 min-w-0 flex-1 flex-col @3xl:flex", selected ? "flex" : "hidden")}>
      <div className="px-4 pt-3 @3xl:hidden">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeftIcon aria-hidden /> {back}
        </Button>
      </div>
      {item}
    </section>
  </div>
);
