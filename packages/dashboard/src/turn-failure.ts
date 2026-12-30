import type { SessionSummary, TurnSummary } from "./api/port.ts";

export type FailedTurn = Extract<TurnSummary, { state: "Failed" }>;

interface Failure {
  label: string;
  outcome: string;
  advice: string;
  adviceWithFiles?: string;
}

const TRY_AGAIN = "Try the same prompt again.";
const TRY_WHEN_HOST_ONLINE = "Try the same prompt again once a host is online.";
const FIX_THEN_TRY = "Fix what it names, then try the same prompt again.";

const FAILURES: Partial<Record<FailedTurn["reason"], Failure>> = {
  CreditExhausted: {
    label: "No credit left",
    outcome: "stopped: the provider account has no credit left",
    advice: "Add credit to the provider account, then try the same prompt again.",
  },
  PlanLimitReached: {
    label: "Plan limit reached",
    outcome: "reached the usage limit of its plan",
    advice: "Wait until the limit resets, then try the same prompt again.",
  },
  NoFirstOutput: {
    label: "Agent did not start",
    outcome: "stopped: the agent did not start in time",
    advice: "Try the same prompt again. If it fails again, start a new session.",
  },
  HarnessReportedError: {
    label: "Agent reported an error",
    outcome: "ended with an error from the agent",
    advice: FIX_THEN_TRY,
  },
  HarnessExited: {
    label: "Agent stopped early",
    outcome: "ended early: the agent stopped",
    advice: "If it names a problem, fix that first. Then try the same prompt again.",
  },
  HarnessExitedWithoutResult: {
    label: "Agent gave no result",
    outcome: "ended without a result",
    advice: "Try the same prompt again. If it fails again, ask for a smaller step.",
  },
  TurnTimedOut: {
    label: "Ran out of time",
    outcome: "ran out of time",
    advice: "Ask for a smaller step, or try the same prompt again.",
    adviceWithFiles: "Its files are saved. Ask for a smaller step, or try the same prompt again.",
  },
  HarnessOutOfMemory: {
    label: "Ran out of memory",
    outcome: "ran out of memory",
    advice: "Give the next box more memory in the details, or send lighter work.",
  },
  HostOutOfMemory: {
    label: "Host ran out of memory",
    outcome: "stopped: the host ran out of memory",
    advice: "Try the same prompt again later.",
  },
  Evicted: {
    label: "Host ran short of memory",
    outcome: "stopped: the host ran short of memory",
    advice: TRY_AGAIN,
    adviceWithFiles: "Its files are saved. Send the next prompt to go on from them, or try the same prompt again.",
  },
  BoxDiskFull: {
    label: "Disk full",
    outcome: "ran out of disk space",
    advice: "Ask for a step that writes less to disk, then try again.",
  },
  PoolExhausted: {
    label: "No room on the host",
    outcome: "did not start: the host had no room for its box",
    advice: "Try the same prompt again later, or give the next box less memory in the details.",
  },
  SnapshotUnreadable: {
    label: "Saved files unreadable",
    outcome: "did not start: its saved files could not be read",
    advice: TRY_AGAIN,
    adviceWithFiles: "Archive this session, then try the same prompt again on a fresh box. The saved files are lost.",
  },
  SnapshotNotStored: {
    label: "Files not saved",
    outcome: "ended, but its files were not saved",
    advice: TRY_AGAIN,
  },
  CredentialRefused: {
    label: "Credential refused",
    outcome: "stopped: its credential was refused",
    advice: "Fix the credential in the persona's secret set, then try the same prompt again.",
  },
  CredentialExpired: {
    label: "Credential expired",
    outcome: "did not start: its credential expired",
    advice: "Renew the credential in the persona's secret set, then try the same prompt again.",
  },
  DispatchCredentialExpired: {
    label: "Started too late",
    outcome: "did not start in time",
    advice: TRY_AGAIN,
  },
  RepositoryCloneFailed: {
    label: "Clone failed",
    outcome: "did not start: the repository could not be cloned",
    advice: FIX_THEN_TRY,
  },
  RepositoryUnreachable: {
    label: "Repository unreachable",
    outcome: "did not start: the repository could not be reached",
    advice: TRY_AGAIN,
  },
  RepositoryTokenRefused: {
    label: "No repository access",
    outcome: "did not start: it has no access to the repository",
    advice: FIX_THEN_TRY,
  },
  ConnectorDisconnected: {
    label: "Connector disconnected",
    outcome: "did not start: a connector is disconnected",
    advice: "Connect it again, then try the same prompt again.",
  },
  PersonaFileUnreadable: {
    label: "Persona file unreadable",
    outcome: "did not start: a file of its persona could not be read",
    advice: "Upload the file to the persona again, then try the same prompt again.",
  },
  BaseImageGone: {
    label: "Prebuild out of date",
    outcome: "did not start: the prebuild of its repository is out of date",
    advice: "Set the prebuild to Active again, then try the same prompt again.",
  },
  ToolsUnsupported: {
    label: "Host needs an update",
    outcome: "did not start: its host is too old for the tools it needs",
    advice: "Update the host, then try the same prompt again.",
  },
  ImageNotReleased: {
    label: "Host not supported",
    outcome: "did not start: this agent does not run on the host",
    advice: "Start a new session with another persona.",
  },
  GuestFrameTooLarge: {
    label: "Prompt too long",
    outcome: "did not start: it was too large to send to its box",
    advice: "Send a shorter prompt.",
  },
  BoxBootFailed: {
    label: "Box did not start",
    outcome: "did not start: its box did not start",
    advice: TRY_AGAIN,
  },
  BoxLost: {
    label: "Box lost",
    outcome: "stopped: its box was lost, with the work of this turn",
    advice: TRY_AGAIN,
  },
  HostOffline: {
    label: "Host offline",
    outcome: "stopped: its host went offline",
    advice: TRY_WHEN_HOST_ONLINE,
  },
  Undelivered: {
    label: "No host took it",
    outcome: "did not start: no host took it in time",
    advice: TRY_WHEN_HOST_ONLINE,
  },
  HostRevoked: {
    label: "Host removed",
    outcome: "stopped: its host was removed",
    advice: TRY_WHEN_HOST_ONLINE,
  },
  HostDegraded: {
    label: "Host in trouble",
    outcome: "stopped: its host was in trouble",
    advice: TRY_AGAIN,
  },
  HostDropped: {
    label: "Lost by its host",
    outcome: "stopped: its host lost it",
    advice: TRY_AGAIN,
  },
  RateLimited: {
    label: "Host sent too much",
    outcome: "stopped: its host sent too much at once",
    advice: "Try the same prompt again later.",
  },
  ImageFetchFailed: {
    label: "Download failed",
    outcome: "did not start: its host could not download what the box needs",
    advice: TRY_AGAIN,
  },
  ImageFetchTimedOut: {
    label: "Download too slow",
    outcome: "did not start: its host took too long to download what the box needs",
    advice: TRY_AGAIN,
  },
  StorageFailed: {
    label: "Storage failed",
    outcome: "did not start: the storage of Tumpel failed",
    advice: TRY_AGAIN,
  },
  TranscriptGap: {
    label: "Transcript incomplete",
    outcome: "stopped: a part of its transcript was lost",
    advice: TRY_AGAIN,
  },
};

export const turnOutcome = ({ reason }: FailedTurn): string => FAILURES[reason]?.outcome ?? "failed";

export const failureAdvice = ({ reason }: FailedTurn, state: SessionSummary["state"]): string => {
  const { advice = FIX_THEN_TRY, adviceWithFiles = advice } = FAILURES[reason] ?? {};
  return state === "Archived" ? advice : adviceWithFiles;
};

export const failureLabel = ({ lastTurn, state }: SessionSummary): string | undefined => {
  if (lastTurn.state !== "Failed" || lastTurn.reason === "Cancelled") return undefined;
  return FAILURES[lastTurn.reason]?.label ?? (state === "Failed" ? "Failed" : "Last turn failed");
};
