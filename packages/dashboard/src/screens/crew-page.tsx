import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { ChevronDownIcon, CircleXIcon, PanelRightOpenIcon } from "lucide-react";
import { type Ref, useId, useLayoutEffect, useRef, useState } from "react";
import type { SessionSummary, SubscriptionSummary } from "../api/port";
import type { Wording } from "../api/wording";
import { PausedNote } from "../components/crew-work";
import { BackLink, ItemHeader } from "../components/item-header";
import { ListPagination } from "../components/list-pagination";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { TEXT_LINK } from "../components/references";
import { SessionState } from "../components/session-lines";
import { SessionLink } from "../components/session-link";
import { StateLabel } from "../components/state-label";
import { TIGHT_LINKS } from "../components/tight-links";
import { Button } from "../components/ui/button";
import { Fold } from "../components/ui/fold";
import { Markdown } from "../components/ui/markdown";
import { Skeleton } from "../components/ui/skeleton";
import { WorkItemLink } from "../components/work-item";
import { useClock } from "../context";
import {
  useCrew,
  useCrewWork,
  useOpenCardsLoaded,
  useOpenFailedSessions,
  useOpenWork,
  useWorkItem,
  useWorkSessions,
} from "../crew-queries";
import { ANSWER_HASH, useCrewTrail } from "../crew-trail";
import {
  cannotListByCrew,
  END_REASONS,
  failedSessionsOf,
  foremanLabel,
  WORK_FILTERS,
  type WorkFilter,
  workStandsOpen,
  workSummaryOf,
  workTitle,
} from "../crew-work";
import { relativeTime, sessionLabel } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { cn } from "../lib";
import { useArbiters, usePersonas } from "../queries";
import { RightPanel } from "../shell/right-panel";
import { failureLabel } from "../turn-failure";
import { RosterPanel, WorkPanel } from "./crew-panels";
import { LeftEmpty } from "./crews";
import { Progress, ReportedTasks } from "./work-report";

const ROSTER_HASH = "roster";
const MORE_HASH = "more";
const WORK_HASH = "work-";

const linkedWorkId = (hash: string): string | undefined =>
  ["", ROSTER_HASH, MORE_HASH, ANSWER_HASH].includes(hash) || hash.startsWith(WORK_HASH) ? undefined : hash;

const NO_CREW_WORK: Wording = {
  title: "Your control plane cannot list a crew's work yet",
  detail: "It runs a version from before a crew could have work.",
  fix: "Update the control plane, then retry.",
};

