import { Link, Outlet, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { PlusIcon, UsersRoundIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Crew, SubscriptionSummary } from "../api/port";
import { ListPagination } from "../components/list-pagination";
import { ProblemBlock } from "../components/problem-block";
import { StateLabel } from "../components/state-label";
import { ThreeColumn } from "../components/three-column";
import { Button } from "../components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../components/ui/empty";
import { Input } from "../components/ui/input";
import { Skeleton } from "../components/ui/skeleton";
import { WorkItemLabel } from "../components/work-item";
import { useClock } from "../context";
import { useCrews, useOpenWork } from "../crew-queries";
import { workTitle } from "../crew-work";
import { cn } from "../lib";

const SEARCH_LIMIT = 200;
const WORK_SHOWN = 3;

export const LeftEmpty = ({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) => (
  <Empty className="items-start rounded-lg bg-card/60 text-left">
    <EmptyHeader className="items-start">
      <EmptyTitle>{title}</EmptyTitle>
      <EmptyDescription>{detail}</EmptyDescription>
    </EmptyHeader>
    {action}
  </Empty>
);

export const RowsSkeleton = () => (
  <div className="grid gap-2" aria-busy>
    <Skeleton className="h-14 w-full" />
    <Skeleton className="h-14 w-full" />
    <Skeleton className="h-14 w-full" />
  </div>
);

const CrewPageLink = ({
  tenantId,
  crewId,
  selected = false,
  hash,
  className,
  children,
}: {
  tenantId: string;
  crewId: string;
  selected?: boolean;
  hash?: string;
  className: string;
  children: ReactNode;
}) => (
  <Link
    to="/t/$tenantId/crews/$crewId"
    params={{ tenantId, crewId }}
    search={(search) => ({ search: search.search, work: [] })}
    hash={hash}
    aria-current={selected ? "true" : undefined}
    className={cn(
      "rounded-md px-3 py-2 outline-none hover:bg-card/70 focus-visible:ring-2 focus-visible:ring-ring",
      className,
    )}
  >
    {children}
  </Link>
);

const OpenWorkLink = ({ tenantId, crewId, work }: { tenantId: string; crewId: string; work: SubscriptionSummary }) => {
  const now = useClock();
  const { progress } = work;
  return (
    <li>
      <CrewPageLink
        tenantId={tenantId}
        crewId={crewId}
        hash={work.subscriptionId}
        className="grid grid-cols-[minmax(0,1fr)] gap-1"
      >
        <span className="line-clamp-2 leading-snug text-pretty wrap-anywhere">{workTitle(work, now())}</span>
        <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <StateLabel state={work.state} />
          {progress !== undefined && (
            <span className="truncate tabular-nums">
              {progress.total === 0 ? "No tasks yet" : `${progress.done} of ${progress.total} done`}
              {progress.blocked > 0 && <span className="text-destructive">, {progress.blocked} blocked</span>}
            </span>
          )}
          {progress === undefined && work.spineItem !== undefined && <WorkItemLabel address={work.spineItem} />}
        </span>
      </CrewPageLink>
    </li>
  );
};

const CrewRow = ({ tenantId, crew, selected }: { tenantId: string; crew: Crew; selected: boolean }) => {
  const work = useOpenWork(tenantId, crew.crewId);
  const shown = work.data?.slice(0, WORK_SHOWN) ?? [];
  const hidden = (work.data?.length ?? 0) - WORK_SHOWN;
  return (
    <li className={cn("grid grid-cols-[minmax(0,1fr)] rounded-lg py-1 text-sm", selected && "bg-card shadow-soft")}>
      <CrewPageLink tenantId={tenantId} crewId={crew.crewId} selected={selected} className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 font-label wrap-anywhere">{crew.name}</span>
        {work.data?.length === 0 && <span className="shrink-0 text-xs text-faint">No open work</span>}
        {work.failed !== undefined && <span className="text-xs text-faint">Its work could not be read</span>}
      </CrewPageLink>
      {work.data === undefined && work.failed === undefined && <Skeleton className="mx-3 my-2 h-4 w-32" />}
      {shown.length > 0 && (
        <ul className="grid grid-cols-[minmax(0,1fr)]">
          {shown.map((item) => (
            <OpenWorkLink key={item.subscriptionId} tenantId={tenantId} crewId={crew.crewId} work={item} />
          ))}
        </ul>
      )}
      {(hidden > 0 || work.more) && (
        <CrewPageLink tenantId={tenantId} crewId={crew.crewId} className="text-xs text-faint">
          {work.more ? "and more" : `and ${hidden} more`}
        </CrewPageLink>
      )}
    </li>
  );
};

const CrewsList = ({
  tenantId,
  crews,
  selectedId,
  search,
}: {
  tenantId: string;
  crews: ReturnType<typeof useCrews>;
  selectedId: string | undefined;
  search: string;
}) => {
  const navigate = useNavigate();
  return (
    <>
      <h1 className="text-xl font-title desktop:hidden">Crews</h1>
      <div className="flex items-center gap-1">
        <Input
          type="search"
          aria-label="Search crews"
          placeholder="Search crews"
          className="min-w-0 flex-1 bg-card"
          maxLength={SEARCH_LIMIT}
          value={search}
          onChange={(event) =>
            void navigate({
              to: ".",
              search: (current) => ({ ...current, search: event.target.value === "" ? [] : [event.target.value] }),
              replace: true,
            })
          }
        />
        <Button
          variant="ghost"
          size="icon"
          aria-label="New crew"
          nativeButton={false}
          render={<Link to="/t/$tenantId/crews/new" params={{ tenantId }} />}
        >
          <PlusIcon />
        </Button>
      </div>
      {crews.isPending && <RowsSkeleton />}
      {crews.isError && crews.data === undefined && (
        <ProblemBlock error={crews.error} onRetry={() => void crews.refetch()} />
      )}
      {crews.data?.length === 0 && <p className="px-3 text-sm text-muted-foreground">No crew has that name.</p>}
      <ul className="grid gap-1">
        {crews.data?.map((crew) => (
          <CrewRow key={crew.crewId} tenantId={tenantId} crew={crew} selected={crew.crewId === selectedId} />
        ))}
      </ul>
      <ListPagination list={crews} />
    </>
  );
};

export const PickCrew = () => (
  <Empty>
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <UsersRoundIcon aria-hidden />
      </EmptyMedia>
      <EmptyTitle>Pick a crew</EmptyTitle>
      <EmptyDescription>Its work and its sessions show here.</EmptyDescription>
    </EmptyHeader>
  </Empty>
);

export const CrewsScreen = () => {
  const { tenantId, crewId } = useParams({ strict: false });
  if (tenantId === undefined) throw new Error("The crews page needs a tenant in its address");
  const { search: [search = ""] = [] } = useSearch({ strict: false });
  const crews = useCrews(tenantId, search.trim());
  if (crews.data?.length === 0 && search.trim() === "" && !crews.isPlaceholderData)
    return (
      <div data-fill className="grid gap-4 px-4 pt-2 md:px-6 md:pt-5">
        <h1 className="text-xl font-title">Crews</h1>
        <LeftEmpty
          title="No crews yet"
          detail="A crew is a foreman and the personas it gives work to. Create one, then follow its work and its sessions here."
          action={
            <Button nativeButton={false} render={<Link to="/t/$tenantId/crews/new" params={{ tenantId }} />}>
              Create a crew
            </Button>
          }
        />
      </div>
    );
  return (
    <div data-fill className="h-full">
      <ThreeColumn
        listTitle="Crews"
        name="crews"
        list={<CrewsList tenantId={tenantId} crews={crews} selectedId={crewId} search={search} />}
        item={crewId === undefined ? null : <Outlet />}
        empty={<Outlet />}
      />
    </div>
  );
};
