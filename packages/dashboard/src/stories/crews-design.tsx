import { Link, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { ExternalLinkIcon, PanelRightOpenIcon, PlayIcon, PlusIcon, UsersRoundIcon } from "lucide-react";
import { createContext, type ReactNode, useContext, useId, useState } from "react";
import type { Crew } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { EmptyState } from "../components/empty-state";
import { Facts } from "../components/facts";
import { ListRow } from "../components/list-row";
import { PageHeader } from "../components/page-header";
import { ReadSection } from "../components/read-section";
import { StateLabel } from "../components/state-label";
import { ThreeColumn } from "../components/three-column";
import { Alert, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../components/ui/empty";
import { Field, FieldDescription, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { repositoryLabel, sessionLabel } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { RightPanel } from "../shell/right-panel";
import { ARBITERS, CREWS, type CrewSession, PERSONAS, sessionsOf, WORK, type Work } from "./crews-design-fixtures";
import { CrewsShell } from "./crews-shell";
import { DesignFrame } from "./design-frame";
import { tenantPath } from "./harness";

const FILTERS = ["Active", "Paused", "Ended"] as const;
type Filter = (typeof FILTERS)[number];

const END_REASONS: Record<Extract<Work, { state: "Ended" }>["reason"], string> = {
  GoalMet: "The goal was met.",
  Expired: "The time ran out before the goal was met.",
  SessionArchived: "The foreman session was archived.",
  SessionFailed: "The foreman session failed.",
  Unrecognised: UNRECOGNISED_LABEL,
};

const PAUSE_REASONS: Record<Exclude<Extract<Work, { state: "Paused" }>["reason"]["kind"], "ByRequest">, string> = {
  CrewFailing: "Ten turns of the crew failed in a row. Open the failed sessions, fix the cause, then resume.",
  DeliveryFailed: "Three turns of the foreman failed in a row. Open the foreman to see why, then resume.",
  CreditExhausted: "The provider account ran out of credit. Add credit, then resume.",
  StartsRefused: "Ten starts by the foreman were refused in a row. Open the foreman to see why, then resume.",
  Unrecognised: UNRECOGNISED_LABEL,
};

const RELATIVE = new Intl.RelativeTimeFormat("en", { style: "short", numeric: "auto" });
const relative = (time: number): string => {
  const minutes = Math.round((time - Date.now()) / 60_000);
  if (Math.abs(minutes) < 1) return "now";
  if (Math.abs(minutes) < 60) return RELATIVE.format(minutes, "minute");
  if (Math.abs(minutes) < 24 * 60) return RELATIVE.format(Math.round(minutes / 60), "hour");
  return RELATIVE.format(Math.round(minutes / (24 * 60)), "day");
};
const exact = (time: number): string =>
  new Date(time).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

interface CrewsData {
  crews: Crew[];
  setCrews: (update: (all: Crew[]) => Crew[]) => void;
  work: Work[];
  setWork: (update: (all: Work[]) => Work[]) => void;
}

const CrewsContext = createContext<CrewsData | null>(null);

const useCrewsData = (): CrewsData => {
  const data = useContext(CrewsContext);
  if (data === null) throw new Error("useCrewsData needs the CrewsContext");
  return data;
};

const personaNameOf = (personaId: string): string =>
  PERSONAS.find((persona) => persona.personaId === personaId)?.name ?? personaId;

const pickerName = ({ picker }: Crew): string => {
  if (picker.kind === "Foreman") return "The foreman";
  if (picker.kind === "Unrecognised") return UNRECOGNISED_LABEL;
  return `${ARBITERS.find((arbiter) => arbiter.arbiterId === picker.arbiterId)?.name ?? picker.arbiterId}, an arbiter`;
};

const membersLabel = (crew: Crew): string =>
  `${personaNameOf(crew.foremanPersonaId)} and ${crew.members.length} ${crew.members.length === 1 ? "member" : "members"}`;

const showing =
  (work: Filter) =>
  <T extends object>(search: T): T & { work: Filter } => ({ ...search, work });

const crewPath = (crewId: string): string => tenantPath(`/crews/${crewId}`);

const TextLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={tenantPath(to)} className="text-primary underline-offset-4 hover:underline">
    {children}
  </Link>
);

const SessionLink = ({ session }: { session: CrewSession }) => (
  <span className="inline-flex flex-wrap items-center gap-x-2">
    <TextLink to={`/sessions/${session.sessionId}`}>{sessionLabel(session)}</TextLink>
    <StateLabel state={session.state} />
  </span>
);

const WorkItemLink = ({ work }: { work: Work }) =>
  work.spineItem === undefined ? (
    "None"
  ) : (
    <a
      href={work.spineItem}
      target="_blank"
      rel="noreferrer"
      className="inline-flex max-w-full items-center gap-1.5 text-primary underline-offset-4 hover:underline"
    >
      <span className="min-w-0 truncate">{work.spineItem.replace("https://", "")}</span>
      <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden />
    </a>
  );

const endLabel = (work: Work): string =>
  work.state === "Ended"
    ? `Ended ${relative(Date.parse(work.endedAt))}`
    : `Ends ${relative(Date.parse(work.expiresAt))}`;

const useWorkState = (work: Work) => {
  const { setWork } = useCrewsData();
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();
  const change = (next: Work, filter: Filter) => {
    setWork((all) => all.map((item) => (item.subscriptionId === work.subscriptionId ? next : item)));
    void navigate({ to: pathname, search: showing(filter), hash });
  };
  return {
    pause: (message: string) =>
      change(
        { ...work, state: "Paused", reason: { kind: "ByRequest", message }, pausedAt: new Date().toISOString() },
        "Paused",
      ),
    resume: () => change({ ...work, state: "Active" }, "Active"),
  };
};

const CrewsList = ({ selectedId }: { selectedId: string | undefined }) => {
  const { crews, work } = useCrewsData();
  const [search, setSearch] = useState("");
  const shown = crews.filter((crew) => crew.name.toLowerCase().includes(search.toLowerCase()));
  return (
    <>
      <div className="flex items-center gap-2">
        <h1 className="flex-1 text-xl font-title">Crews</h1>
        <Button variant="secondary" nativeButton={false} render={<Link to={tenantPath("/crews/new")} />}>
          <PlusIcon aria-hidden /> New crew
        </Button>
      </div>
      <Input
        type="search"
        aria-label="Search crews"
        placeholder="Search crews"
        className="shrink-0 bg-card"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {shown.length === 0 && <p className="px-3 text-sm text-muted-foreground">No crew has that name.</p>}
      <ul className="grid gap-1">
        {shown.map((crew) => {
          const state = work.find((item) => item.crewId === crew.crewId)?.state;
          const open = state === "Active" || state === "Paused" ? state : undefined;
          return (
            <ListRow
              key={crew.crewId}
              selected={crew.crewId === selectedId}
              render={<Link to={crewPath(crew.crewId)} search={showing(open ?? "Active")} />}
            >
              <span className="truncate font-label">{crew.name}</span>
              <span className="flex min-h-6 items-center gap-2 text-xs text-muted-foreground">
                {open === undefined ? <span className="text-faint">No work</span> : <StateLabel state={open} />}
                <span className="truncate">{membersLabel(crew)}</span>
              </span>
            </ListRow>
          );
        })}
      </ul>
    </>
  );
};

const PauseReason = ({ work }: { work: Extract<Work, { state: "Paused" }> }) => (
  <Alert className="gap-1.5 bg-transparent px-3 py-2.5">
    <AlertTitle>
      {work.reason.kind === "ByRequest" ? "The crew waits for you" : "The crew stopped"}{" "}
      <span className="font-normal text-faint">{relative(Date.parse(work.pausedAt))}</span>
    </AlertTitle>
    <AlertDescription>
      {work.reason.kind === "ByRequest" ? work.reason.message : PAUSE_REASONS[work.reason.kind]}
    </AlertDescription>
  </Alert>
);

const WorkCard = ({ work }: { work: Work }) => {
  const { resume } = useWorkState(work);
  const { foreman, crew } = sessionsOf(work);
  const titleId = useId();
  return (
    <article
      aria-labelledby={titleId}
      className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-lg bg-card p-4 shadow-soft md:p-5"
    >
      <div className="grid gap-2">
        <p className="flex items-center gap-2 text-xs text-faint">
          <StateLabel state={work.state} /> {endLabel(work)}
        </p>
        <h3 id={titleId} className="max-w-2xl font-label">
          {work.goal}
        </h3>
        {work.state === "Ended" && <p className="text-sm text-muted-foreground">{END_REASONS[work.reason]}</p>}
      </div>
      {work.state === "Paused" && <PauseReason work={work} />}
      <Facts facts={{ "Work item": <WorkItemLink work={work} />, Foreman: <SessionLink session={foreman} /> }} />
      <section className="grid grid-cols-[minmax(0,1fr)] gap-1">
        <h4 className="text-xs text-muted-foreground">Crew sessions</h4>
        <ul className="-mx-3 grid">
          {crew.map((session) => (
            <ListRow
              key={session.sessionId}
              selected={false}
              className="hover:bg-muted/60"
              render={<Link to={tenantPath(`/sessions/${session.sessionId}`)} />}
            >
              <span className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{sessionLabel(session)}</span>
                <span className="shrink-0 text-xs text-faint">{relative(session.updatedAt)}</span>
              </span>
              <span className="flex items-center gap-2">
                <StateLabel state={session.state} />
                <span className="truncate text-xs text-muted-foreground">{repositoryLabel(session.repository)}</span>
              </span>
            </ListRow>
          ))}
        </ul>
      </section>
      <div className="flex flex-wrap gap-2">
        {work.state === "Paused" && (
          <Button onClick={resume}>
            <PlayIcon aria-hidden /> Resume
          </Button>
        )}
        <Button
          variant="secondary"
          nativeButton={false}
          render={<Link to="." search={(search) => search} hash={work.subscriptionId} />}
        >
          <PanelRightOpenIcon aria-hidden /> Details and actions
        </Button>
      </div>
    </article>
  );
};

const NO_WORK: Record<Filter, { title: string; detail: string }> = {
  Active: {
    title: "No active work",
    detail: "Work shows here when a foreman session gets a goal for this crew. Start the foreman session first.",
  },
  Paused: { title: "No paused work", detail: "Work that waits for you or stopped on a failure shows here." },
  Ended: { title: "No ended work", detail: "Work shows here once its goal is met or its time runs out." },
};

const CrewView = ({ crew, filter }: { crew: Crew; filter: Filter }) => {
  const { work } = useCrewsData();
  const navigate = useNavigate();
  const shown = work.filter((item) => item.crewId === crew.crewId && item.state === filter);
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto px-4 pt-3 pb-28 md:px-8 md:pt-6 md:pb-8">
      <section>
        <PageHeader
          title={crew.name}
          actions={
            <Button
              variant="secondary"
              nativeButton={false}
              render={<Link to="." search={(search) => search} hash="roster" />}
            >
              <PanelRightOpenIcon aria-hidden /> Roster
            </Button>
          }
        />
        <Facts
          facts={{
            Foreman: personaNameOf(crew.foremanPersonaId),
            Members: crew.members.map((member) => personaNameOf(member.personaId)).join(", "),
            "Who picks": pickerName(crew),
          }}
        />
      </section>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2">
        <h2 className="font-title">Work</h2>
        <fieldset aria-label="Filter work by state" className="flex flex-wrap gap-1">
          {FILTERS.map((state) => (
            <Button
              key={state}
              size="sm"
              variant={state === filter ? "secondary" : "ghost"}
              aria-pressed={state === filter}
              onClick={() => void navigate({ to: crewPath(crew.crewId), search: showing(state) })}
            >
              {state}
            </Button>
          ))}
        </fieldset>
      </div>
      {shown.map((item) => (
        <WorkCard key={item.subscriptionId} work={item} />
      ))}
      {shown.length === 0 && (
        <Empty className="items-start rounded-lg bg-card/60 text-left">
          <EmptyHeader className="items-start">
            <EmptyTitle>{NO_WORK[filter].title}</EmptyTitle>
            <EmptyDescription>{NO_WORK[filter].detail}</EmptyDescription>
          </EmptyHeader>
          {filter === "Active" && (
            <Button variant="secondary" nativeButton={false} render={<Link to={tenantPath("/sessions/new")} />}>
              Start a session
            </Button>
          )}
        </Empty>
      )}
    </div>
  );
};

const WorkPanel = ({ work }: { work: Work }) => {
  const { pause, resume } = useWorkState(work);
  const [message, setMessage] = useState("");
  const id = useId();
  return (
    <>
      <ReadSection title="Goal" description="The work ends when this holds.">
        <p className="text-sm">{work.goal}</p>
      </ReadSection>
      <ReadSection title="Plan" description="What the foreman reads each time a crew session reports back.">
        <p className="text-sm whitespace-pre-line">{work.prompt}</p>
      </ReadSection>
      <ReadSection title="Status">
        <Facts
          facts={{
            State: <StateLabel state={work.state} />,
            Started: exact(work.createdAt),
            [work.state === "Ended" ? "Ended" : "Ends"]: exact(
              Date.parse(work.state === "Ended" ? work.endedAt : work.expiresAt),
            ),
            "Work item": <WorkItemLink work={work} />,
            Foreman: <SessionLink session={sessionsOf(work).foreman} />,
          }}
        />
      </ReadSection>
      {work.state === "Active" && (
        <ReadSection title="Pause" description="The foreman stops waking up. Sessions that run now finish their turn.">
          <Field>
            <FieldLabel htmlFor={id}>Why you pause it</FieldLabel>
            <Input id={id} maxLength={500} value={message} onChange={(event) => setMessage(event.target.value)} />
            <FieldDescription>Shows on the work until someone resumes it.</FieldDescription>
          </Field>
          <Button
            variant="secondary"
            className="justify-self-start"
            disabled={message.trim() === ""}
            onClick={() => {
              pause(message.trim());
              setMessage("");
            }}
          >
            Pause the work
          </Button>
        </ReadSection>
      )}
      {work.state === "Paused" && (
        <ReadSection
          title="Resume"
          description="The foreman wakes up and reads everything that happened since the pause."
        >
          <PauseReason work={work} />
          <Button className="justify-self-start" onClick={resume}>
            <PlayIcon aria-hidden /> Resume
          </Button>
        </ReadSection>
      )}
    </>
  );
};

const RosterPanel = ({ crew }: { crew: Crew }) => {
  const { setCrews } = useCrewsData();
  const id = useId();
  const setPicker = (arbiterId: string) =>
    setCrews((all) =>
      all.map((item) =>
        item.crewId === crew.crewId
          ? { ...item, picker: arbiterId === "" ? { kind: "Foreman" } : { kind: "Arbiter", arbiterId } }
          : item,
      ),
    );
  return (
    <>
      <ReadSection title="Foreman" description="Leads the crew and hands out the work.">
        <p className="text-sm">
          <TextLink to={`/personas/${crew.foremanPersonaId}`}>{personaNameOf(crew.foremanPersonaId)}</TextLink>
        </p>
      </ReadSection>
      <ReadSection
        title="Members"
        description="The personas the foreman can give work to."
        action={
          <Button
            variant="secondary"
            size="sm"
            nativeButton={false}
            render={<Link to={tenantPath(`/crews/${crew.crewId}/edit`)} />}
          >
            Edit
          </Button>
        }
      >
        <ul className="grid gap-3">
          {crew.members.map((member) => (
            <li key={member.personaId} className="grid gap-0.5 text-sm">
              <span className="flex flex-wrap items-center gap-x-2">
                <TextLink to={`/personas/${member.personaId}`}>{personaNameOf(member.personaId)}</TextLink>
                <span className="text-xs text-faint">{member.model ?? "The persona's model"}</span>
              </span>
              <span className="text-muted-foreground">{member.description}</span>
            </li>
          ))}
        </ul>
      </ReadSection>
      <ReadSection title="Who picks" description="Chooses the member for each task.">
        <Field>
          <FieldLabel htmlFor={id}>Picks between members</FieldLabel>
          <NativeSelect
            id={id}
            value={crew.picker.kind === "Arbiter" ? crew.picker.arbiterId : ""}
            onChange={(event) => setPicker(event.target.value)}
          >
            <option value="">The foreman</option>
            <optgroup label="Arbiters">
              {ARBITERS.map((arbiter) => (
                <option key={arbiter.arbiterId} value={arbiter.arbiterId}>
                  {arbiter.name}
                </option>
              ))}
            </optgroup>
          </NativeSelect>
          <FieldDescription>Saves when you choose. The next task uses it.</FieldDescription>
        </Field>
      </ReadSection>
    </>
  );
};

const CrewsPage = () => {
  const { crews, work } = useCrewsData();
  const { crewId } = useParams({ strict: false });
  const params = new URLSearchParams(useLocation({ select: (location) => location.searchStr }));
  const navigate = useNavigate();
  const panel = useHashDialog();
  const crew = crews.find((item) => item.crewId === crewId);
  const filter = FILTERS.find((state) => state === params.get("work")) ?? "Active";
  const opened = work.find((item) => panel.isOpen(item.subscriptionId));
  if (crews.length === 0)
    return (
      <div className="px-4 pt-2 md:px-6 md:pt-5">
        <PageHeader title="Crews" />
        <EmptyState
          title="No crews yet"
          detail="A crew is a foreman and the personas it gives work to. Create one, then follow its work and its sessions here."
          action={
            <Button nativeButton={false} render={<Link to={tenantPath("/crews/new")} />}>
              Create a crew
            </Button>
          }
        />
      </div>
    );
  return (
    <>
      <ThreeColumn
        selected={crew !== undefined}
        back="Crews"
        onBack={() => void navigate({ to: tenantPath("/crews") })}
        list={<CrewsList selectedId={crew?.crewId} />}
        item={
          crew === undefined ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <UsersRoundIcon aria-hidden />
                </EmptyMedia>
                <EmptyTitle>Pick a crew</EmptyTitle>
                <EmptyDescription>Its work and its sessions show here.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <CrewView crew={crew} filter={filter} />
          )
        }
      />
      {crew !== undefined && panel.isOpen("roster") && (
        <RightPanel title="Roster" description={crew.name} onClose={panel.close}>
          <RosterPanel crew={crew} />
        </RightPanel>
      )}
      {crew !== undefined && opened !== undefined && (
        <RightPanel title="Work" description={crew.name} onClose={panel.close}>
          <WorkPanel work={opened} />
        </RightPanel>
      )}
    </>
  );
};

const PAGES = { "/crews": CrewsPage, "/crews/$crewId": CrewsPage };

export const CrewsDesign = ({ path, crews: initial = CREWS }: { path: string; crews?: Crew[] }) => {
  const [crews, setCrews] = useState(initial);
  const [work, setWork] = useState(WORK);
  return (
    <CrewsContext.Provider value={{ crews, setCrews, work, setWork }}>
      <DesignFrame path={path} pages={PAGES} shell={CrewsShell} />
    </CrewsContext.Provider>
  );
};