const OTHER_CREW_WORK: Wording = {
  title: "This work is not from this crew",
  detail: "The link names work that belongs to another crew, or to no crew.",
  fix: "Open the work from its own crew.",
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

interface SessionsOfWork {
  tenantId: string;
  subscriptionId: string;
  sessions: SessionSummary[];
}

const FailedSessions = ({ tenantId, subscriptionId, sessions }: SessionsOfWork) => {
  const now = useClock();
  const trail = useCrewTrail(subscriptionId);
  return (
    <ul className="grid grid-cols-[minmax(0,1fr)] gap-1 rounded-md bg-destructive/6 px-3 py-2 text-sm">
      {sessions.map((session) => (
        <li key={session.sessionId} className="flex min-w-0 gap-2">
          <CircleXIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          <span className={cn("min-w-0 text-pretty wrap-anywhere", TIGHT_LINKS)}>
            <Link
              to="/t/$tenantId/sessions/$sessionId"
              params={{ tenantId, sessionId: session.sessionId }}
              search={trail}
              className={cn(TEXT_LINK, "wrap-anywhere")}
            >
              {sessionLabel(session)}
            </Link>{" "}
            <span className="text-destructive">{(failureLabel(session) ?? "Failed").toLowerCase()}</span>{" "}
            <span className="text-xs text-faint">{relativeTime(session.updatedAt, now())}</span>
          </span>
        </li>
      ))}
    </ul>
  );
};

const OpenSessions = ({ tenantId, subscriptionId, sessions }: SessionsOfWork) => {
  const now = useClock();
  const trail = useCrewTrail(subscriptionId);
  return (
    <section className="grid grid-cols-[minmax(0,1fr)]">
      <h4 className="text-xs font-medium text-muted-foreground">Open sessions</h4>
      <ul className="-mx-2.5 grid grid-cols-[minmax(0,1fr)]">
        {sessions.slice(0, SESSIONS_SHOWN).map((session) => (
          <li key={session.sessionId}>
            <Link
              to="/t/$tenantId/sessions/$sessionId"
              params={{ tenantId, sessionId: session.sessionId }}
              search={trail}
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
    <div className={cn("max-w-3xl text-sm text-pretty wrap-anywhere", folded && "basis-full text-muted-foreground")}>
      <Fold lines={4} more="Show the whole goal">
        <Markdown>{goal}</Markdown>
      </Fold>
    </div>
  );
};

const OpenWorkBody = ({
  tenantId,
  work,
  matchedFailed,
}: {
  tenantId: string;
  work: Exclude<SubscriptionSummary, { state: "Ended" }>;
  matchedFailed: SessionSummary[];
}) => {
  const { subscriptionId, progress } = work;
  const failuresQuery = useWorkSessions(tenantId, work.crewTags, true);
  const openQuery = useWorkSessions(tenantId, work.crewTags, false);
  const failed = failuresQuery.data?.items ?? (failuresQuery.isPending ? matchedFailed : []);
  const openSessions = (openQuery.data?.items ?? []).filter(({ sessionId }) => sessionId !== work.sessionId);
  const failuresError = failuresQuery.isError && failuresQuery.data === undefined ? failuresQuery.error : null;
  const openError = openQuery.isError && openQuery.data === undefined ? openQuery.error : null;
  const sessionsError = failuresError ?? openError;
  const retrySessions = () => {
    if (failuresError !== null) void failuresQuery.refetch();
    if (openError !== null) void openQuery.refetch();
  };
  return (
    <>
      {work.state === "Paused" && <PausedNote tenantId={tenantId} work={work} />}
      {failed.length > 0 && <FailedSessions tenantId={tenantId} subscriptionId={subscriptionId} sessions={failed} />}
      {progress === undefined && work.goal !== undefined && <Goal goal={work.goal} folded={false} />}
      {progress !== undefined && <Progress progress={progress} />}
      {progress !== undefined && <ReportedTasks tenantId={tenantId} work={work} />}
      {sessionsError !== null && <ProblemBlock error={sessionsError} onRetry={retrySessions} />}
      {openSessions.length > 0 && (
        <OpenSessions tenantId={tenantId} subscriptionId={subscriptionId} sessions={openSessions} />
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <AllSessionsLink tenantId={tenantId} work={work} />
        {progress !== undefined && work.goal !== undefined && <Goal goal={work.goal} folded />}
      </div>
    </>
  );
};

const EndedWorkBody = ({
  tenantId,
  work,
}: {
  tenantId: string;
  work: Extract<SubscriptionSummary, { state: "Ended" }>;
}) => {
  const { progress } = work;
  return (
    <>
      <p className="text-sm text-muted-foreground">{END_REASONS[work.reason]}</p>
      {progress === undefined && work.goal !== undefined && <Goal goal={work.goal} folded={false} />}
      {progress !== undefined && <Progress progress={progress} />}
      {progress !== undefined && <ReportedTasks tenantId={tenantId} work={work} />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <AllSessionsLink tenantId={tenantId} work={work} />
        {progress !== undefined && work.goal !== undefined && <Goal goal={work.goal} folded />}
      </div>
    </>
  );
};

const WorkCard = ({
  ref,
  tenantId,
  work,
  linked,
  open,
  onToggle,
  matchedFailed,
}: {
  ref?: Ref<HTMLElement>;
  tenantId: string;
  work: SubscriptionSummary;
  linked: boolean;
  open: boolean;
  onToggle: () => void;
  matchedFailed: SessionSummary[];
}) => {
  const now = useClock();
  const titleId = useId();
  const { subscriptionId, progress } = work;
  const title = workTitle(work, now());
  return (
    <article
      ref={ref}
      aria-labelledby={titleId}
      aria-current={linked ? "true" : undefined}
      className="relative grid max-w-4xl scroll-mt-2 grid-cols-[minmax(0,1fr)] gap-4 rounded-lg border bg-card p-4 shadow-soft aria-[current]:border-primary aria-[current]:ring-1 aria-[current]:ring-primary md:p-5 dark:bg-muted/40"
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        <div className="flex items-center gap-2">
          <StateLabel state={work.state} />
          <span className="min-w-0 flex-1 text-xs text-faint">{endLabel(work, now())}</span>
          {open && (
            <Button
              variant="ghost"
              size="sm"
              className="-my-2 text-muted-foreground"
              nativeButton={false}
              render={<Link to="." search={(search) => search} hash={`${WORK_HASH}${subscriptionId}`} />}
            >
              <PanelRightOpenIcon aria-hidden /> Details
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            className={cn(
              "-my-2 -mr-2 text-muted-foreground aria-expanded:not-hover:bg-transparent",
              !open && "static! translate-none! after:absolute after:inset-0",
            )}
            aria-expanded={open}
            aria-label={`${open ? "Fold" : "Unfold"} ${title}`}
            onClick={onToggle}
          >
            <ChevronDownIcon className={cn(open && "rotate-180")} aria-hidden />
          </Button>
        </div>
        <h3
          id={titleId}
          className={cn(
            open && "text-base",
            "max-w-3xl leading-snug font-label text-pretty wrap-anywhere",
            (!open || progress === undefined) && "line-clamp-2",
          )}
        >
          {title}
        </h3>
        {open && (
          <div
            className={cn(
              "flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-muted-foreground",
              TIGHT_LINKS,
            )}
          >
            {work.spineItem !== undefined && <WorkItemLink address={work.spineItem} />}
            <SessionLink
              tenantId={tenantId}
              sessionId={work.sessionId}
              subscriptionId={subscriptionId}
              label={foremanLabel(title)}
            />
          </div>
        )}
      </div>
      {open &&
        (work.state === "Ended" ? (
          <EndedWorkBody tenantId={tenantId} work={work} />
        ) : (
          <OpenWorkBody tenantId={tenantId} work={work} matchedFailed={matchedFailed} />
        ))}
      {!open && progress !== undefined && <Progress progress={progress} />}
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

interface CrewWorkProps {
  tenantId: string;
  crewId: string;
  filter: WorkFilter;
}

const LinkedCards = ({
  tenantId,
  items,
  linkedId,
  failedSessions,
  choices,
  onChoose,
}: {
  tenantId: string;
  items: SubscriptionSummary[];
  linkedId: string | undefined;
  failedSessions: SessionSummary[];
  choices: Record<string, boolean>;
  onChoose: (choices: Record<string, boolean>) => void;
}) => {
  const linkedCard = useRef<HTMLElement>(null);
  const [landedId, setLandedId] = useState<string>();
  const cards = items.map((work) => {
    const matchedFailed = failedSessionsOf(work, failedSessions);
    return { work, matchedFailed, open: choices[work.subscriptionId] ?? workStandsOpen(work, matchedFailed.length) };
  });
  const landing = linkedId !== landedId && items.some(({ subscriptionId }) => subscriptionId === linkedId);
  const openWork = cards.filter(({ open }) => open).map(({ work }) => work);
  const loaded = useOpenCardsLoaded(tenantId, landing ? openWork : []);
  useLayoutEffect(() => {
    if (landing && loaded) setLandedId(linkedId);
  }, [landing, loaded, linkedId]);
  useLayoutEffect(() => {
    if (landedId !== undefined) linkedCard.current?.scrollIntoView();
  }, [landedId]);
  return (
    <div className={cn("relative grid grid-cols-[minmax(0,1fr)] gap-3 desktop:gap-4", landing && "invisible")}>
      {landing && <Skeleton className="visible absolute inset-x-0 top-0 h-64" />}
      {cards.map(({ work, matchedFailed, open }) => {
        const { subscriptionId } = work;
        const linked = subscriptionId === linkedId;
        return (
          <WorkCard
            key={subscriptionId}
            ref={linked ? linkedCard : undefined}
            tenantId={tenantId}
            work={work}
            linked={linked}
            open={open}
            onToggle={() => onChoose({ ...choices, [subscriptionId]: !open })}
            matchedFailed={matchedFailed}
          />
        );
      })}
    </div>
  );
};

const WorkCards = ({ tenantId, crewId, filter }: CrewWorkProps) => {
  const addressedId = linkedWorkId(useHashDialog().hash);
  const [linkedId, setLinkedId] = useState(addressedId);
  const [choices, setChoices] = useState<Record<string, boolean>>(
    addressedId === undefined ? {} : { [addressedId]: true },
  );
  if (addressedId !== undefined && addressedId !== linkedId) {
    setLinkedId(addressedId);
    setChoices({ ...choices, [addressedId]: true });
  }
  const open = useOpenWork(tenantId, crewId, filter === "Open");
  const ended = useCrewWork(tenantId, crewId, "Ended", filter === "Ended");
  const lists = filter === "Open" ? open.lists : [ended];
  const listKeys = filter === "Open" ? ["Paused", "Active"] : ["Ended"];
  const failed = lists.find((list) => list.isError && list.data === undefined);
  const data = filter === "Open" ? open.data : ended.data;
  const failedSummary = useOpenFailedSessions(tenantId, filter === "Open");
  const linked = useWorkItem(tenantId, linkedId);
  if (failed !== undefined) {
    const retry = () => void failed.refetch();
    if (cannotListByCrew(failed.error)) return <ProblemCard wording={NO_CREW_WORK} onRetry={retry} />;
    return <ProblemBlock error={failed.error} onRetry={retry} />;
  }
  const absent = linkedId !== undefined && data?.some((item) => item.subscriptionId === linkedId) === false;
  if (data === undefined || (filter === "Open" && !failedSummary.isFetched) || (absent && !linked.isFetched)) {
    return <Skeleton className="h-64 w-full" />;
  }
  const found = absent ? linked.data : undefined;
  const items = found?.crewId === crewId ? [workSummaryOf(found), ...data] : data;
  const failedSessions = failedSummary.data?.items ?? [];
  return (
    <>
      {filter === "Open" && failedSummary.isError && (
        <ProblemBlock className="max-w-4xl" error={failedSummary.error} onRetry={() => void failedSummary.refetch()} />
      )}
      {absent && linked.isError && (
        <ProblemBlock className="max-w-4xl" error={linked.error} onRetry={() => void linked.refetch()} />
      )}
      {found !== undefined && found.crewId !== crewId && (
        <ProblemCard className="max-w-4xl" wording={OTHER_CREW_WORK} />
      )}
      {items.length === 0 ? (
        <NoWork tenantId={tenantId} filter={filter} />
      ) : (
        <>
          <LinkedCards
            tenantId={tenantId}
            items={items}
            linkedId={linkedId}
            failedSessions={failedSessions}
            choices={choices}
            onChoose={setChoices}
          />
          {lists.map((list, index) => (
            <ListPagination key={listKeys[index]} list={list} />
          ))}
        </>
      )}
    </>
  );
};

const CrewWork = ({ tenantId, crewId, filter }: CrewWorkProps) => {
  const navigate = useNavigate();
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
      <WorkCards key={`${crewId} ${filter}`} tenantId={tenantId} crewId={crewId} filter={filter} />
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
        <BackLink back="Crews" link={backLink} />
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
