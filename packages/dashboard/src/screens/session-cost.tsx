import type { ReactNode } from "react";
import type { TurnSummary } from "../api/port";
import { Nothing, Row, Rows } from "../components/panel-rows";
import { sessionCost, shownCost } from "../metrics";

const costText = (turns: readonly TurnSummary[]): string => {
  const { reported, billed, notBilled } = sessionCost(turns);
  if (!reported) return "Not reported";
  if (notBilled === 0) return shownCost(billed);
  return billed === 0
    ? `${shownCost(notBilled)}, not billed`
    : `${shownCost(billed)}, and ${shownCost(notBilled)} not billed`;
};

const hasEnded = ({ state }: TurnSummary): boolean => state === "Completed" || state === "Failed";

export const SessionCost = ({
  turns,
  turnLink,
}: {
  turns: readonly TurnSummary[];
  turnLink: (turnId: string) => ReactNode;
}) => {
  const ended = turns.filter(hasEnded);
  if (ended.length === 0) return <Nothing>No cost yet. A turn reports its cost when it ends.</Nothing>;
  return (
    <>
      <p className="text-2xl font-title tabular-nums">{costText(ended)}</p>
      <Rows>
        {ended.map((turn) => (
          <Row key={turn.turnId} title={turnLink(turn.turnId)} aside={costText([turn])} />
        ))}
      </Rows>
    </>
  );
};
