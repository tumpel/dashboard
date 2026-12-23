import { Link, Outlet, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { BotIcon, ListChecksIcon, ListFilterIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import type { SessionSummary } from "../api/port";
import { Field } from "../components/field";
import { ListRow } from "../components/list-row";
import { ProblemBlock } from "../components/problem-block";
import { StartSessionLink } from "../components/start-session-link";
import { StateLabel } from "../components/state-label";
import { ThreeColumn } from "../components/three-column";
import { Button } from "../components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../components/ui/empty";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import { Skeleton } from "../components/ui/skeleton";
import { useNow } from "../context";
import {
  hostName,
  lastTurnFailed,
  personaName,
  relativeTime,
  repositoryLabel,
  SESSION_STATES,
  sessionLabel,
} from "../fleet";
import { useHosts, usePersonas, useSessions, useSharedHosts, useSharedPersonas, useTriggers } from "../queries";
import { appliedTags, type SessionListState, tagFilterCorrection } from "../session-list";
import { ARCHIVABLE, ArchiveSessionsDialog } from "./session-actions";

const ROUTE = "/t/$tenantId/sessions";
const SEARCH_DELAY_MS = 250;
const SEARCH_LIMIT = 200;
const QUICK_STATES: readonly SessionListState[] = ["Running", "Idle", "Queued", "Failed"];

interface Filters {
  state: SessionListState[];
  hostId: string[];
  trigger: string[];
  personaId: string[];
  tag: string[];
  q: string[];
}
type FilterChange = (patch: Partial<Filters>) => void;

const NO_FILTERS: Filters = { state: [], hostId: [], trigger: [], personaId: [], tag: [], q: [] };

const SearchBox = ({ search, onSearch }: { search: string; onSearch: (search: string) => void }) => {
  const [draft, setDraft] = useState(search);
  const [applied, setApplied] = useState(search);
  if (applied !== search) {
    setApplied(search);
    if (search === "") setDraft("");
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <search className="relative min-w-0 flex-1">
      <SearchIcon
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        type="search"
        aria-label="Search sessions"
        placeholder="Search sessions"
        className="bg-card pr-1 pl-9"
        maxLength={SEARCH_LIMIT}
        value={draft}
        onChange={({ target: { value } }) => {
          setDraft(value);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => onSearch(value.trim()), SEARCH_DELAY_MS);
        }}
      />
    </search>
  );
};

const Choice = ({
  id,
  label,
  any,
  value,
  options,
  onChoose,
}: {
  id: string;
  label: string;
  any: string;
  value: string | undefined;
  options: { value: string; name: string }[];
  onChoose: (value: string[]) => void;
}) => (
  <Field id={id} label={label} error={null} hint={null}>
    <NativeSelect
      id={id}
      value={value ?? ""}
      onChange={({ target }) => onChoose(target.value === "" ? [] : [target.value])}
    >
      <option value="">{any}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.name}
        </option>
      ))}
    </NativeSelect>
  </Field>
);

const TagField = ({ tags, onChange }: { tags: readonly string[]; onChange: (tags: string[]) => void }) => {
  const [draft, setDraft] = useState("");
  const tag = draft.trim();
  const problem = tag === "" ? null : tagFilterCorrection([...new Set([...tags, tag])]);
  const add = () => {
    if (tag === "" || problem !== null) return;
    onChange([...new Set([...tags, tag])]);
    setDraft("");
  };
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        add();
      }}
    >
      <Field id="filter-tag" label="Tag" error={problem} hint={null}>
        <Input
          id="filter-tag"
          placeholder="crew:webhooks"
          autoCapitalize="none"
          aria-invalid={problem !== null}
          aria-describedby={problem === null ? undefined : "filter-tag-error"}
          value={draft}
          onChange={({ target }) => setDraft(target.value)}
          onBlur={add}
        />
      </Field>
    </form>
  );
};

interface MoreFiltersProps {
  tenantId: string;
  filters: Filters;
  tags: readonly string[];
  onChange: FilterChange;
}

