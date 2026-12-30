import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { CircleXIcon, PanelRightOpenIcon } from "lucide-react";
import { useId, useState } from "react";
import type { SessionSummary, SubscriptionSummary } from "../api/port";
import type { Wording } from "../api/wording";
import { PausedNote } from "../components/crew-work";
import { ItemHeader } from "../components/item-header";
import { ListPagination } from "../components/list-pagination";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { TEXT_LINK } from "../components/references";
import { SessionState } from "../components/session-lines";
import { SessionNameLink } from "../components/session-name";
import { StateLabel } from "../components/state-label";
import { Button } from "../components/ui/button";
import { Fold } from "../components/ui/fold";
import { Markdown } from "../components/ui/markdown";
import { Skeleton } from "../components/ui/skeleton";
import { WorkItemLink } from "../components/work-item";
import { useClock } from "../context";
import { useCrew, useCrewWork, useOpenWork, useWorkSessions } from "../crew-queries";
import { cannotListByCrew, END_REASONS, WORK_FILTERS, type WorkFilter, workTitle } from "../crew-work";
import { failureLabel, relativeTime, sessionLabel } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { cn } from "../lib";
import { progressOf } from "../preview-contract";
import { useArbiters, usePersonas } from "../queries";
import { RightPanel } from "../shell/right-panel";
import { RosterPanel, WorkPanel } from "./crew-panels";
import { LeftEmpty } from "./crews";
import { Progress, ReportedTasks } from "./work-report";

const ROSTER_HASH = "roster";
const WORK_HASH = "work-";

const NO_CREW_WORK: Wording = {
  title: "Your control plane cannot list a crew's work yet",
  detail: "It runs a version from before a crew could have work.",
  fix: "Update the control plane, then retry.",
};

const NO_WORK: Record<WorkFilter, { title: string; detail: string }> = {
  Open: {
    title: "No open work",
    detail: "Work shows here when a foreman session gets a goal for this crew. Start the foreman session first.",
  },
  Ended: { title: "No ended work", detail: "Work shows here once its goal is met or its time runs out." },
};

const endLabel = (work: SubscriptionSummary, now: number): string =>
  work.state === "Ended"
    ? `Ended ${relativeTime(Date.parse(work.endedAt), now)}`
    : `Ends ${relativeTime(Date.parse(work.expiresAt), now)}`;

const SESSIONS_SHOWN = 5;

const FailedSessions = ({ tenantId, sessions }: { tenantId: string; sessions: SessionSummary[] }) => {
  const now = useClock();
  return (
    <ul className="grid grid-cols-[minmax(0,1fr)] gap-1 rounded-md bg-destructive/6 px-3 py-2 text-sm">
      {sessions.map((session) => (
        <li key={session.sessionId} className="flex min-w-0 gap-2">
          <CircleXIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          <span className="min-w-0 text-pretty wrap-anywhere max-sm:[&_a]:-my-3">
            <SessionNameLink tenantId={tenantId} sessionId={session.sessionId} />{" "}
            <span className="text-destructive">{failureLabel(session).toLowerCase()}</span>{" "}
            <span className="text-xs text-faint">{relativeTime(session.updatedAt, now())}</span>
          </span>
        </li>
      ))}
    </ul>
  );
};

