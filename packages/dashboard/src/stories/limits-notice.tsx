import { Link } from "@tanstack/react-router";
import { ChevronDownIcon, ChevronRightIcon, GaugeIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { TEXT_LINK } from "../components/crew-work";
import { Button } from "../components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "../components/ui/sheet";
import { useClock } from "../context";
import { relativeTime } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { cn } from "../lib";
import { TENANT_ID } from "./harness";
import {
  CALL_NAMES,
  type LimitClient,
  type LimitSignal,
  type LimitUse,
  NAMES,
  type RateSignal,
  type UsageLimit,
} from "./limits-fixtures";

const ACTION_LINK = `text-sm ${TEXT_LINK}`;
const DAY = 24 * 60 * 60_000;

export const WARNINGS_HASH = "soft-limit-warnings";

const RATE_NOUNS: Record<RateSignal["limit"], string> = {
  Writes: "writes",
  Reads: "reads",
  WebhookDeliveries: "webhook deliveries",
  HostFrames: "host messages",
};

const COUNT_NOUNS: Record<RateSignal["limit"], string> = {
  Writes: "writes",
  Reads: "reads",
  WebhookDeliveries: "deliveries",
  HostFrames: "messages",
};

const MEASURE_NOUNS: Record<UsageLimit["measure"], string> = {
  Requests: "requests",
  RowsWritten: "rows written",
  RowsRead: "rows read",
};

export const count = (value: number): string => value.toLocaleString("en-US");

export const capitalised = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const nameOf = (id: string): string => {
  const name = NAMES[id];
  if (name === undefined) throw new Error(`${id} has no name; add it to NAMES.`);
  return name;
};

const clientName = (client: LimitClient): string => {
  switch (client.kind) {
    case "Session":
      return `session ${nameOf(client.sessionId)}`;
    case "Host":
      return `host ${nameOf(client.hostId)}`;
    case "Device":
      return client.name === undefined ? "a CLI" : `the CLI on ${client.name}`;
    case "SignIn":
      return client.name ?? "a signed-in client";
    case "Webhook":
      return client.source;
  }
};

const ClientLink = ({ client }: { client: LimitClient }) => {
  if (client.kind === "Session") {
    return (
      <Link
        to="/t/$tenantId/sessions/$sessionId"
        params={{ tenantId: TENANT_ID, sessionId: client.sessionId }}
        className={ACTION_LINK}
      >
        Open session
      </Link>
    );
  }
  if (client.kind === "Host") {
    return (
      <Link
        to="/t/$tenantId/hosts/$hostId"
        params={{ tenantId: TENANT_ID, hostId: client.hostId }}
        className={ACTION_LINK}
      >
        Open host
      </Link>
    );
  }
  return null;
};

const span = (signal: RateSignal): string => {
  const seconds = Math.max(1, Math.round((signal.createdAt - signal.since) / 1000));
  if (seconds === 1) return "1 second";
  if (seconds < 120) return `${seconds} seconds`;
  return `${Math.round(seconds / 60)} minutes`;
};

const nounOf = (signal: LimitSignal): string =>
  signal.event === "UsageNearLimit" ? MEASURE_NOUNS[signal.measure] : RATE_NOUNS[signal.limit];

const amount = (signal: LimitSignal): string =>
  signal.event === "UsageNearLimit"
    ? `${count(signal.used)} ${MEASURE_NOUNS[signal.measure]} in one ${signal.window.toLowerCase()}`
    : `${count(signal.used)} ${COUNT_NOUNS[signal.limit]} in ${span(signal)}`;

const softLimit = (signal: LimitSignal): string => {
  if (signal.event === "UsageNearLimit") {
    const window = `per ${signal.window.toLowerCase()}`;
    const hard = `Hard limit: ${count(signal.limit)} ${window}.`;
    return signal.soft === undefined ? hard : `Soft limit: ${count(signal.soft)} ${window}. ${hard}`;
  }
  const atOnce = signal.softBurst === undefined ? "" : `, ${count(signal.softBurst)} at once`;
  return `Soft limit: ${count(signal.softPerMinute)} per minute${atOnce}.`;
};

const ownClient = (signal: LimitSignal): LimitClient | undefined =>
  signal.event === "SoftLimitPassed" && signal.scope === "Client" ? signal.most?.client : undefined;

const whoOf = (signal: LimitSignal): string => {
  const client = ownClient(signal);
  return client === undefined ? "this tenant" : clientName(client);
};

const callName = (call: string): string => CALL_NAMES[call] ?? call;

const Calls = ({ calls }: { calls: LimitUse["calls"] }) => (
  <table className="mt-2 w-full text-sm text-foreground">
    <thead>
      <tr className="text-xs text-muted-foreground">
        <th className="pb-1 text-left font-medium">Call</th>
        <th className="pb-1 text-right font-medium">Times</th>
      </tr>
    </thead>
    <tbody>
      {calls.map(({ call, used }) => (
        <tr key={call} className="border-t align-baseline">
          <td className="py-1.5 pr-3">
            {callName(call)}
            <span className="block font-mono text-xs wrap-anywhere text-muted-foreground">{call}</span>
          </td>
          <td className="py-1.5 text-right font-semibold tabular-nums">{count(used)}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

const Contributor = ({
  signal,
  most,
  initiallyOpen,
}: {
  signal: RateSignal;
  most: LimitUse;
  initiallyOpen: boolean;
}) => {
  const callsId = useId();
  const [open, setOpen] = useState(initiallyOpen);
  const top = most.calls[0];
  const mostly = open || top === undefined ? null : `mostly ${callName(top.call)}, ${count(top.used)} times`;
  return (
    <>
      {signal.scope === "Tenant" ? (
        <p className="text-foreground">
          {capitalised(clientName(most.client))} sent {count(most.used)} of {count(signal.used)} {nounOf(signal)}
          {mostly !== null && `, ${mostly}`}.
        </p>
      ) : (
        mostly !== null && <p>{capitalised(mostly)}.</p>
      )}
      <div className="mt-1 flex flex-wrap items-center gap-x-3">
        <Button
          variant="secondary"
          size="sm"
          aria-expanded={open}
          aria-controls={callsId}
          onClick={() => setOpen((current) => !current)}
        >
          {open ? "Hide calls" : "Show calls"}
          <ChevronDownIcon aria-hidden className={cn("transition-transform", open && "rotate-180")} />
        </Button>
        <ClientLink client={most.client} />
      </div>
      <div id={callsId}>{open && <Calls calls={most.calls} />}</div>
    </>
  );
};

const NobodyNamed = ({ signal }: { signal: LimitSignal }) => (
  <p>
    {signal.event === "UsageNearLimit"
      ? "Everything in this tenant counts, and so does Tumpel's own work for it."
      : `No signed-in client sent these ${nounOf(signal)}.`}
  </p>
);

const Signals = ({ signals, open }: { signals: LimitSignal[]; open: boolean }) => {
  const now = useClock();
  return (
    <ul className="grid divide-y rounded-lg border px-3">
      {signals.map((signal) => (
        <li key={signal.eventId} className="grid gap-0.5 py-3 text-sm text-muted-foreground">
          <h4 className="font-medium wrap-anywhere text-foreground">
            {capitalised(whoOf(signal))} passed its soft limit for {nounOf(signal)}
          </h4>
          <p>
            <span className="text-foreground">{amount(signal)}</span>, {relativeTime(signal.createdAt, now())}
          </p>
          <p>{softLimit(signal)}</p>
          {signal.event === "SoftLimitPassed" && signal.most !== undefined ? (
            <Contributor signal={signal} most={signal.most} initiallyOpen={open} />
          ) : (
            <NobodyNamed signal={signal} />
          )}
        </li>
      ))}
    </ul>
  );
};

const moreWarnings = (others: number): string => `${others} more soft-limit ${others === 1 ? "warning" : "warnings"}`;

const WarningsSheet = ({ signals: [newest, ...older] }: { signals: LimitSignal[] }) => {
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
        {newest !== undefined && <Signals signals={[newest]} open />}
        {older.length > 0 && (
          <section className="grid gap-2">
            <h3 className="font-semibold">{moreWarnings(older.length)}</h3>
            <Signals signals={older} open={false} />
          </section>
        )}
      </SheetContent>
    </Sheet>
  );
};

export const LimitNotice = ({ signals }: { signals: LimitSignal[] }) => {
  const now = useClock();
  const newest = signals[0];
  const others = signals.length - 1;
  return (
    <div role="status">
      {newest !== undefined && now() - newest.createdAt < DAY && (
        <Link
          to="/t/$tenantId/overview"
          params={{ tenantId: TENANT_ID }}
          hash={WARNINGS_HASH}
          className="-my-2 flex h-11 max-w-[calc(100vw-8.5rem)] items-center gap-2 rounded-lg border bg-card px-2.5 hover:bg-accent xl:max-w-3xl"
        >
          <GaugeIcon className="size-4 shrink-0 text-warning max-[380px]:hidden" aria-hidden />
          <span className="grid min-w-0 text-xs/4.5 text-muted-foreground">
            <span className="truncate text-[13px] font-medium text-foreground">
              {amount(newest)}
              <span className="max-xl:hidden"> from {whoOf(newest)}</span>
            </span>
            <span className="truncate xl:hidden">Soft limit passed, none refused</span>
            <span className="truncate max-xl:hidden">
              {softLimit(newest)} This warning refused no requests.{others > 0 && ` ${moreWarnings(others)}.`}
            </span>
          </span>
          <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground max-xl:hidden" aria-hidden />
        </Link>
      )}
      <WarningsSheet signals={signals} />
    </div>
  );
};

const SHOWN = 3;

export const SignalList = ({ signals }: { signals: LimitSignal[] }) => {
  const [all, setAll] = useState(false);
  if (signals.length === 0) {
    return <p className="text-sm text-muted-foreground">No recent soft-limit warnings.</p>;
  }
  return (
    <div className="grid gap-2">
      <p className="text-sm text-muted-foreground">
        From the last 7 days, newest first. Each count ends the moment the limit was passed.
      </p>
      <Signals signals={all ? signals : signals.slice(0, SHOWN)} open={false} />
      {!all && signals.length > SHOWN && (
        <Button variant="outline" size="sm" className="justify-self-start" onClick={() => setAll(true)}>
          Show all {signals.length}
        </Button>
      )}
    </div>
  );
};