const FilterFields = ({ tenantId, filters, tags, onChange }: MoreFiltersProps) => {
  const hosts = useHosts(tenantId).data ?? [];
  const personas = usePersonas(tenantId).data ?? [];
  const triggers = useTriggers(tenantId).data ?? [];
  return (
    <>
      <Choice
        id="filter-state"
        label="State"
        any="Any state"
        value={filters.state[0]}
        options={SESSION_STATES.map((state) => ({ value: state, name: state }))}
        onChoose={([chosen]) => onChange({ state: SESSION_STATES.filter((state) => state === chosen) })}
      />
      <Choice
        id="filter-persona"
        label="Persona"
        any="Any persona"
        value={filters.personaId[0]}
        options={personas.map(({ personaId, name }) => ({ value: personaId, name }))}
        onChoose={(personaId) => onChange({ personaId })}
      />
      <Choice
        id="filter-host"
        label="Host"
        any="Any host"
        value={filters.hostId[0]}
        options={hosts.map(({ hostId, name }) => ({ value: hostId, name }))}
        onChoose={(hostId) => onChange({ hostId })}
      />
      <Choice
        id="filter-trigger"
        label="Trigger"
        any="Any trigger"
        value={filters.trigger[0]}
        options={triggers.map(({ triggerId, name }) => ({ value: triggerId, name }))}
        onChoose={(trigger) => onChange({ trigger })}
      />
      <TagField tags={tags} onChange={(tag) => onChange({ tag })} />
    </>
  );
};

const MoreFilters = (props: MoreFiltersProps) => (
  <Popover>
    <PopoverTrigger render={<Button variant="ghost" size="icon" aria-label="More filters" />}>
      <ListFilterIcon />
    </PopoverTrigger>
    <PopoverContent align="end">
      <FilterFields {...props} />
    </PopoverContent>
  </Popover>
);

const Chip = ({ children, onRemove }: { children: string; onRemove: () => void }) => (
  <Button size="xs" variant="secondary" className="max-w-full" aria-label={`Remove ${children}`} onClick={onRemove}>
    <span className="truncate">{children}</span> <XIcon aria-hidden />
  </Button>
);

interface NamedChipProps {
  tenantId: string;
  id: string;
  onRemove: () => void;
}

const PersonaChip = ({ tenantId, id, onRemove }: NamedChipProps) => (
  <Chip onRemove={onRemove}>{personaName(useSharedPersonas(tenantId, id).data ?? [], id)}</Chip>
);

const HostChip = ({ tenantId, id, onRemove }: NamedChipProps) => (
  <Chip onRemove={onRemove}>{hostName(useSharedHosts(tenantId, id).data ?? [], id)}</Chip>
);

const TriggerChip = ({ tenantId, id, onRemove }: NamedChipProps) => (
  <Chip onRemove={onRemove}>{useTriggers(tenantId).data?.find((trigger) => trigger.triggerId === id)?.name ?? id}</Chip>
);

const SessionSummaryLines = ({ session, now }: { session: SessionSummary; now: number }) => (
  <>
    <span className="flex w-full min-w-0 items-center gap-2">
      <span className="min-w-0 flex-1 truncate font-label">{sessionLabel(session)}</span>
      <span className="shrink-0 text-xs text-faint">{relativeTime(session.updatedAt, now)}</span>
    </span>
    <span className="flex w-full min-w-0 items-center gap-2">
      <StateLabel state={session.state} />
      {lastTurnFailed(session) && <span className="shrink-0 text-xs text-destructive">Turn failed</span>}
      <span className="truncate text-xs text-muted-foreground">{repositoryLabel(session.repository)}</span>
    </span>
  </>
);

