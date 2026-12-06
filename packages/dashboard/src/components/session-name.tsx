import type { Session } from "../api/port";

export const SessionId = ({ session }: { session: Pick<Session, "sessionId" | "name"> }) =>
  session.name === undefined ? null : (
    <span className="font-mono text-xs font-normal text-muted-foreground wrap-anywhere">{session.sessionId}</span>
  );
