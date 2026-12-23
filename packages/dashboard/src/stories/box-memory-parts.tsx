import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { CircleAlertIcon, RotateCwIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { z } from "zod";
import type { PersonaSummary, SessionView, TurnSummary } from "../api/port";
import { Field } from "../components/field";
import { Nothing, Row, Rows } from "../components/panel-rows";
import { ProblemBlock } from "../components/problem-block";
import { ReadSection } from "../components/read-section";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { useMessageScroller } from "../components/ui/message-scroller";
import { formatMib, takesPrompts, wholeNumberOf } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { cn } from "../lib";
import { useTurn, useTurns } from "../queries";
import { useSendTurn } from "../screens/session-composer";
import { sessionListKey } from "../session-list";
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
const FULL = 0.95;
const NEWEST_TURNS = 5;
const MEMORY_HASH = "memory";

export const HEADROOM =
  "Give a box more than this. The number leaves out cached files, and work slows down without room for them.";

const number = (mib: number): string => formatMib(mib).replace(/\s*MiB$/, "");

export const usedOf = (usedMib: number, reservedMib: number): string =>
  `${number(usedMib)} of ${formatMib(reservedMib)}`;

export type Level = "Fine" | "LittleRoom" | "Full" | "RanOut" | "AtTheLimit" | "MoreThanReserved";

export const levelOf = (usedMib: number, reservedMib: number): "Fine" | "LittleRoom" | "Full" => {
  if (usedMib >= reservedMib * FULL) return "Full";
  return usedMib >= reservedMib * LITTLE_ROOM ? "LittleRoom" : "Fine";
};

export const StartMemorySearchSchema = z.object({
  memory: z.array(z.string()).catch([]),
});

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
  onChange,
}: {
  persona: PersonaSummary | undefined;
  onChange: (boxMemoryMib: number) => void;
}) => {
  const id = useId();
  const navigate = useNavigate();
  const text = StartMemorySearchSchema.parse(useSearch({ strict: false })).memory[0] ?? "";
  const inherited = persona?.boxMemoryMib ?? DEFAULT_BOX_MIB;
  const typed = wholeNumberOf(text, BOX_MIB);
  const invalid = text !== "" && typed === null;
  onChange(typed ?? inherited);
  const keepInAddress = (value: string) => {
    const memory = value === "" ? [] : [value];
    void navigate({ to: ".", search: (current) => Object.assign({ ...current }, { memory }), replace: true });
  };
  return (
    <Field
      id={id}
      label="Memory in MiB (optional)"
      error={invalid ? RANGE : null}
      hint={`The box reserves this on its host. Leave empty for the ${formatMib(inherited)} of ${persona?.name ?? "the persona"}.`}
    >
      <MemoryInput id={id} text={text} invalid={invalid} placeholder={String(inherited)} onChange={keepInAddress} />
    </Field>
  );
};

const LEVELS: Record<Level, { bar: string; icon: string; label: string | null }> = {
  Fine: { bar: "bg-primary", icon: "", label: null },
  LittleRoom: { bar: "bg-warning", icon: "text-warning", label: "Little room left" },
  Full: {
    bar: "bg-destructive",
    icon: "text-destructive",
    label: "The box was full. A program may have been stopped.",
  },
  RanOut: { bar: "bg-destructive", icon: "text-destructive", label: "Ran out of memory" },
  AtTheLimit: { bar: "bg-destructive", icon: "text-destructive", label: "At the limit" },
  MoreThanReserved: { bar: "bg-warning", icon: "text-warning", label: "More than the persona reserves" },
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
      style={{
        width: `${LEVELS[level].bar === "bg-destructive" ? 100 : Math.min(100, (usedMib / reservedMib) * 100)}%`,
      }}
    />
  </span>
);

export const LevelLabel = ({ level }: { level: Level }) => {
  const { bar, icon, label } = LEVELS[level];
  if (label === null) return null;
  const Icon = bar === "bg-destructive" ? CircleAlertIcon : TriangleAlertIcon;
  return (
    <span className="inline-flex items-center gap-1 text-xs">
      <Icon className={cn("size-3.5 shrink-0", icon)} aria-hidden />
      {label}
    </span>
  );
};