const SelectableRow = ({
  session,
  now,
  checked,
  disabled,
  onCheck,
}: {
  session: SessionSummary;
  now: number;
  checked: boolean;
  disabled: boolean;
  onCheck: (checked: boolean) => void;
}) => {
  const archivable = ARCHIVABLE.has(session.state);
  return (
    <li>
      <label
        className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm ${archivable ? "hover:bg-card/70" : "opacity-50"}`}
      >
        <input
          type="checkbox"
          className="size-4 shrink-0 accent-primary"
          aria-label={`Select ${sessionLabel(session)}`}
          disabled={disabled || !archivable}
          checked={checked}
          onChange={({ target }) => onCheck(target.checked)}
        />
        <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-1">
          <SessionSummaryLines session={session} now={now} />
        </span>
      </label>
    </li>
  );
};

const NoSessions = ({ tenantId }: { tenantId: string }) => (
  <Empty>
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <BotIcon aria-hidden />
      </EmptyMedia>
      <EmptyTitle>No sessions yet</EmptyTitle>
      <EmptyDescription>Pick a persona, a repository and a prompt, and a box starts work on it.</EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <StartSessionLink tenantId={tenantId}>
        <PlusIcon aria-hidden /> Start a session
      </StartSessionLink>
    </EmptyContent>
  </Empty>
);

const NoMatch = ({ onClear }: { onClear: () => void }) => (
  <Empty className="flex-none py-10">
    <EmptyHeader>
      <EmptyTitle>No sessions match</EmptyTitle>
      <EmptyDescription>Try another word, or show every session.</EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <Button variant="secondary" size="sm" onClick={onClear}>
        Clear the search and filters
      </Button>
    </EmptyContent>
  </Empty>
);

const SelectionBar = ({
  count,
  disabled,
  onAll,
  onArchive,
  onCancel,
}: {
  count: number;
  disabled: boolean;
  onAll: () => void;
  onArchive: () => void;
  onCancel: () => void;
}) => (
  <div className="flex shrink-0 items-center gap-1 rounded-lg bg-card p-1 shadow-soft">
    <span className="flex-1 whitespace-nowrap pl-2 text-sm">{count} selected</span>
    <Button size="xs" variant="ghost" disabled={disabled} onClick={onAll}>
      Select all
    </Button>
    <Button
      size="xs"
      variant="destructive"
      aria-label="Archive selected"
      disabled={disabled || count === 0}
      onClick={onArchive}
    >
      Archive
    </Button>
    <Button size="icon-xs" variant="ghost" aria-label="Stop selecting" onClick={onCancel}>
      <XIcon />
    </Button>
  </div>
);

const SessionList = ({
  tenantId,
  selectedId,
  filters,
  onChange,
}: {
  tenantId: string;
  selectedId: string | undefined;
  filters: Filters;
  onChange: (patch: Partial<Filters>, replace?: boolean) => void;
}) => {
  const now = useNow();
  const tags = appliedTags(filters.tag);
  const [state] = filters.state;
  const [hostId] = filters.hostId;
  const [triggerId] = filters.trigger;
  const [personaId] = filters.personaId;
  const [search = ""] = filters.q;
  const sessions = useSessions(tenantId, {
    state,
    hostId,
    triggerId,
    personaId,
    tag: tags,
    search: search === "" ? null : search,
  });
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [archiving, setArchiving] = useState(false);
  const rows = sessions.data ?? [];
  const archivable = rows.filter((session) => ARCHIVABLE.has(session.state));
  const chosen = archivable.filter((session) => picked?.has(session.sessionId));
  const filtered = [state, hostId, triggerId, personaId, ...tags].some((value) => value !== undefined) || search !== "";
  const showMore = () => void sessions.fetchNextPage({ cancelRefetch: false });
  const check = (sessionId: string, checked: boolean) => {
    const next = new Set(picked);
    if (checked) next.add(sessionId);
    else next.delete(sessionId);
    setPicked(next);
  };

  const body = (): ReactNode => {
    if (sessions.data === undefined && sessions.isError)
      return <ProblemBlock error={sessions.error} onRetry={() => void sessions.refetch()} />;
    if (sessions.data === undefined) {
      return (
        <div className="grid gap-2" aria-busy>
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      );
    }
    if (rows.length === 0) return archiving ? null : <NoMatch onClear={() => onChange(NO_FILTERS)} />;
    return (
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
        {rows.map((session) =>
          picked === null ? (
            <ListRow
              key={session.sessionId}
              selected={session.sessionId === selectedId}
              render={
                <Link
                  to="/t/$tenantId/sessions/$sessionId"
                  params={{ tenantId, sessionId: session.sessionId }}
                  search={filters}
                />
              }
            >
              <SessionSummaryLines session={session} now={now} />
            </ListRow>
          ) : (
            <SelectableRow
              key={session.sessionId}
              session={session}
              now={now}
              checked={picked.has(session.sessionId)}
              disabled={sessions.isPlaceholderData}
              onCheck={(checked) => check(session.sessionId, checked)}
            />
          ),
        )}
      </ul>
    );
  };

  if (sessions.data?.length === 0 && !filtered && !sessions.isPlaceholderData && !archiving)
    return <NoSessions tenantId={tenantId} />;
  return (
    <>
      <div className="flex items-center gap-1">
        <SearchBox search={search} onSearch={(q) => onChange({ q: q === "" ? [] : [q] }, true)} />
        <MoreFilters tenantId={tenantId} filters={filters} tags={tags} onChange={onChange} />
        <Button
          variant="ghost"
          size="icon"
          aria-label="Select sessions to archive"
          aria-pressed={picked !== null}
          onClick={() => setPicked(picked === null ? new Set() : null)}
        >
          <ListChecksIcon />
        </Button>
        <StartSessionLink
          tenantId={tenantId}
          variant="ghost"
          size="icon"
          className="hidden md:inline-flex"
          aria-label="Start a session"
        >
          <PlusIcon />
        </StartSessionLink>
      </div>
      {picked === null ? (
        <fieldset className="flex shrink-0 gap-1 overflow-x-auto">
          <legend className="sr-only">Filter by state</legend>
          {[undefined, ...QUICK_STATES].map((quick) => (
            <Button
              key={quick ?? "All"}
              size="xs"
              variant={state === quick ? "secondary" : "ghost"}
              aria-pressed={state === quick}
              onClick={() => onChange({ state: quick === undefined ? [] : [quick] })}
            >
              {quick ?? "All"}
            </Button>
          ))}
        </fieldset>
      ) : (
        <SelectionBar
          count={chosen.length}
          disabled={sessions.isPlaceholderData}
          onAll={() => setPicked(new Set(archivable.map(({ sessionId }) => sessionId)))}
          onArchive={() => setArchiving(true)}
          onCancel={() => setPicked(null)}
        />
      )}
      <div className="flex flex-wrap gap-1 empty:hidden">
        {state !== undefined && !QUICK_STATES.includes(state) && (
          <Chip onRemove={() => onChange({ state: [] })}>{state}</Chip>
        )}
        {personaId !== undefined && (
          <PersonaChip tenantId={tenantId} id={personaId} onRemove={() => onChange({ personaId: [] })} />
        )}
        {hostId !== undefined && <HostChip tenantId={tenantId} id={hostId} onRemove={() => onChange({ hostId: [] })} />}
        {triggerId !== undefined && (
          <TriggerChip tenantId={tenantId} id={triggerId} onRemove={() => onChange({ trigger: [] })} />
        )}
        {tags.map((tag) => (
          <Chip key={tag} onRemove={() => onChange({ tag: tags.filter((item) => item !== tag) })}>
            {tag}
          </Chip>
        ))}
      </div>
      {body()}
      {sessions.isFetchNextPageError && <ProblemBlock error={sessions.error} onRetry={showMore} />}
      {sessions.hasNextPage && !sessions.isFetchNextPageError && (
        <Button variant="ghost" size="sm" className="shrink-0" disabled={sessions.isFetching} onClick={showMore}>
          {sessions.isFetchingNextPage ? "Loading..." : "Show more sessions"}
        </Button>
      )}
      {archiving && (
        <ArchiveSessionsDialog
          tenantId={tenantId}
          sessions={chosen}
          onClose={() => setArchiving(false)}
          onArchived={() => setPicked(null)}
        />
      )}
    </>
  );
};

export const SessionsScreen = () => {
  const { tenantId } = useParams({ from: ROUTE });
  const { sessionId } = useParams({ strict: false });
  const filters = useSearch({ from: ROUTE });
  const navigate = useNavigate();
  return (
    <div data-fill className="h-full">
      <ThreeColumn
        selected={sessionId !== undefined}
        back="Sessions"
        onBack={() => void navigate({ to: ROUTE, params: { tenantId }, search: filters })}
        list={
          <SessionList
            key={tenantId}
            tenantId={tenantId}
            selectedId={sessionId}
            filters={filters}
            onChange={(patch, replace) =>
              void navigate({ to: ".", search: (current) => ({ ...current, ...patch }), replace })
            }
          />
        }
        item={<Outlet />}
      />
    </div>
  );
};