const OpenSessions = ({ tenantId, sessions }: { tenantId: string; sessions: SessionSummary[] }) => {
  const now = useClock();
  return (
    <section className="grid grid-cols-[minmax(0,1fr)]">
      <h4 className="text-xs font-medium text-muted-foreground">Open sessions</h4>
      <ul className="-mx-2.5 grid grid-cols-[minmax(0,1fr)]">
        {sessions.slice(0, SESSIONS_SHOWN).map((session) => (
          <li key={session.sessionId}>
            <Link
              to="/t/$tenantId/sessions/$sessionId"
              params={{ tenantId, sessionId: session.sessionId }}
              className="flex w-full items-center gap-3 rounded-md px-2.5 py-1.5 text-sm outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring max-sm:flex!"
            >
              <span className="line-clamp-2 min-w-0 flex-1 leading-snug wrap-anywhere">{sessionLabel(session)}</span>
              <span className="shrink-0 text-xs">
                <SessionState session={session} />
              </span>
              <span className="w-20 shrink-0 text-right text-xs whitespace-nowrap text-faint max-sm:hidden">
                {relativeTime(session.updatedAt, now())}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};

const AllSessionsLink = ({ tenantId, work }: { tenantId: string; work: SubscriptionSummary }) =>
  work.crewTags.length > 0 && (
    <Link
      to="/t/$tenantId/sessions"
      params={{ tenantId }}
      search={{ state: [], hostId: [], trigger: [], personaId: [], tag: work.crewTags, q: [] }}
      className={cn(TEXT_LINK, "justify-self-start text-sm max-sm:-my-2")}
    >
      All sessions of this work
    </Link>
  );

const Heading = ({ id, work }: { id: string; work: SubscriptionSummary }) => {
  const now = useClock();
  const { spineItem } = work;
  const title = progressOf(work)?.title;
  const text = () => {
    if (title !== undefined) return title;
    return spineItem === undefined ? (
      workTitle({ ...work, goal: undefined }, now())
    ) : (
      <WorkItemLink address={spineItem} />
    );
  };
  return (
    <h3 id={id} className="max-w-3xl text-base leading-snug font-label text-pretty wrap-anywhere max-sm:[&_a]:-my-3">
      {text()}
    </h3>
  );
};

const Goal = ({ goal, folded }: { goal: string; folded: boolean }) => {
  const [open, setOpen] = useState(!folded);
  if (!open)
    return (
      <Button
        variant="ghost"
        size="xs"
        className="-my-1 -ml-2 justify-self-start text-muted-foreground"
        onClick={() => setOpen(true)}
      >
        Show the goal
      </Button>
    );
  return (
    <div className={cn("max-w-3xl text-sm text-pretty wrap-anywhere", folded && "text-muted-foreground")}>
      <Fold lines={4} more="Show the whole goal">
        <Markdown>{goal}</Markdown>
      </Fold>
    </div>
  );
};

const WorkCard = ({ tenantId, work }: { tenantId: string; work: SubscriptionSummary }) => {
  const now = useClock();
  const titleId = useId();
  const progress = progressOf(work);
  const open = work.state !== "Ended";
  const failed = useWorkSessions(tenantId, work.crewTags, true, open).data?.items ?? [];
  const sessions = (useWorkSessions(tenantId, work.crewTags, false, open).data?.items ?? []).filter(
    ({ sessionId }) => sessionId !== work.sessionId,
  );
  return (
    <article
      aria-labelledby={titleId}
      className="grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-4 rounded-lg border bg-card p-4 shadow-soft md:p-5 dark:bg-muted/40"
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        <div className="flex items-center gap-2">
          <StateLabel state={work.state} />
          <span className="min-w-0 flex-1 text-xs text-faint">{endLabel(work, now())}</span>
          <Button
            variant="ghost"
            size="sm"
            className="-my-2 -mr-2 text-muted-foreground"
            nativeButton={false}
            render={<Link to="." search={(search) => search} hash={`${WORK_HASH}${work.subscriptionId}`} />}
          >
            <PanelRightOpenIcon aria-hidden /> Details
          </Button>
        </div>
        <Heading id={titleId} work={work} />
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-muted-foreground max-sm:[&_a]:-my-3">
          {progress !== undefined && work.spineItem !== undefined && <WorkItemLink address={work.spineItem} />}
          <span className="min-w-0">
            Foreman: <SessionNameLink tenantId={tenantId} sessionId={work.sessionId} />
          </span>
        </div>
      </div>
      {work.state === "Paused" && <PausedNote tenantId={tenantId} work={work} />}
      {work.state === "Ended" && <p className="text-sm text-muted-foreground">{END_REASONS[work.reason]}</p>}
      {failed.length > 0 && <FailedSessions tenantId={tenantId} sessions={failed} />}
      {progress === undefined && work.goal !== undefined && <Goal goal={work.goal} folded={false} />}
      {progress !== undefined && <Progress progress={progress} />}
      {progress !== undefined && <ReportedTasks tenantId={tenantId} work={work} />}
      {sessions.length > 0 && <OpenSessions tenantId={tenantId} sessions={sessions} />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <AllSessionsLink tenantId={tenantId} work={work} />
        {progress !== undefined && work.goal !== undefined && <Goal goal={work.goal} folded />}
      </div>
    </article>
  );
};

const NoWork = ({ tenantId, filter }: { tenantId: string; filter: WorkFilter }) => (
  <LeftEmpty
    {...NO_WORK[filter]}
    action={
      filter === "Open" && (
        <Button
          variant="secondary"
          nativeButton={false}
          render={
            <Link
              to="/t/$tenantId/sessions/new"
              params={{ tenantId }}
              search={{ source: [], persona: [], repo: [], issue: [], model: [], prompt: [] }}
            />
          }
        >
          Start a session
        </Button>
      )
    }
  />
);

const CrewWork = ({ tenantId, crewId, filter }: { tenantId: string; crewId: string; filter: WorkFilter }) => {
  const navigate = useNavigate();
  const open = useOpenWork(tenantId, crewId, filter === "Open");
  const ended = useCrewWork(tenantId, crewId, "Ended", filter === "Ended");
  const lists = filter === "Open" ? open.lists : [ended];
  const failed = lists.find((list) => list.isError && list.data === undefined);
  const data = filter === "Open" ? open.data : ended.data;
  const body = () => {
    if (failed !== undefined) {
      const retry = () => void failed.refetch();
      if (cannotListByCrew(failed.error)) return <ProblemCard wording={NO_CREW_WORK} onRetry={retry} />;
      return <ProblemBlock error={failed.error} onRetry={retry} />;
    }
    if (data === undefined) return <Skeleton className="h-64 w-full" />;
    if (data.length === 0) return <NoWork tenantId={tenantId} filter={filter} />;
    return (
      <>
        {data.map((item) => (
          <WorkCard key={item.subscriptionId} tenantId={tenantId} work={item} />
        ))}
        {lists.map((list, index) => (
          <ListPagination key={WORK_FILTERS[index]} list={list} />
        ))}
      </>
    );
  };
  return (
    <>
      <fieldset aria-label="Filter work by state" className="-ml-2.5 flex gap-1 desktop:ml-0">
        {WORK_FILTERS.map((state) => (
          <Button
            key={state}
            size="sm"
            variant={state === filter ? "secondary" : "ghost"}
            aria-pressed={state === filter}
            onClick={() => void navigate({ to: ".", search: (search) => ({ ...search, work: [state] }) })}
          >
            {state === "Open" ? "Open work" : "Ended"}
          </Button>
        ))}
      </fieldset>
      {body()}
    </>
  );
};

const PAGE =
  "grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-3 overflow-y-auto px-4 pt-1.5 pb-28 md:pt-4 md:pb-8 desktop:gap-4 desktop:px-8 desktop:pt-6";

export const CrewScreen = () => {
  const { tenantId, crewId } = useParams({ from: "/t/$tenantId/crew-pages/crews/$crewId" });
  const {
    work: [filter = "Open"],
  } = useSearch({ from: "/t/$tenantId/crew-pages/crews/$crewId" });
  const crew = useCrew(tenantId, crewId);
  const personas = usePersonas(tenantId);
  const arbiters = useArbiters(tenantId);
  const panel = useHashDialog();
  const backLink = <Link to="/t/$tenantId/crews" params={{ tenantId }} search={({ search }) => ({ search })} />;
  if (crew.data === undefined)
    return (
      <div data-item="open" className={PAGE}>
        {crew.isError ? (
          <ProblemBlock error={crew.error} onRetry={() => void crew.refetch()} />
        ) : (
          <Skeleton className="h-24 w-full" />
        )}
      </div>
    );
  return (
    <>
      <div data-item="open" className={PAGE}>
        <ItemHeader
          title={crew.data.name}
          back="Crews"
          backLink={backLink}
          actions={
            <Button
              variant="secondary"
              nativeButton={false}
              render={<Link to="." search={(search) => search} hash={ROSTER_HASH} />}
            >
              <PanelRightOpenIcon aria-hidden /> Roster
            </Button>
          }
        />
        {crew.isError && <ProblemBlock error={crew.error} onRetry={() => void crew.refetch()} />}
        {personas.isError && <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />}
        {arbiters.isError && <ProblemBlock error={arbiters.error} onRetry={() => void arbiters.refetch()} />}
        <CrewWork tenantId={tenantId} crewId={crewId} filter={filter} />
      </div>
      {panel.isOpen(ROSTER_HASH) && (
        <RightPanel title="Roster" description={crew.data.name} onClose={panel.close}>
          <RosterPanel tenantId={tenantId} crew={crew.data} arbiters={arbiters.data ?? []} />
        </RightPanel>
      )}
      {panel.hash.startsWith(WORK_HASH) && (
        <RightPanel title="Work" description={crew.data.name} onClose={panel.close}>
          <WorkPanel
            key={panel.hash}
            tenantId={tenantId}
            crewId={crewId}
            subscriptionId={panel.hash.slice(WORK_HASH.length)}
          />
        </RightPanel>
      )}
    </>
  );
};