const turnLevel = (turn: TurnSummary, usedMib: number, reservedMib: number): Level => {
  const level = levelOf(usedMib, reservedMib);
  const outOfMemory = turn.state === "Failed" && turn.reason === "HarnessOutOfMemory";
  return level === "Full" && outOfMemory ? "RanOut" : level;
};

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
  const level = turnLevel(turn, usedMib, reservedMib);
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

const boxToCome = (session: MemorySession): "first" | "next" => (session.state === "Queued" ? "first" : "next");

const nextBoxOf = (session: MemorySession): number => session.boxMemoryMib ?? DEFAULT_BOX_MIB;

const needOf = (turn: TurnSummary): { mib: number; hint: string }[] => {
  const { usedMib, reservedMib = 0 } = memoryOf(turn) ?? {};
  if (usedMib === undefined) return [];
  const level = turnLevel(turn, usedMib, reservedMib);
  if (level === "RanOut")
    return [
      { mib: reservedMib, hint: `A turn ran out at ${formatMib(reservedMib)}, so its work needs more than that.` },
    ];
  if (level === "Full")
    return [
      {
        mib: reservedMib,
        hint: `A turn filled its box of ${formatMib(reservedMib)}, so its work may need more than that.`,
      },
    ];
  return [{ mib: usedMib, hint: `The heaviest turn used ${formatMib(usedMib)}. A box needs more than that.` }];
};

const hintFor = (turns: readonly TurnSummary[]): string =>
  turns.flatMap(needOf).toSorted((left, right) => right.mib - left.mib)[0]?.hint ??
  `From ${MIN_BOX_MIB} to ${formatMib(MAX_BOX_MIB)}.`;

const showInMiddle = (row: HTMLLIElement | null) => row?.scrollIntoView({ block: "center" });

