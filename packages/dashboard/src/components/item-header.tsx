import { ArrowLeftIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { cn } from "../lib";
import { Button } from "./ui/button";

export const BackLink = ({ back, link }: { back: string; link: ReactElement }) => (
  <Button
    variant="ghost"
    size="sm"
    className="-ml-2.5 max-w-full min-w-0 justify-self-start text-muted-foreground desktop:hidden"
    nativeButton={false}
    render={link}
  >
    <ArrowLeftIcon aria-hidden /> <span className="truncate">{back}</span>
  </Button>
);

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
  <div className="@container">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 desktop:items-start">
      <BackLink back={back} link={backLink} />
      <h1
        className={cn(
          "order-1 col-span-full line-clamp-2 text-lg leading-snug font-title text-pretty wrap-anywhere desktop:order-none desktop:text-xl",
          children === undefined && "desktop:col-span-1",
        )}
      >
        {title}
      </h1>
      {children !== undefined && (
        <div className="order-1 col-span-full min-w-0 desktop:order-none desktop:col-span-1 desktop:self-center">
          {children}
        </div>
      )}
      <div className="flex items-center gap-1">{actions}</div>
    </div>
  </div>
);
