import { Link } from "@tanstack/react-router";
import { ChevronDownIcon, ChevronRightIcon, GaugeIcon } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { problemCode } from "../api/port";
import { TEXT_LINK } from "../components/references";
import { Button } from "../components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "../components/ui/sheet";
import { useClock } from "../context";
import { hostName, relativeTime } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { cn } from "../lib";
import {
  amountOf,
  CALL_NAMES,
  clientOf,
  count,
  type KnownSignal,
  type LimitClient,
  type LimitUse,
  nounOf,
  type RateSignal,
  softLimitOf,
  type WakeSignal,
} from "../limits";
import { useSessionName, useSharedHosts } from "../queries";

const ACTION_LINK = `text-sm ${TEXT_LINK}`;
const DAY = 24 * 60 * 60_000;
const WARNINGS_HASH = "soft-limit-warnings";
const SHOWN = 3;

const SessionName = ({ tenantId, sessionId }: { tenantId: string; sessionId: string }) => {
  const name = useSessionName(tenantId, sessionId);
  if (problemCode(name.error) === "NotFound") return "a deleted session";
  return name.data === undefined ? "a session" : `session ${name.data}`;
};

const HostName = ({ tenantId, hostId }: { tenantId: string; hostId: string }) =>
  `host ${hostName(useSharedHosts(tenantId, hostId).data ?? [], hostId)}`;

const ClientName = ({ tenantId, client }: { tenantId: string; client: LimitClient | undefined }) => {
  switch (client?.kind) {
    case undefined:
      return "this tenant";
    case "Session":
      return <SessionName tenantId={tenantId} sessionId={client.sessionId} />;
    case "Host":
      return <HostName tenantId={tenantId} hostId={client.hostId} />;
    case "Device":
      return client.name === undefined ? "a CLI" : `the CLI on ${client.name}`;
    case "SignIn":
      return client.name ?? "a signed-in client";
    case "Webhook":
      return client.source;
    case "Unrecognised":
      return "a client";
  }
};

const OpenSession = ({ tenantId, sessionId }: { tenantId: string; sessionId: string }) => (
  <Link
    to="/t/$tenantId/sessions/$sessionId"
    params={{ tenantId, sessionId }}
    className={cn(ACTION_LINK, "justify-self-start")}
  >
    Open session
  </Link>
);

const ClientLink = ({ tenantId, client }: { tenantId: string; client: LimitClient }) => {
  if (client.kind === "Session") return <OpenSession tenantId={tenantId} sessionId={client.sessionId} />;
  if (client.kind !== "Host") return null;
  return (
    <Link to="/t/$tenantId/hosts/$hostId" params={{ tenantId, hostId: client.hostId }} className={ACTION_LINK}>
      Open host
    </Link>
  );
};

const callName = (call: string): string => CALL_NAMES[call] ?? call;

