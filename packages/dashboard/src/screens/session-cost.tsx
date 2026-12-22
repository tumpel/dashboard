import type { TurnSummary } from "../api/port";
import { Nothing, Row, Rows } from "../components/panel-rows";
import { formatValue, sessionCost } from "../metrics";

const dollars = (value: number): string => formatValue(value, "uUSD", "Sum");

const costText = (turns: readonly TurnSummary[]): string => {
  const { reported, billed, notBilled } = sessionCost(turns);
  if (!reported) return "Not reported";
  if (notBilled === 0) return dollars(billed);
  return billed === 0
    ? `${dollars(notBilled)}, not billed`
    : `${dollars(billed)}, and ${dollars(notBilled)} not billed`;
};

const ranToItsEnd = ({ state, lineCount }: TurnSummary): boolean =>
  (state === "Completed" || state === "Failed") && lineCount > 0;

export const SessionCost = ({
  turns,
  turnName,
}: {
  turns: readonly TurnSummary[];
  turnName: (turnId: string) => string;
}) => {
  const ended = turns.filter(ranToItsEnd);
  if (ended.length === 0) return <Nothing>No cost yet. A turn reports its cost when it ends.</Nothing>;
  return (
    <>
      <p className="text-2xl font-title tabular-nums">{costText(ended)}</p>
      <Rows>
        {ended.map((turn) => (
          <Row key={turn.turnId} title={turnName(turn.turnId)} aside={costText([turn])} />
        ))}
      </Rows>
    </>
  );
};
