import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { PanelRightOpenIcon } from "lucide-react";
import { useId } from "react";
import type { Arbiter, Crew, SubscriptionSummary } from "../api/port";
import { UNRECOGNISED_LABEL, type Wording } from "../api/wording";
import { ForemanLink, PausedNote } from "../components/crew-work";
import { Facts } from "../components/facts";
import { BackLink, ItemHeader } from "../components/item-header";
import { ListPagination } from "../components/list-pagination";
import { ListRow } from "../components/list-row";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { ArbiterLink, PersonaLink, PersonaLinks } from "../components/references";
import { SessionLines } from "../components/session-lines";
import { StateLabel } from "../components/state-label";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { WorkItemLink } from "../components/work-item";
import { useClock } from "../context";
import { useCrew, useCrewWork, useWorkSessions, type WorkFilter } from "../crew-queries";
import { useCrewTrail } from "../crew-trail";
import { cannotListByCrew, END_REASONS, WORK_FILTERS, workTitle } from "../crew-work";
import { relativeTime } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { useArbiters, usePersonas } from "../queries";
import { RightPanel } from "../shell/right-panel";
import { RosterPanel, WorkPanel } from "./crew-panels";
import { LeftEmpty, RowsSkeleton } from "./crews";

const ROSTER_HASH = "roster";
const WORK_HASH = "work-";

const NO_CREW_WORK: Wording = {
  title: "Your control plane cannot list a crew's work yet",
  detail: "It runs a version from before a crew could have work.",
  fix: "Update the control plane, then retry.",
};

const NO_WORK: Record<WorkFilter, { title: string; detail: string }> = {
  Active: {
    title: "No active work",
    detail: "Work shows here when a foreman session gets a goal for this crew. Start the foreman session first.",
  },
  Paused: { title: "No paused work", detail: "Work that waits for you or stopped on a failure shows here." },
  Ended: { title: "No ended work", detail: "Work shows here once its goal is met or its time runs out." },
};

const Picker = ({ crew: { tenantId, picker }, arbiters }: { crew: Crew; arbiters: readonly Arbiter[] }) => {
  if (picker.kind === "Foreman") return "The foreman";
  if (picker.kind === "Unrecognised") return UNRECOGNISED_LABEL;
  return (
    <>
      <ArbiterLink tenantId={tenantId} arbiterId={picker.arbiterId} arbiters={arbiters} />, an arbiter
    </>
  );
};

const endLabel = (work: SubscriptionSummary, now: number): string =>
  work.state === "Ended"
    ? `Ended ${relativeTime(Date.parse(work.endedAt), now)}`
    : `Ends ${relativeTime(Date.parse(work.expiresAt), now)}`;

const WorkSessions = ({ tenantId, work }: { tenantId: string; work: SubscriptionSummary }) => {
  const now = useClock();
  const trail = useCrewTrail(work.subscriptionId);
  const sessions = useWorkSessions(tenantId, work);
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-1">
      <h4 className="text-xs text-muted-foreground">Crew sessions</h4>
      {sessions.isLoading && <RowsSkeleton />}
      {sessions.isError && sessions.data === undefined && (
        <ProblemBlock error={sessions.error} onRetry={() => void sessions.refetch()} />
      )}
      {(work.crewTags.length === 0 || sessions.data?.length === 0) && (
        <p className="text-sm text-faint">The foreman has started no session yet.</p>
      )}
      <ul className="-mx-3 -mb-2 grid">
        {sessions.data?.map((session) => (
          <ListRow
            key={session.sessionId}
            selected={false}
            className="hover:bg-muted/60"
            render={
              <Link
                to="/t/$tenantId/sessions/$sessionId"
                params={{ tenantId, sessionId: session.sessionId }}
                search={trail}
              />
            }
          >
            <SessionLines session={session} now={now()} />
          </ListRow>
        ))}
      </ul>
      <ListPagination list={sessions} />
    </section>
  );
};

const WorkCard = ({ tenantId, work }: { tenantId: string; work: SubscriptionSummary }) => {
  const now = useClock();
  const titleId = useId();
  return (
    <article
      aria-labelledby={titleId}
      className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-lg bg-card p-4 shadow-soft md:p-5"
    >
      <div className="grid gap-2">
        <div className="flex items-center gap-2">
          <StateLabel state={work.state} />
          <span className="min-w-0 flex-1 text-xs text-faint">{endLabel(work, now())}</span>
          <Button
            variant="secondary"
            size="sm"
            nativeButton={false}
            render={<Link to="." search={(search) => search} hash={`${WORK_HASH}${work.subscriptionId}`} />}
          >
            <PanelRightOpenIcon aria-hidden /> Details
          </Button>
        </div>
        <h3 id={titleId} className="line-clamp-4 max-w-2xl font-label wrap-anywhere">
          {workTitle(work, now())}
        </h3>
        {work.state === "Ended" && <p className="text-sm text-muted-foreground">{END_REASONS[work.reason]}</p>}
      </div>
      {work.state === "Paused" && <PausedNote tenantId={tenantId} work={work} />}
      <Facts
        facts={{
          "Work item": work.spineItem === undefined ? "None" : <WorkItemLink address={work.spineItem} />,
          Foreman: <ForemanLink tenantId={tenantId} sessionId={work.sessionId} subscriptionId={work.subscriptionId} />,
        }}
      />
      <WorkSessions tenantId={tenantId} work={work} />
    </article>
  );
};

const CrewWork = ({ tenantId, crewId, filter }: { tenantId: string; crewId: string; filter: WorkFilter }) => {
  const navigate = useNavigate();
  const work = useCrewWork(tenantId, crewId, filter);
  const body = () => {
    if (work.isPending) return <Skeleton className="h-64 w-full" />;
    if (work.data === undefined) {
      const retry = () => void work.refetch();
      if (cannotListByCrew(work.error)) return <ProblemCard wording={NO_CREW_WORK} onRetry={retry} />;
      return <ProblemBlock error={work.error} onRetry={retry} />;
    }
    if (work.data.length === 0)
      return (
        <LeftEmpty
          {...NO_WORK[filter]}
          action={
            filter === "Active" && (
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
    return (
      <>
        {work.data.map((item) => (
          <WorkCard key={item.subscriptionId} tenantId={tenantId} work={item} />
        ))}
        <ListPagination list={work} />
      </>
    );
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2">
        <h2 className="font-title">Work</h2>
        <fieldset aria-label="Filter work by state" className="flex flex-wrap gap-1">
          {WORK_FILTERS.map((state) => (
            <Button
              key={state}
              size="sm"
              variant={state === filter ? "secondary" : "ghost"}
              aria-pressed={state === filter}
              onClick={() => void navigate({ to: ".", search: (search) => ({ ...search, work: [state] }) })}
            >
              {state}
            </Button>
          ))}
        </fieldset>
      </div>
      {body()}
    </>
  );
};

const PAGE =
  "grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto px-4 pt-3 pb-28 md:px-8 md:pt-6 md:pb-8";

export const CrewScreen = () => {
  const { tenantId, crewId } = useParams({ from: "/t/$tenantId/crew-pages/crews/$crewId" });
  const {
    work: [filter = "Active"],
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
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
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
          <Facts
            facts={{
              Foreman: <PersonaLink tenantId={tenantId} personaId={crew.data.foremanPersonaId} />,
              Members: (
                <PersonaLinks tenantId={tenantId} personaIds={crew.data.members.map((member) => member.personaId)} />
              ),
              "Who picks": <Picker crew={crew.data} arbiters={arbiters.data ?? []} />,
            }}
          />
        </section>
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
