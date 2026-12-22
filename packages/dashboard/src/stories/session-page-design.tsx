import { Link, useNavigate, useParams } from "@tanstack/react-router";
import {
  ArrowRightLeftIcon,
  BotIcon,
  CircleDotIcon,
  CodeXmlIcon,
  ListFilterIcon,
  PanelRightOpenIcon,
  PlusIcon,
  RotateCwIcon,
  SearchIcon,
  SendIcon,
  SquareKanbanIcon,
  XIcon,
} from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import type { Session } from "../api/port";
import { ListRow } from "../components/list-row";
import { StateLabel } from "../components/state-label";
import { ThreeColumn } from "../components/three-column";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../components/ui/empty";
import { Field, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import { Textarea } from "../components/ui/textarea";
import { repositoryLabel, SESSION_STATES } from "../fleet";
import { TENANT_ID } from "./harness";
import {
  answerSessionList,
  type DesignSession,
  NOW,
  PERSONA_NAMES,
  type SessionQuery,
  sessionTitle,
} from "./session-page-fixtures";
import { personaNameOf, SessionPanel } from "./session-page-panel";
import { ago, Transcript } from "./session-page-transcript";

const EVERY_SESSION: SessionQuery = { search: "", state: null, personaId: null, pages: 1 };
const QUICK_STATES = ["Running", "Idle", "Queued", "Failed"] as const;
const STREAM_MS = 2_800;

const lastTurnFailed = (session: Session): boolean =>
  session.lastTurnState === "Failed" && session.state !== "Failed" && session.state !== "Archived";

const StartSession = ({ children, ...props }: { children: ReactNode } & React.ComponentProps<typeof Button>) => (
  <Button
    nativeButton={false}
    render={
      <Link
        to="/t/$tenantId/sessions/new"
        params={{ tenantId: TENANT_ID }}
        search={{ source: [], persona: [], repo: [], issue: [], model: [], prompt: [] }}
      />
    }
    {...props}
  >
    {children}
  </Button>
);

const Filters = ({ query, onQuery }: { query: SessionQuery; onQuery: (patch: Partial<SessionQuery>) => void }) => (
  <Popover>
    <PopoverTrigger render={<Button variant="ghost" size="icon" aria-label="More filters" />}>
      <ListFilterIcon />
    </PopoverTrigger>
    <PopoverContent align="end">
      <Field>
        <FieldLabel htmlFor="filter-state">State</FieldLabel>
        <NativeSelect
          id="filter-state"
          value={query.state ?? ""}
          onChange={({ target }) => onQuery({ state: SESSION_STATES.find((state) => state === target.value) ?? null })}
        >
          <option value="">Any state</option>
          {SESSION_STATES.map((state) => (
            <option key={state}>{state}</option>
          ))}
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel htmlFor="filter-persona">Persona</FieldLabel>
        <NativeSelect
          id="filter-persona"
          value={query.personaId ?? ""}
          onChange={({ target }) => onQuery({ personaId: target.value === "" ? null : target.value })}
        >
          <option value="">Any persona</option>
          {PERSONA_NAMES.map(({ personaId, name }) => (
            <option key={personaId} value={personaId}>
              {name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel htmlFor="filter-host">Host</FieldLabel>
        <NativeSelect id="filter-host">
          <option>Any host</option>
          <option>host-a</option>
          <option>host-b</option>
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel htmlFor="filter-tag">Tag</FieldLabel>
        <Input id="filter-tag" placeholder="crew:webhooks" />
      </Field>
    </PopoverContent>
  </Popover>
);

const SessionList = ({
  sessions,
  selectedId,
  query,
  onQuery,
}: {
  sessions: DesignSession[];
  selectedId: string | undefined;
  query: SessionQuery;
  onQuery: (patch: Partial<SessionQuery>) => void;
}) => {
  const { items, more } = answerSessionList(sessions, query);
  if (sessions.length === 0) return <NoSessions />;
  return (
    <>
      <div className="flex items-center gap-1">
        <search className="relative min-w-0 flex-1">
          <SearchIcon
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Search sessions"
            placeholder="Search sessions"
            className="bg-card pl-9"
            value={query.search}
            onChange={({ target }) => onQuery({ search: target.value })}
          />
        </search>
        <Filters query={query} onQuery={onQuery} />
        <StartSession variant="ghost" size="icon" className="hidden md:inline-flex" aria-label="Start a session">
          <PlusIcon />
        </StartSession>
      </div>
      <fieldset className="flex shrink-0 gap-1 overflow-x-auto">
        <legend className="sr-only">Filter by state</legend>
        {[null, ...QUICK_STATES].map((state) => (
          <Button
            key={state}
            size="xs"
            variant={query.state === state ? "secondary" : "ghost"}
            aria-pressed={query.state === state}
            onClick={() => onQuery({ state })}
          >
            {state ?? "All"}
          </Button>
        ))}
      </fieldset>
      {items.length === 0 ? (
        <Empty className="flex-none py-10">
          <EmptyHeader>
            <EmptyTitle>No sessions match</EmptyTitle>
            <EmptyDescription>Try another word, or show every session.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="secondary" size="sm" onClick={() => onQuery(EVERY_SESSION)}>
              Clear the search and filters
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
          {items.map((session) => (
            <ListRow
              key={session.sessionId}
              selected={session.sessionId === selectedId}
              render={
                <Link
                  to="/t/$tenantId/sessions/$sessionId"
                  params={{ tenantId: TENANT_ID, sessionId: session.sessionId }}
                />
              }
            >
              <span className="flex w-full min-w-0 items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-label">{sessionTitle(session)}</span>
                <span className="shrink-0 text-xs text-faint">{ago(session.updatedAt)}</span>
              </span>
              <span className="flex w-full min-w-0 items-center gap-2">
                <StateLabel state={session.state} />
                {lastTurnFailed(session) && <span className="shrink-0 text-xs text-destructive">Turn failed</span>}
                <span className="truncate text-xs text-muted-foreground">{repositoryLabel(session.repository)}</span>
              </span>
            </ListRow>
          ))}
        </ul>
      )}
      {more && (
        <Button variant="ghost" size="sm" onClick={() => onQuery({ pages: query.pages + 1 })}>
          Show more sessions
        </Button>
      )}
    </>
  );
};

const NoSessions = () => (
  <Empty>
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <BotIcon />
      </EmptyMedia>
      <EmptyTitle>No sessions yet</EmptyTitle>
      <EmptyDescription>Pick a persona, a repository and a prompt, and a box starts work on it.</EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <StartSession>
        <PlusIcon aria-hidden /> Start a session
      </StartSession>
    </EmptyContent>
  </Empty>
);

const NothingSelected = ({ none }: { none: boolean }) => (
  <Empty>
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <BotIcon />
      </EmptyMedia>
      <EmptyTitle>{none ? "Nothing to read yet" : "Pick a session"}</EmptyTitle>
      <EmptyDescription>
        {none ? "The transcript of your first session shows here." : "Its transcript shows here, live while it runs."}
      </EmptyDescription>
    </EmptyHeader>
  </Empty>
);

const OriginLinks = ({ session: { origin, spineItem } }: { session: Session }) => {
  if (origin.kind !== "Issue" && spineItem === undefined) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-4 text-sm">
      {origin.kind === "Issue" && (
        <a href={origin.htmlUrl} target="_blank" rel="noreferrer" className="inline-flex gap-1.5 text-primary">
          <CircleDotIcon className="size-4 self-center" aria-hidden /> Issue {origin.issueNumber}
        </a>
      )}
      {spineItem !== undefined && (
        <a href={spineItem} target="_blank" rel="noreferrer" className="inline-flex gap-1.5 text-primary">
          <SquareKanbanIcon className="size-4 self-center" aria-hidden /> Work item
        </a>
      )}
    </p>
  );
};

const FailureAlert = ({ session, onRetry }: { session: Session; onRetry: () => void }) => {
  const [dismissed, setDismissed] = useState(false);
  const { lastTurn } = session;
  if (dismissed || !lastTurnFailed(session) || lastTurn.state !== "Failed") return null;
  return (
    <Alert variant="destructive" className="has-data-[slot=alert-action]:pr-12">
      <AlertTitle>The last turn ran out of time</AlertTitle>
      <AlertDescription className="text-pretty">{lastTurn.detail}</AlertDescription>
      <p className="text-foreground">Its files are saved. Ask for a smaller step, or try the same prompt again.</p>
      <Button size="sm" variant="secondary" className="mt-2 justify-self-start" onClick={onRetry}>
        <RotateCwIcon aria-hidden /> Try again
      </Button>
      <AlertAction>
        <Button size="icon-sm" variant="ghost" aria-label="Dismiss" onClick={() => setDismissed(true)}>
          <XIcon />
        </Button>
      </AlertAction>
    </Alert>
  );
};

const QueuedAlert = () => (
  <Alert>
    <AlertTitle>Waiting for a host</AlertTitle>
    <AlertDescription className="text-pretty">
      Every host is full. This session starts on its own as soon as one has room.
    </AlertDescription>
    <Button
      size="sm"
      variant="secondary"
      className="mt-2 justify-self-start"
      nativeButton={false}
      render={<Link to="/t/$tenantId/hosts" params={{ tenantId: TENANT_ID }} search={{ state: [] }} />}
    >
      See the hosts
    </Button>
  </Alert>
);

const COMPOSER_CLASS = "px-4 pt-3 pb-24 md:px-8 md:pb-4";

const Composer = ({ session, onSend }: { session: Session; onSend: (prompt: string) => void }) => {
  const [draft, setDraft] = useState("");
  const running = session.state === "Running";
  if (session.state === "Archived") {
    return (
      <div className={`${COMPOSER_CLASS} grid gap-2`}>
        <p className="text-sm text-muted-foreground">This session is archived, so it takes no more prompts.</p>
        <div className="flex items-end gap-2">
          <Textarea disabled aria-label="Next prompt" placeholder="Send the next prompt" className="min-h-10 bg-card" />
          <StartSession size="lg" className="h-10">
            <PlusIcon aria-hidden /> New session
          </StartSession>
        </div>
      </div>
    );
  }
  const label = running
    ? "Steer the running turn"
    : session.state === "Queued"
      ? "Queue the next prompt"
      : "Send the next prompt";
  const send = () => {
    if (draft.trim() === "") return;
    onSend(draft.trim());
    setDraft("");
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    send();
  };
  return (
    <form className={`${COMPOSER_CLASS} flex items-end gap-2`} onSubmit={submit}>
      <Textarea
        aria-label={label}
        placeholder={label}
        value={draft}
        onChange={({ target }) => setDraft(target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
          event.preventDefault();
          send();
        }}
        className="max-h-48 min-h-10 flex-1 bg-card"
      />
      <Button type="submit" size="lg" className="h-10">
        {running ? <ArrowRightLeftIcon aria-hidden /> : <SendIcon aria-hidden />}
        {running ? "Steer" : "Send"}
      </Button>
    </form>
  );
};

const withNextLine = (design: DesignSession): DesignSession => {
  const [next, ...upcoming] = design.upcoming;
  const current = design.transcript.at(-1);
  if (next === undefined || current === undefined) return design;
  const steers = current.steers.map((placed) => ({
    ...placed,
    steer: { ...placed.steer, state: "Delivered" as const },
  }));
  return {
    ...design,
    upcoming,
    transcript: [
      ...design.transcript.slice(0, -1),
      { ...current, steers, lines: [...current.lines, next.line], raw: [...current.raw, next.raw] },
    ],
  };
};

const withPrompt = (design: DesignSession, prompt: string): DesignSession => {
  const { session, transcript } = design;
  const current = transcript.at(-1);
  if (current === undefined) return design;
  const count = transcript.length + current.steers.length + 1;
  if (session.state === "Running") {
    const steer = {
      steerId: `${current.turn.turnId}_sent_${count}`,
      turnId: current.turn.turnId,
      prompt,
      state: "Pending" as const,
      createdAt: NOW,
    };
    const afterLine = current.lines.at(-1)?.lineSeq ?? 0;
    const steered = { ...current, steers: [...current.steers, { steer, sender: "You" as const, afterLine }] };
    return { ...design, transcript: [...transcript.slice(0, -1), steered] };
  }
  const { turnId, tenantId, sessionId, boxId } = current.turn;
  const queued = session.state === "Queued";
  const turn = {
    turnId: `${turnId}_next_${count}`,
    tenantId,
    sessionId,
    boxId,
    prompt,
    lineCount: 0,
    createdAt: NOW,
    updatedAt: NOW,
    state: queued ? ("Offered" as const) : ("Running" as const),
  };
  return {
    ...design,
    session: queued ? session : { ...session, state: "Running", lastTurn: turn, lastTurnState: "Running" },
    transcript: [...transcript, { turn, sender: "You", steers: [], lines: [], raw: [] }],
  } as DesignSession;
};

const SessionView = ({
  initial,
  opensRaw,
  opensPanel,
  loadsEarlier,
}: {
  initial: DesignSession;
  opensRaw: boolean;
  opensPanel: boolean;
  loadsEarlier: boolean;
}) => {
  const [design, setDesign] = useState(initial);
  const [raw, setRaw] = useState(opensRaw);
  const [panel, setPanel] = useState(opensPanel);
  const { session, transcript, upcoming } = design;
  const streaming = session.state === "Running" && upcoming.length > 0;
  useEffect(() => {
    if (!streaming) return;
    const timer = setInterval(() => setDesign(withNextLine), STREAM_MS);
    return () => clearInterval(timer);
  }, [streaming]);
  const send = (prompt: string) => setDesign((current) => withPrompt(current, prompt));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="grid grid-cols-[minmax(0,1fr)] gap-2 px-4 pt-2 md:px-8 md:pt-6">
        <div className="flex items-start gap-1">
          <h1 className="min-w-0 flex-1 text-lg font-title wrap-anywhere md:text-xl">{sessionTitle(session)}</h1>
          <Button variant={raw ? "secondary" : "ghost"} aria-pressed={raw} onClick={() => setRaw(!raw)}>
            <CodeXmlIcon aria-hidden /> <span className="max-md:sr-only">Raw lines</span>
          </Button>
          <Button variant="secondary" aria-expanded={panel} onClick={() => setPanel(true)}>
            <PanelRightOpenIcon aria-hidden /> Details<span className="hidden md:inline"> and actions</span>
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <StateLabel state={session.state} />
          <span>{repositoryLabel(session.repository)}</span>
          <span>{personaNameOf(session.personaId)}</span>
        </div>
        <OriginLinks session={session} />
        <FailureAlert session={session} onRetry={() => send(transcript.at(-1)?.turn.prompt ?? "")} />
        {session.state === "Queued" && <QueuedAlert />}
      </header>
      <Transcript transcript={transcript} raw={raw} working={session.state === "Running"} loadsEarlier={loadsEarlier} />
      <Composer session={session} onSend={send} />
      {panel && (
        <SessionPanel
          design={design}
          onClose={() => setPanel(false)}
          onChange={(state) => setDesign({ ...design, session: { ...session, state } as Session })}
        />
      )}
    </div>
  );
};

export type SessionPageProps = {
  sessions: DesignSession[];
  search?: string;
  opensRaw?: boolean;
  opensPanel?: boolean;
  loadsEarlier?: boolean;
};

export const SessionPage = ({
  sessions,
  search = "",
  opensRaw = false,
  opensPanel = false,
  loadsEarlier = true,
}: SessionPageProps) => {
  const { sessionId } = useParams({ strict: false });
  const navigate = useNavigate();
  const [query, setQuery] = useState<SessionQuery>({ ...EVERY_SESSION, search });
  const selected = sessions.find(({ session }) => session.sessionId === sessionId);
  return (
    <ThreeColumn
      selected={selected !== undefined}
      back="Sessions"
      onBack={() =>
        void navigate({
          to: "/t/$tenantId/sessions",
          params: { tenantId: TENANT_ID },
          search: { state: [], hostId: [], trigger: [], personaId: [], q: [] },
        })
      }
      list={
        <SessionList
          sessions={sessions}
          selectedId={sessionId}
          query={query}
          onQuery={(patch) => setQuery((current) => ({ ...current, pages: 1, ...patch }))}
        />
      }
      item={
        selected === undefined ? (
          <NothingSelected none={sessions.length === 0} />
        ) : (
          <SessionView
            key={selected.session.sessionId}
            initial={selected}
            opensRaw={opensRaw}
            opensPanel={opensPanel}
            loadsEarlier={loadsEarlier}
          />
        )
      }
    />
  );
};
