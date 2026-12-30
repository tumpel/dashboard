import { ArrowLeftIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { Button } from "./ui/button";

export const ItemHeader = ({
  title,
  back,
  backLink,
  actions,
  children,
}: {
  title: string;
  back: string;
  backLink: ReactElement;
  actions: ReactNode;
  children?: ReactNode;
}) => (
  <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
    <div className="flex flex-wrap items-center gap-x-1 gap-y-1.5 desktop:flex-nowrap desktop:items-start desktop:gap-x-3">
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2.5 text-muted-foreground desktop:hidden"
        nativeButton={false}
        render={backLink}
      >
        <ArrowLeftIcon aria-hidden /> {back}
      </Button>
      <h1 className="order-last w-full text-lg leading-snug font-title text-pretty wrap-anywhere desktop:order-none desktop:w-auto desktop:min-w-0 desktop:flex-1 desktop:text-xl">
        {title}
      </h1>
      <div className="ml-auto flex shrink-0 items-center gap-1">{actions}</div>
    </div>
    {children}
  </div>
);