const ChangeForm = ({ api, view, onClose }: { api: MemoryApi; view: SessionView; onClose: () => void }) => {
  const id = useId();
  const queryClient = useQueryClient();
  const { session, turns } = view;
  const [text, setText] = useState(String(nextBoxOf(session)));
  const typed = wholeNumberOf(text, BOX_MIB);
  const save = useMutation({
    mutationFn: (boxMemoryMib: number) => api.patchSession(session.sessionId, { boxMemoryMib }),
    onSuccess: (changed) => {
      showChangedSession(queryClient, session.tenantId, changed);
      void queryClient.invalidateQueries({ queryKey: sessionListKey(session.tenantId) });
      onClose();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (typed !== null) save.mutate(typed);
  };
  return (
    <li ref={showInMiddle} className="py-3">
      <form className="grid gap-3" onSubmit={submit}>
        <Field
          id={id}
          label={`Memory of the ${boxToCome(session)} box in MiB`}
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

const BoxNumber = ({ mib }: { mib: number }) => <span className="text-sm text-foreground">{formatMib(mib)}</span>;

const useMemoryNavigation = () => {
  const navigate = useNavigate();
  return {
    openForm: () =>
      void navigate({ to: ".", search: (current) => ({ ...current, panel: ["details"] }), hash: MEMORY_HASH }),
    askToStop: () => void navigate({ to: ".", search: (current) => current, hash: "stop" }),
  };
};

const Boxes = ({ api, view }: { api: MemoryApi; view: SessionView }) => {
  const dialog = useHashDialog();
  const { openForm } = useMemoryNavigation();
  const { session } = view;
  const now = boxNowOf(view);
  const next = nextBoxOf(session);
  const toCome = boxToCome(session);
  const [askedForFirstBox, setAskedForFirstBox] = useState(false);
  const [formClosed, setFormClosed] = useState(false);
  const close = () => {
    setFormClosed(true);
    dialog.close();
  };
  const open = () => {
    setAskedForFirstBox(toCome === "first");
    openForm();
  };
  return (
    <>
      <Rows>
        {now === undefined && session.state === "Starting" && <Row title="This box" aside="Starting" />}
        {now !== undefined && <Row title="This box" aside={<BoxNumber mib={now} />} />}
        {dialog.isOpen(MEMORY_HASH) ? (
          <ChangeForm api={api} view={view} onClose={close} />
        ) : (
          <Row
            title={toCome === "first" ? "First box" : "Next box"}
            aside={
              <span className="flex items-center gap-3">
                <BoxNumber mib={next} />
                <Button
                  size="sm"
                  variant="secondary"
                  autoFocus={formClosed}
                  aria-label={`Change the memory of the ${toCome} box`}
                  onClick={open}
                >
                  Change
                </Button>
              </span>
            }
          />
        )}
      </Rows>
      {session.state === "Queued" && (
        <Nothing>
          This session waits for a host. With less memory it can find room sooner. A change keeps its prompts and its
          place in the queue.
        </Nothing>
      )}
      {now !== undefined && now !== next && (
        <Nothing>
          {askedForFirstBox &&
            `This session got its host just before your change, so this box keeps ${formatMib(now)}. `}
          The change starts with the next box. The session gets one after it rests for a while, or at once when you stop
          it and send a prompt.
        </Nothing>
      )}
    </>
  );
};

const TurnsMemory = ({ turns }: { turns: readonly TurnSummary[] }) => {
  const [all, setAll] = useState(false);
  const { turnId: openTurnId } = useParams({ strict: false });
  const rows = turns.flatMap((turn, newer) => {
    const memory = memoryOf(turn);
    return memory === undefined ? [] : [{ turn, memory, title: `Turn ${turns.length - newer}` }];
  });
  if (rows.length === 0) return null;
  const heaviest = rows.toSorted((left, right) => (right.memory.usedMib ?? 0) - (left.memory.usedMib ?? 0))[0];
  const shown = all
    ? rows
    : rows.filter((row, newer) => newer < NEWEST_TURNS || row === heaviest || row.turn.turnId === openTurnId);
  return (
    <>
      <div className="pt-1 text-sm">
        <h4 className="font-medium">Most memory each turn used</h4>
        <p className="text-xs text-faint">{HEADROOM}</p>
      </div>
      <Rows>
        {shown.map(({ title, ...row }) => (
          <TurnMemoryRow
            key={row.turn.turnId}
            {...row}
            title={[
              title,
              row.turn === heaviest?.turn && rows.length > NEWEST_TURNS && "heaviest",
              row.turn.turnId === openTurnId && "open now",
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        ))}
      </Rows>
      {shown.length < rows.length && (
        <Button size="sm" variant="secondary" className="justify-self-start" onClick={() => setAll(true)}>
          Show all {rows.length} turns
        </Button>
      )}
    </>
  );
};

export const MemorySection = ({ api, view }: { api: MemoryApi; view: SessionView }) => {
  const { session } = view;
  const turns = useTurns(session.tenantId, view).data ?? view.turns.items;
  return (
    <ReadSection title="Memory" description="What each box of this session reserves on its host.">
      {takesPrompts(session) && <Boxes api={api} view={view} />}
      <TurnsMemory turns={turns} />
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
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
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
    if (session.state === "Stopping")
      return {
        text: `The session is stopping. You can try again when it has stopped. The next box gets ${formatMib(next)}.`,
        button: null,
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
      <Alert variant="destructive" className="has-data-[slot=alert-action]:pr-12">
        <AlertTitle>The last turn ran out of memory</AlertTitle>
        <AlertDescription className="text-pretty text-foreground!">{text}</AlertDescription>
        {button !== null && <div className="mt-2">{button}</div>}
        <AlertAction>
          <Button size="icon-sm" variant="ghost" aria-label="Dismiss" onClick={() => setDismissed(true)}>
            <XIcon />
          </Button>
        </AlertAction>
      </Alert>
      {retry.isError && <ProblemBlock error={retry.error} />}
    </>
  );
};

export const ranOutAlert = (session: MemorySession) => {
  const { lastTurn } = session;
  const { usedMib, reservedMib = 0 } = memoryOf(lastTurn) ?? {};
  if (usedMib === undefined || session.state === "Archived") return null;
  if (turnLevel(lastTurn, usedMib, reservedMib) !== "RanOut") return null;
  return <RanOut key={lastTurn.turnId} session={session} reservedMib={reservedMib} />;
};
