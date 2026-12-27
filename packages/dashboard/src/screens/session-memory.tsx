import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { XIcon } from "lucide-react";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import type { SessionSummary, SessionView, TurnSummary } from "../api/port";
import { BOX_MEMORY_RULE, boxIsUp, boxNowMib, memoryHint, turnLevel, typedBoxMib } from "../box-memory";
import { MemoryBar, MemoryInput, MemoryLevelLabel } from "../components/box-memory";
import { Field } from "../components/field";
import { Nothing, Row, Rows } from "../components/panel-rows";
import { ProblemBlock } from "../components/problem-block";
import { ReadSection } from "../components/read-section";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { useTenantApi } from "../context";
import { formatMib, takesPrompts } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { sessionListKey } from "../session-list";
import { sessionViewKey, showChangedSession } from "../session-view";
import { TryAgain, useRetryTurn } from "./session-composer";

const NEWEST_TURNS = 5;
const MEMORY_HASH = "memory";

type TurnBoxMemory = NonNullable<TurnSummary["boxMemory"]>;

const usedOf = ({ usedMib, reservedMib }: Required<TurnBoxMemory>): string =>
  `${formatMib(usedMib).replace(/\s*MiB$/, "")} of ${formatMib(reservedMib)}`;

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
    <Row title={title} aside={usedOf({ usedMib, reservedMib })}>
      <MemoryBar usedMib={usedMib} reservedMib={reservedMib} level={level} />
      <MemoryLevelLabel level={level} />
    </Row>
  );
};

const boxToCome = ({ state }: SessionSummary): "first" | "next" => (state === "Queued" ? "first" : "next");

const showInMiddle = (row: HTMLLIElement | null) => row?.scrollIntoView({ block: "center" });

const ChangeForm = ({ view, onClose }: { view: SessionView; onClose: () => void }) => {
  const id = useId();
  const { session, turns } = view;
  const { tenantId, sessionId } = session;
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const [text, setText] = useState(String(session.boxMemoryMib));
  const typed = typedBoxMib(text);
  const save = useMutation({
    mutationFn: (boxMemoryMib: number) => api.patchSession(sessionId, { boxMemoryMib }),
    onSuccess: (changed) => {
      showChangedSession(queryClient, tenantId, changed);
      void queryClient.invalidateQueries({ queryKey: sessionViewKey(tenantId, sessionId), exact: true });
      void queryClient.invalidateQueries({ queryKey: sessionListKey(tenantId) });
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
          error={typed === null ? BOX_MEMORY_RULE : null}
          hint={memoryHint(turns.items)}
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

const Boxes = ({ view }: { view: SessionView }) => {
  const dialog = useHashDialog();
  const { openForm } = useMemoryNavigation();
  const { session } = view;
  const now = boxNowMib(view);
  const next = session.boxMemoryMib;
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
          <ChangeForm view={view} onClose={close} />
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

export const TurnsMemory = ({ turns }: { turns: readonly TurnSummary[] }) => {
  const [all, setAll] = useState(false);
  const { turnId: openTurnId } = useParams({ strict: false });
  const rows = turns.flatMap((turn, newer) =>
    turn.boxMemory === undefined ? [] : [{ turn, memory: turn.boxMemory, title: `Turn ${turns.length - newer}` }],
  );
  if (rows.length === 0) return null;
  const heaviest = rows
    .filter(({ memory }) => memory.usedMib !== undefined)
    .toSorted((left, right) => (right.memory.usedMib ?? 0) - (left.memory.usedMib ?? 0))[0];
  const shown = all
    ? rows
    : rows.filter((row, newer) => newer < NEWEST_TURNS || row === heaviest || row.turn.turnId === openTurnId);
  return (
    <>
      <div className="pt-1 text-sm">
        <h4 className="font-medium">Most memory each turn used</h4>
        <p className="text-xs text-faint">
          Give a box more than this. The number leaves out cached files, and work slows down without room for them.
        </p>
      </div>
      <Rows>
        {shown.map((row) => (
          <TurnMemoryRow
            key={row.turn.turnId}
            turn={row.turn}
            memory={row.memory}
            title={[
              row.title,
              row === heaviest && rows.length > NEWEST_TURNS && "heaviest",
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

export const MemorySection = ({ view, children }: { view: SessionView; children: ReactNode }) => {
  const open = takesPrompts(view.session);
  if (!open && view.turns.items.every(({ boxMemory }) => boxMemory === undefined)) return null;
  return (
    <ReadSection title="Memory" description="What each box of this session reserves on its host.">
      {open && <Boxes view={view} />}
      {children}
    </ReadSection>
  );
};

export const RanOutOfMemory = ({
  session,
  reservedMib,
  onDismiss,
}: {
  session: SessionSummary;
  reservedMib: number;
  onDismiss: () => void;
}) => {
  const { openForm, askToStop } = useMemoryNavigation();
  const retry = useRetryTurn(session);
  const next = formatMib(session.boxMemoryMib);
  const step = () => {
    if (session.boxMemoryMib <= reservedMib)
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
        text: `The session is stopping. You can try again when it has stopped. The next box gets ${next}.`,
        button: null,
      };
    if (boxIsUp(session))
      return {
        text: `The next box gets ${next}. This one still has ${formatMib(reservedMib)}, so stop the session before you try again.`,
        button: (
          <Button size="sm" variant="secondary" onClick={askToStop}>
            Stop the session
          </Button>
        ),
      };
    return { text: `The next box gets ${next}. Try the same prompt again.`, button: <TryAgain retry={retry} /> };
  };
  const { text, button } = step();
  return (
    <>
      <Alert variant="destructive" className="has-data-[slot=alert-action]:pr-12">
        <AlertTitle>The last turn ran out of memory</AlertTitle>
        <AlertDescription className="text-pretty text-foreground!">{text}</AlertDescription>
        {button !== null && <div className="mt-2">{button}</div>}
        <AlertAction>
          <Button size="icon-sm" variant="ghost" aria-label="Dismiss" onClick={onDismiss}>
            <XIcon />
          </Button>
        </AlertAction>
      </Alert>
      {retry.isError && <ProblemBlock error={retry.error} />}
    </>
  );
};
