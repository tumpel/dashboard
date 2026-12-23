import { Link } from "@tanstack/react-router";
import { ChevronDownIcon, GaugeIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { TEXT_LINK } from "../components/crew-work";
import { Alert, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { useClock } from "../context";
import { relativeTime } from "../fleet";
import { cn } from "../lib";
import { TENANT_ID } from "./harness";
import {
  CLIENT_NAMES,
  type LimitClient,
  type LimitedCall,
  type LimitSignal,
  type RateKey,
  type RateSignal,
  type UsageLimit,
} from "./limits-fixtures";

const ACTION_LINK = `text-sm no-underline! ${TEXT_LINK}`;
const DAY = 24 * 60 * 60_000;

export const RATE_NOUNS: Record<RateKey, string> = {
  writes: "writes",
  reads: "reads",
  webhookDeliveries: "webhook deliveries",
  hostFrames: "host messages",
};

export const MEASURE_NOUNS: Record<UsageLimit["measure"], string> = {
  Requests: "requests",
  RowsWritten: "rows written",
  RowsRead: "rows read",
};

export const count = (value: number): string => value.toLocaleString("en-US");

const nameOf = (id: string): string => {
  const name = CLIENT_NAMES[id];
  if (name === undefined) throw new Error(`Client ${id} has no name; add it to CLIENT_NAMES.`);
  return name;
};

const clientName = (client: LimitClient): string => {
  switch (client.kind) {
    case "Session":
      return `Session ${nameOf(client.sessionId)}`;
    case "Host":
      return `Host ${nameOf(client.hostId)}`;
    case "Device":
      return `The CLI on ${nameOf(client.deviceId)}`;
    case "SignIn":
      return nameOf(client.grantId);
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

const seconds = (signal: RateSignal): number => Math.max(1, Math.round((signal.createdAt - signal.since) / 1000));

const span = (total: number): string => {
  if (total === 1) return "1 second";
  if (total < 120) return `${total} seconds`;
  return `${Math.round(total / 60)} minutes`;
};

const howMuch = (signal: LimitSignal): string => {
  if (signal.event === "UsageNearLimit") {
    const noun = MEASURE_NOUNS[signal.measure];
    return `${count(signal.used)} ${noun} in one ${signal.window.toLowerCase()}. The soft limit is ${count(signal.soft)}.`;
  }
  const noun = RATE_NOUNS[signal.limit];
  const total = seconds(signal);
  if (signal.scope === "Tenant") {
    return `${count(signal.used)} ${noun} in ${span(total)}. The soft limit is ${count(signal.soft.perMinute)} a minute.`;
  }
  if (total < 60) {
    return `${count(signal.used)} ${noun} in ${span(total)}. The soft limit is ${count(signal.soft.burst)} at once.`;
  }
  const pace = Math.round((signal.used * 60) / total);
  return `about ${count(pace)} ${noun} a minute for ${span(total)}. The soft limit is ${count(signal.soft.perMinute)}.`;
};

const mostOf = (signal: LimitSignal): { client: LimitClient; calls: LimitedCall[] } =>
  signal.event === "UsageNearLimit" ? signal.most : signal;

const isShared = (signal: LimitSignal): boolean => signal.event === "UsageNearLimit" || signal.scope === "Tenant";

const limitNoun = (signal: LimitSignal): string =>
  signal.event === "UsageNearLimit" ? MEASURE_NOUNS[signal.measure] : RATE_NOUNS[signal.limit];

const titleOf = (signal: LimitSignal): string =>
  isShared(signal)
    ? `This tenant passed the soft limit for ${limitNoun(signal)}`
    : `${clientName(mostOf(signal).client)} passed its soft limit for ${limitNoun(signal)}`;

const Path = ({ children }: { children: string }) => (
  <span className="font-mono text-[13px] wrap-anywhere text-foreground">{children}</span>
);

const MainCall = ({ signal }: { signal: LimitSignal }) => {
  const { client, calls } = mostOf(signal);
  const top = calls[0];
  if (top === undefined) return null;
  return (
    <p>
      {isShared(signal) ? `${clientName(client)} sent the most, mainly` : "Mainly"} <Path>{top.call}</Path>
    </p>
  );
};

const explanation = (signal: LimitSignal): string => {
  if (signal.event === "UsageNearLimit") {
    return `A soft limit refuses nothing. At ${count(signal.limit)} ${MEASURE_NOUNS[signal.measure]} Tumpel refuses requests until the next ${signal.window.toLowerCase()}.`;
  }
  return "A soft limit refuses nothing. The count stops at the moment the limit was passed, so more may have followed.";
};

const Calls = ({ signal }: { signal: LimitSignal }) => (
  <div className="mt-2 grid gap-2 text-foreground">
    <table className="w-full text-sm">
      <thead>
        <tr className="text-xs text-muted-foreground">
          <th className="pb-1 text-left font-medium">{isShared(signal) ? "Its calls" : "Calls"}</th>
          <th className="pb-1 text-right font-medium">
            {signal.event === "UsageNearLimit" ? MEASURE_NOUNS[signal.measure] : "Sent"}
          </th>
        </tr>
      </thead>
      <tbody>
        {mostOf(signal).calls.map(({ call, used }) => (
          <tr key={call} className="border-t align-baseline">
            <td className="py-1.5 pr-3">
              <Path>{call}</Path>
            </td>
            <td className="py-1.5 text-right font-semibold tabular-nums">{count(used)}</td>
          </tr>
        ))}
      </tbody>
    </table>
    <p className="text-muted-foreground">{explanation(signal)}</p>
  </div>
);

const SignalBody = ({
  signal,
  initiallyOpen = false,
  children,
}: {
  signal: LimitSignal;
  initiallyOpen?: boolean;
  children?: ReactNode;
}) => {
  const now = useClock();
  const callsId = useId();
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <>
      <p>
        {relativeTime(signal.createdAt, now())}, {howMuch(signal)}
      </p>
      <MainCall signal={signal} />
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
        <ClientLink client={mostOf(signal).client} />
        {children}
      </div>
      <div id={callsId}>{open && <Calls signal={signal} />}</div>
    </>
  );
};

export const LimitNotice = ({ signals, open }: { signals: LimitSignal[]; open?: boolean }) => {
  const now = useClock();
  const recent = signals.filter(({ createdAt }) => now() - createdAt < DAY);
  const newest = recent[0];
  if (newest === undefined) return null;
  const others = recent.length - 1;
  return (
    <Alert role="status" className="mb-6 max-w-3xl px-3 py-3">
      <GaugeIcon className="text-warning!" aria-hidden />
      <AlertTitle className="wrap-anywhere">{titleOf(newest)}</AlertTitle>
      <AlertDescription className="min-w-0 text-wrap max-sm:col-span-2 [&_p]:mb-0!">
        <SignalBody signal={newest} initiallyOpen={open}>
          <Link
            to="/t/$tenantId/settings"
            params={{ tenantId: TENANT_ID }}
            hash={others === 0 ? "limits" : "passed-limits"}
            className={ACTION_LINK}
          >
            {others === 0 ? "Limits" : `${others} more`}
          </Link>
        </SignalBody>
      </AlertDescription>
    </Alert>
  );
};

const SHOWN = 3;

export const SignalList = ({ signals }: { signals: LimitSignal[] }) => {
  const [all, setAll] = useState(false);
  if (signals.length === 0) {
    return <p className="text-sm text-muted-foreground">No client passed a soft limit.</p>;
  }
  return (
    <div className="grid gap-2">
      <ul className="grid divide-y rounded-lg border px-3">
        {signals.slice(0, all ? signals.length : SHOWN).map((signal) => (
          <li key={signal.eventId} className="grid gap-0.5 py-3 text-sm text-muted-foreground">
            <h4 className="font-medium wrap-anywhere text-foreground">{titleOf(signal)}</h4>
            <SignalBody signal={signal} />
          </li>
        ))}
      </ul>
      {!all && signals.length > SHOWN && (
        <Button variant="outline" size="sm" className="justify-self-start" onClick={() => setAll(true)}>
          Show all {signals.length}
        </Button>
      )}
    </div>
  );
};