const Counted = ({
  what,
  times,
  rows,
}: {
  what: string;
  times: string;
  rows: { key: string; label: ReactNode; used: number }[];
}) => (
  <table className="mt-2 w-full text-sm text-foreground">
    <thead>
      <tr className="text-xs text-muted-foreground">
        <th className="pb-1 text-left font-medium">{what}</th>
        <th className="pb-1 text-right font-medium">{times}</th>
      </tr>
    </thead>
    <tbody>
      {rows.map(({ key, label, used }) => (
        <tr key={key} className="border-t align-baseline">
          <td className="py-1.5 pr-3 wrap-anywhere">{label}</td>
          <td className="py-1.5 text-right font-semibold tabular-nums">{count(used)}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

const CallLabel = ({ call }: { call: string }) => (
  <>
    {CALL_NAMES[call]}
    <span className="block font-mono text-xs text-muted-foreground">{call}</span>
  </>
);

const Expandable = ({
  noun,
  open,
  onToggle,
  link,
  children,
}: {
  noun: string;
  open: boolean;
  onToggle: () => void;
  link: ReactNode;
  children: ReactNode;
}) => {
  const id = useId();
  return (
    <>
      <div className="mt-1 flex flex-wrap items-center gap-x-3">
        <Button variant="secondary" size="sm" aria-expanded={open} aria-controls={id} onClick={onToggle}>
          {open ? "Hide" : "Show"} {noun}
          <ChevronDownIcon aria-hidden className={cn("transition-transform", open && "rotate-180")} />
        </Button>
        {link}
      </div>
      <div id={id}>{open && children}</div>
    </>
  );
};

const Contributor = ({
  tenantId,
  signal,
  most,
  initiallyOpen,
}: {
  tenantId: string;
  signal: RateSignal;
  most: LimitUse;
  initiallyOpen: boolean;
}) => {
  const [open, setOpen] = useState(initiallyOpen);
  const top = most.calls[0];
  const mostly = open || top === undefined ? null : `mostly ${callName(top.call)}, ${count(top.used)} times`;
  return (
    <>
      {signal.scope === "Tenant" ? (
        <p className="text-foreground first-letter:uppercase">
          <ClientName tenantId={tenantId} client={most.client} /> sent {count(most.used)} of {count(signal.used)}{" "}
          {nounOf(signal)}
          {mostly !== null && `, ${mostly}`}.
        </p>
      ) : (
        mostly !== null && <p className="first-letter:uppercase">{mostly}.</p>
      )}
      <Expandable
        noun="calls"
        open={open}
        onToggle={() => setOpen(!open)}
        link={<ClientLink tenantId={tenantId} client={most.client} />}
      >
        <Counted
          what="Call"
          times="Times"
          rows={most.calls.map(({ call, used }) => ({ key: call, label: <CallLabel call={call} />, used }))}
        />
      </Expandable>
    </>
  );
};

const Holders = ({
  tenantId,
  signal: { scope, sessionId, used, holders },
  initiallyOpen,
}: {
  tenantId: string;
  signal: WakeSignal;
  initiallyOpen: boolean;
}) => {
  const [open, setOpen] = useState(initiallyOpen);
  const top = holders[0];
  if (scope === "Session" || top === undefined) return <OpenSession tenantId={tenantId} sessionId={sessionId} />;
  return (
    <>
      {!open && (
        <p className="text-foreground first-letter:uppercase">
          <SessionName tenantId={tenantId} sessionId={top.sessionId} /> holds {count(top.used)} of {count(used)}.
        </p>
      )}
      <Expandable noun="sessions" open={open} onToggle={() => setOpen(!open)} link={null}>
        <Counted
          what="Sessions that hold most"
          times="Triggers"
          rows={holders.map((holder) => ({
            key: holder.sessionId,
            label: (
              <Link
                to="/t/$tenantId/sessions/$sessionId"
                params={{ tenantId, sessionId: holder.sessionId }}
                className={cn(TEXT_LINK, "inline-block first-letter:uppercase")}
              >
                <SessionName tenantId={tenantId} sessionId={holder.sessionId} />
              </Link>
            ),
            used: holder.used,
          }))}
        />
      </Expandable>
    </>
  );
};

const Cause = ({ tenantId, signal, open }: { tenantId: string; signal: KnownSignal; open: boolean }) => {
  if (signal.event === "WakeTriggersNearLimit")
    return <Holders tenantId={tenantId} signal={signal} initiallyOpen={open} />;
  if (signal.event === "UsageNearLimit")
    return <p>Everything in this tenant counts, and so does Tumpel's own work for it.</p>;
  if (signal.most === undefined) return <p>No signed-in client sent these {nounOf(signal)}.</p>;
  return <Contributor tenantId={tenantId} signal={signal} most={signal.most} initiallyOpen={open} />;
};

const Signals = ({ tenantId, signals, open }: { tenantId: string; signals: KnownSignal[]; open: boolean }) => {
  const now = useClock();
  return (
    <ul className="grid divide-y rounded-lg border px-3">
      {signals.map((signal) => (
        <li key={signal.eventId} className="grid gap-0.5 py-3 text-sm text-muted-foreground">
          <h4 className="font-medium wrap-anywhere text-foreground first-letter:uppercase">
            <ClientName tenantId={tenantId} client={clientOf(signal)} /> passed its soft limit for {nounOf(signal)}
          </h4>
          <p>
            <span className="text-foreground">{amountOf(signal)}</span>, {relativeTime(signal.createdAt, now())}
          </p>
          <p>{softLimitOf(signal)}</p>
          <Cause tenantId={tenantId} signal={signal} open={open} />
        </li>
      ))}
    </ul>
  );
};

const moreWarnings = (others: number): string => `${others} more soft-limit ${others === 1 ? "warning" : "warnings"}`;

const WarningsSheet = ({ tenantId, signals: [newest, ...older] }: { tenantId: string; signals: KnownSignal[] }) => {
  const sheet = useHashDialog();
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <Sheet open={sheet.isOpen(WARNINGS_HASH)} onOpenChange={(next) => !next && sheet.close()}>
      <SheetContent className="overflow-y-auto sm:max-w-md" initialFocus={heading}>
        <SheetHeader className="pr-10">
          <SheetTitle ref={heading} tabIndex={-1} className="text-[17px] font-semibold outline-none">
            Soft-limit warnings
          </SheetTitle>
          <SheetDescription>
            From the last 7 days, newest first. A warning refuses no requests. Each count ends the moment the limit was
            passed.
          </SheetDescription>
        </SheetHeader>
        {newest !== undefined && <Signals key={newest.eventId} tenantId={tenantId} signals={[newest]} open />}
        {older.length > 0 && (
          <section className="grid gap-2">
            <h3 className="font-semibold">{moreWarnings(older.length)}</h3>
            <Signals tenantId={tenantId} signals={older} open={false} />
          </section>
        )}
      </SheetContent>
    </Sheet>
  );
};

export const LimitNotice = ({ tenantId, signals }: { tenantId: string; signals: KnownSignal[] }) => {
  const now = useClock();
  const newest = signals[0];
  const others = signals.length - 1;
  return (
    <div role="status">
      {newest !== undefined && now() - newest.createdAt < DAY && (
        <Link
          to="."
          search={(search) => search}
          hash={WARNINGS_HASH}
          className="-my-2 flex h-11 max-w-[calc(100vw-8.5rem)] items-center gap-2 rounded-lg border bg-card px-2.5 hover:bg-accent xl:max-w-3xl"
        >
          <GaugeIcon className="size-4 shrink-0 text-warning max-[380px]:hidden" aria-hidden />
          <span className="grid min-w-0 text-xs/4.5 text-muted-foreground">
            <span className="truncate text-[13px] font-medium text-foreground">
              {amountOf(newest)}
              <span className="max-xl:hidden">
                {newest.event === "WakeTriggersNearLimit" ? " in " : " from "}
                <ClientName tenantId={tenantId} client={clientOf(newest)} />
              </span>
            </span>
            <span className="truncate xl:hidden">Soft limit passed, none refused</span>
            <span className="truncate max-xl:hidden">
              {softLimitOf(newest)} This warning refused no requests.{others > 0 && ` ${moreWarnings(others)}.`}
            </span>
          </span>
          <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground max-xl:hidden" aria-hidden />
        </Link>
      )}
      <WarningsSheet tenantId={tenantId} signals={signals} />
    </div>
  );
};

export const WarningList = ({ tenantId, signals }: { tenantId: string; signals: KnownSignal[] }) => {
  const [all, setAll] = useState(false);
  if (signals.length === 0) {
    return <p className="text-sm text-muted-foreground">No recent soft-limit warnings.</p>;
  }
  return (
    <div className="grid gap-2">
      <p className="text-sm text-muted-foreground">
        From the last 7 days, newest first. Each count ends the moment the limit was passed.
      </p>
      <Signals tenantId={tenantId} signals={all ? signals : signals.slice(0, SHOWN)} open={false} />
      {!all && signals.length > SHOWN && (
        <Button variant="outline" size="sm" className="justify-self-start" onClick={() => setAll(true)}>
          Show all {signals.length}
        </Button>
      )}
    </div>
  );
};
