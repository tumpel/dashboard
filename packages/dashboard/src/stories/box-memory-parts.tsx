import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { CircleAlertIcon, RotateCwIcon, TriangleAlertIcon } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { z } from "zod";
import type { PersonaSummary, SessionView, TurnSummary } from "../api/port";
import { Field } from "../components/field";
import { Nothing, Row, Rows } from "../components/panel-rows";
import { ProblemBlock } from "../components/problem-block";
import { ReadSection } from "../components/read-section";
import { Alert, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { useMessageScroller } from "../components/ui/message-scroller";
import { formatMib, repositoryLabel, takesPrompts, wholeNumberOf } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { cn } from "../lib";
import { useTurn } from "../queries";
import { useSendTurn } from "../screens/session-composer";
import { showChangedSession } from "../session-view";
import {
  DEFAULT_BOX_MIB,
  MAX_BOX_MIB,
  type MemoryApi,
  type MemorySession,
  MIN_BOX_MIB,
  memoryOf,
  type TurnBoxMemory,
} from "./box-memory-fixtures";

const BOX_MIB = z.number().min(MIN_BOX_MIB).max(MAX_BOX_MIB);
const RANGE = `Enter a whole number from ${MIN_BOX_MIB} to ${formatMib(MAX_BOX_MIB)}.`;
const LITTLE_ROOM = 0.9;
const MEMORY_HASH = "memory";

export const HEADROOM =
  "Give a box more than this. The number leaves out cached files, and work slows down without room for them.";

const number = (mib: number): string => formatMib(mib).replace(/\s*MiB$/, "");

export const usedOf = (usedMib: number, reservedMib: number): string =>
  `${number(usedMib)} of ${formatMib(reservedMib)}`;

export const littleRoom = (usedMib: number, reservedMib: number): boolean => usedMib >= reservedMib * LITTLE_ROOM;

const MemoryInput = ({
  id,
  text,
  invalid,
  placeholder,
  autoFocus,
  onChange,
}: {
  id: string;
  text: string;
  invalid: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  onChange: (text: string) => void;
}) => (
  <Input
    id={id}
    ref={(input) => input?.setCustomValidity(invalid ? RANGE : "")}
    inputMode="numeric"
    className="max-w-40"
    placeholder={placeholder}
    autoFocus={autoFocus}
    value={text}
    aria-invalid={invalid}
    aria-describedby={invalid ? `${id}-error` : undefined}
    onChange={(event) => onChange(event.target.value)}
  />
);

export const StartMemoryField = ({
  persona,
  initial = "",
  onPick,
}: {
  persona: PersonaSummary | undefined;
  initial?: string;
  onPick: (mib: number) => void;
}) => {
  const id = useId();
  const [text, setText] = useState(initial);
  const inherited = persona?.boxMemoryMib ?? DEFAULT_BOX_MIB;
  const typed = wholeNumberOf(text, BOX_MIB);
  const invalid = text !== "" && typed === null;
  onPick(typed ?? inherited);
  return (
    <Field
      id={id}
      label="Memory in MiB (optional)"
      error={invalid ? RANGE : null}
      hint={`The box reserves this on its host. Leave empty for the ${formatMib(inherited)} of ${persona?.name ?? "the persona"}.`}
    >
      <MemoryInput id={id} text={text} invalid={invalid} placeholder={String(inherited)} onChange={setText} />
    </Field>
  );
};

type Level = "Fine" | "LittleRoom" | "RanOut";

const LEVELS: Record<Level, { bar: string; label: string | null }> = {
  Fine: { bar: "bg-primary", label: null },
  LittleRoom: { bar: "bg-warning", label: "Little room left" },
  RanOut: { bar: "bg-destructive", label: "Ran out of memory" },
};

export const MemoryBar = ({
  usedMib,
  reservedMib,
  level,
  className,
}: {
  usedMib: number;
  reservedMib: number;
  level: Level;
  className?: string;
}) => (
  <span aria-hidden className={cn("block h-1.5 overflow-hidden rounded-full bg-muted", className)}>
    <span
      className={cn("block h-full rounded-full", LEVELS[level].bar)}
      style={{ width: `${level === "RanOut" ? 100 : Math.min(100, (usedMib / reservedMib) * 100)}%` }}
    />
  </span>
);

export const LevelLabel = ({ level }: { level: Level }) => {
  const { label } = LEVELS[level];
  if (label === null) return null;
  const Icon = level === "RanOut" ? CircleAlertIcon : TriangleAlertIcon;
  return (
    <span className="inline-flex items-center gap-1 text-xs">
      <Icon className={cn("size-3.5", level === "RanOut" ? "text-destructive" : "text-warning")} aria-hidden />
      {label}
    </span>
  );
};

const ranOut = (turn: TurnSummary): boolean => turn.state === "Failed" && turn.reason === "HarnessOutOfMemory";

const TurnMemoryRow = ({
  title,
  turn,
  memory: { usedMib, reservedMib },
}: {
  title: string;
  turn: TurnSummary;
  memory: TurnBoxMemory;
}) => {
  if (usedMib === undefined)
    return (
      <Row title={title} aside={`${formatMib(reservedMib)} reserved`}>
        <span className="text-xs text-muted-foreground">
          {turn.state === "Running" ? "Measured when the turn ends" : "Not measured"}
        </span>
      </Row>
    );
  const level: Level = ranOut(turn) ? "RanOut" : littleRoom(usedMib, reservedMib) ? "LittleRoom" : "Fine";
  return (
    <Row title={title} aside={usedOf(usedMib, reservedMib)}>
      <MemoryBar usedMib={usedMib} reservedMib={reservedMib} level={level} />
      <LevelLabel level={level} />
    </Row>
  );
};

const BOX_IS_UP: ReadonlySet<MemorySession["state"]> = new Set(["Starting", "Running", "Idle", "Stopping"]);

const boxNowOf = ({ session, turns }: SessionView): number | undefined => {
  if (!BOX_IS_UP.has(session.state) || !("boxId" in session)) return undefined;
  const inThisBox = turns.items.find((turn) => turn.boxId === session.boxId && memoryOf(turn) !== undefined);
  return inThisBox && memoryOf(inThisBox)?.reservedMib;
};

const nextBoxOf = (session: MemorySession): number => session.boxMemoryMib ?? DEFAULT_BOX_MIB;

const hintFor = (turns: readonly TurnSummary[]): string => {
  const failed = turns.find(ranOut);
  const reserved = failed && memoryOf(failed)?.reservedMib;
  if (reserved !== undefined) return `A turn ran out at ${formatMib(reserved)}, so its work needs more than that.`;
  const used = turns.flatMap((turn) => memoryOf(turn)?.usedMib ?? []);
  if (used.length === 0) return `From ${MIN_BOX_MIB} to ${formatMib(MAX_BOX_MIB)}.`;
  return `The heaviest turn used ${formatMib(Math.max(...used))}. A box needs more than that.`;
};

const NextBoxForm = ({ api, view, onClose }: { api: MemoryApi; view: SessionView; onClose: () => void }) => {
  const id = useId();
  const queryClient = useQueryClient();
  const { session, turns } = view;
  const [text, setText] = useState(String(nextBoxOf(session)));
  const typed = wholeNumberOf(text, BOX_MIB);
  const save = useMutation({
    mutationFn: (boxMemoryMib: number) => api.patchSession(session.sessionId, { boxMemoryMib }),
    onSuccess: (changed) => {
      showChangedSession(queryClient, session.tenantId, changed);
      onClose();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (typed !== null) save.mutate(typed);
  };
  return (
    <li className="py-3">
      <form className="grid gap-3" onSubmit={submit}>
        <Field
          id={id}
          label="Memory of the next box in MiB"
          error={typed === null ? RANGE : null}
          hint={hintFor(turns.items)}
        >
          <MemoryInput id={id} text={text} invalid={typed === null} autoFocus onChange={setText} />
        </Field>
        {save.isError && <ProblemBlock error={save.error} />}
        <div className="flex gap-2">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Saving..." : "Save"}
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </li>
  );
};

const QueuedMemory = ({ session }: { session: MemorySession }) => {
  const { tenantId, personaId, repository, origin, lastTurnId } = session;
  const prompt = useTurn(tenantId, lastTurnId).data?.prompt;
  const start = { persona: [personaId], repo: [repositoryLabel(repository)], model: [] };
  return (
    <>
      <Rows>
        <Row title="First box" aside={<BoxNumber mib={nextBoxOf(session)} />} />
      </Rows>
      <Nothing>
        This session waits for a host, so its memory cannot change. Start it again with another number, then archive
        this one.
      </Nothing>
      <Button
        variant="secondary"
        className="justify-self-start"
        nativeButton={false}
        render={
          <Link
            to="/t/$tenantId/sessions/new"
            params={{ tenantId }}
            search={
              origin.kind === "Issue"
                ? { ...start, source: ["issue"], issue: [String(origin.issueNumber)], prompt: [] }
                : { ...start, source: ["prompt"], issue: [], prompt: prompt === undefined ? [] : [prompt] }
            }
          />
        }
      >
        Start it again
      </Button>
    </>
  );
};

const BoxNumber = ({ mib }: { mib: number }) => <span className="text-sm text-foreground">{formatMib(mib)}</span>;

const useMemoryNavigation = () => {
  const navigate = useNavigate();
  return {
    openForm: () =>
      void navigate({ to: ".", search: (current) => ({ ...current, panel: ["details"] }), hash: MEMORY_HASH }),
    askToStop: () => void navigate({ to: ".", search: (current) => current, hash: "stop" }),
  };
};

const NextBoxNote = ({ running, onStop }: { running: boolean; onStop: () => void }) => (
  <>
    <Nothing>
      The change starts with the next box. The session gets one after it rests for a while, or at once when you stop it
      and send a prompt.
    </Nothing>
    {!running && (
      <Button variant="secondary" className="justify-self-start" onClick={onStop}>
        Stop the session
      </Button>
    )}
  </>
);

const Boxes = ({ api, view }: { api: MemoryApi; view: SessionView }) => {
  const dialog = useHashDialog();
  const { openForm, askToStop } = useMemoryNavigation();
  const { session } = view;
  const now = boxNowOf(view);
  const next = nextBoxOf(session);
  return (
    <>
      <Rows>
        {now !== undefined && <Row title="This box" aside={<BoxNumber mib={now} />} />}
        {dialog.isOpen(MEMORY_HASH) ? (
          <NextBoxForm api={api} view={view} onClose={dialog.close} />
        ) : (
          <Row
            title="Next box"
            aside={
              <span className="flex items-center gap-3">
                <BoxNumber mib={next} />
                <Button size="sm" variant="secondary" aria-label="Change the memory of the next box" onClick={openForm}>
                  Change
                </Button>
              </span>
            }
          />
        )}
      </Rows>
      {now !== undefined && now !== next && <NextBoxNote running={session.state === "Running"} onStop={askToStop} />}
    </>
  );
};

const TurnsMemory = ({ turns }: { turns: readonly TurnSummary[] }) => {
  const rows = turns.flatMap((turn, newer) => {
    const memory = memoryOf(turn);
    return memory === undefined ? [] : [{ turn, memory, title: `Turn ${turns.length - newer}` }];
  });
  if (rows.length === 0) return null;
  return (
    <>
      <div className="pt-1 text-sm">
        <h4 className="font-medium">Most memory each turn used</h4>
        <p className="text-xs text-faint">{HEADROOM}</p>
      </div>
      <Rows>
        {rows.map((row) => (
          <TurnMemoryRow key={row.turn.turnId} {...row} />
        ))}
      </Rows>
    </>
  );
};

export const MemorySection = ({ api, view }: { api: MemoryApi; view: SessionView }) => {
  const { session, turns } = view;
  return (
    <ReadSection title="Memory" description="What each box of this session reserves on its host.">
      {session.state === "Queued" && <QueuedMemory session={session} />}
      {session.state !== "Queued" && takesPrompts(session) && <Boxes api={api} view={view} />}
      <TurnsMemory turns={turns.items} />
    </ReadSection>
  );
};

const RanOut = ({ session, reservedMib }: { session: MemorySession; reservedMib: number }) => {
  const { tenantId, sessionId, lastTurnId } = session;
  const { openForm, askToStop } = useMemoryNavigation();
  const { scrollToEnd } = useMessageScroller();
  const retry = useSendTurn(tenantId, sessionId, scrollToEnd);
  const prompt = useTurn(tenantId, lastTurnId).data?.prompt;
  const next = nextBoxOf(session);
  const boxIsUp = BOX_IS_UP.has(session.state);
  const step = () => {
    if (next <= reservedMib)
      return {
        text: `Its box had ${formatMib(reservedMib)}. Give the next box more, or send lighter work.`,
        button: (
          <Button size="sm" variant="secondary" onClick={openForm}>
            Change the memory
          </Button>
        ),
      };
    if (boxIsUp)
      return {
        text: `The next box gets ${formatMib(next)}. This one still has ${formatMib(reservedMib)}, so stop the session before you try again.`,
        button: (
          <Button size="sm" variant="secondary" onClick={askToStop}>
            Stop the session
          </Button>
        ),
      };
    return {
      text: `The next box gets ${formatMib(next)}. Try the same prompt again.`,
      button: (
        <Button
          size="sm"
          variant="secondary"
          disabled={retry.isPending || prompt === undefined}
          onClick={() => prompt !== undefined && retry.mutate(() => prompt)}
        >
          <RotateCwIcon aria-hidden /> Try again
        </Button>
      ),
    };
  };
  const { text, button } = step();
  return (
    <>
      <Alert variant="destructive">
        <AlertTitle>The last turn ran out of memory</AlertTitle>
        <AlertDescription className="text-pretty text-foreground!">{text}</AlertDescription>
        <div className="mt-2">{button}</div>
      </Alert>
      {retry.isError && <ProblemBlock error={retry.error} />}
    </>
  );
};

export const ranOutAlert = (session: MemorySession) => {
  const { lastTurn } = session;
  const reservedMib = memoryOf(lastTurn)?.reservedMib;
  if (!ranOut(lastTurn) || session.state === "Archived" || reservedMib === undefined) return null;
  return <RanOut session={session} reservedMib={reservedMib} />;
};
