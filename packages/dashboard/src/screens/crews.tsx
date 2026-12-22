import { Link, Outlet, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { PlusIcon, UsersRoundIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Crew, SubscriptionSummary } from "../api/port";
import { ListPagination } from "../components/list-pagination";
import { ListRow } from "../components/list-row";
import { ProblemBlock } from "../components/problem-block";
import { StateLabel } from "../components/state-label";
import { ThreeColumn } from "../components/three-column";
import { Button } from "../components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../components/ui/empty";
import { Input } from "../components/ui/input";
import { Skeleton } from "../components/ui/skeleton";
import { useClock } from "../context";
import { useCrews, useOpenWork } from "../crew-queries";
import { workFilterOf, workTitle } from "../crew-work";
import { cn } from "../lib";

const SEARCH_LIMIT = 200;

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

const CrewRow = ({
  tenantId,
  crew,
  open,
  workKnown,
  selected,
}: {
  tenantId: string;
  crew: Crew;
  open: SubscriptionSummary | undefined;
  workKnown: boolean;
  selected: boolean;
}) => {
  const now = useClock();
  return (
    <ListRow
      selected={selected}
      render={
        <Link
          to="/t/$tenantId/crews/$crewId"
          params={{ tenantId, crewId: crew.crewId }}
          search={(search) => ({ search: search.search, work: open === undefined ? [] : [workFilterOf(open)] })}
        />
      }
    >
      <span className="flex min-h-6 items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-label">{crew.name}</span>
        {open !== undefined && <StateLabel state={open.state} />}
      </span>
      {workKnown && (
        <span className={cn("truncate text-xs", open === undefined ? "text-faint" : "text-muted-foreground")}>
          {open === undefined ? "No work" : workTitle(open, now())}
        </span>
      )}
    </ListRow>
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
  const openWork = useOpenWork(tenantId);
  return (
    <>
      <div className="flex items-center gap-2">
        <h1 className="flex-1 text-xl font-title">Crews</h1>
        <Button
          variant="secondary"
          nativeButton={false}
          render={<Link to="/t/$tenantId/crews/new" params={{ tenantId }} />}
        >
          <PlusIcon aria-hidden /> New crew
        </Button>
      </div>
      <Input
        type="search"
        aria-label="Search crews"
        placeholder="Search crews"
        className="shrink-0 bg-card"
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
      {openWork.isError && <ProblemBlock error={openWork.error} onRetry={() => void openWork.refetch()} />}
      {crews.isPending && <RowsSkeleton />}
      {crews.isError && crews.data === undefined && (
        <ProblemBlock error={crews.error} onRetry={() => void crews.refetch()} />
      )}
      {crews.data?.length === 0 && <p className="px-3 text-sm text-muted-foreground">No crew has that name.</p>}
      <ul className="grid gap-1">
        {crews.data?.map((crew) => (
          <CrewRow
            key={crew.crewId}
            tenantId={tenantId}
            crew={crew}
            open={openWork.data?.get(crew.crewId)}
            workKnown={openWork.data !== undefined}
            selected={crew.crewId === selectedId}
          />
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
  const navigate = useNavigate();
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
        selected={crewId !== undefined}
        back="Crews"
        onBack={() =>
          void navigate({ to: "/t/$tenantId/crews", params: { tenantId }, search: ({ search }) => ({ search }) })
        }
        list={<CrewsList tenantId={tenantId} crews={crews} selectedId={crewId} search={search} />}
        item={<Outlet />}
      />
    </div>
  );
};
