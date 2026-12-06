import type { Session } from "../api/port";

export const SessionId = ({ session }: { session: Pick<Session, "sessionId" | "name"> }) =>
  session.name === undefined ? null : (
    <span className="block font-mono text-xs font-normal text-muted-foreground wrap-anywhere sm:inline">
      {session.sessionId}
    </span>
  );
