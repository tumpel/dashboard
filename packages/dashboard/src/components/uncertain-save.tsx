import { failureOf } from "../api/port";
import { ProblemBlock, ProblemCard } from "./problem-block";
import { Button } from "./ui/button";

const MAY_HAVE_LANDED = {
  title: "The save may have landed",
  detail:
    "The control plane did not answer after the save was sent, so the stored record may already hold these changes.",
  fix: "Check the stored record before sending again.",
};

export const createCheckReport = (noun: string, listName: string, name: string, found: number): string =>
  found === 0
    ? `No ${noun} named ${name} is stored yet. A create that timed out can still land after this read, so open the ${listName} list and look again before you create it again.`
    : `${found === 1 ? `One ${noun}` : `${found} ${listName}`} named ${name} ${found === 1 ? "is" : "are"} stored. The list cannot tell whether this save made one of them or it was there before, so open the ${listName} list and check before you create it again.`;

export const SaveFeedback = ({
  save,
  unknownSave,
  check,
  noun,
}: {
  save: { isError: boolean; error: unknown };
  unknownSave: boolean;
  check: { mutate: () => void; isPending: boolean; isError: boolean; error: unknown; data: string | undefined };
  noun: string;
}) => (
  <>
    {save.isError && failureOf(save.error).kind === "Problem" && <ProblemBlock error={save.error} />}
    {unknownSave && (
      <>
        <ProblemCard wording={MAY_HAVE_LANDED} />
        {check.isError && <ProblemBlock error={check.error} />}
        <div>
          <Button variant="outline" size="sm" disabled={check.isPending} onClick={() => check.mutate()}>
            {check.isPending ? "Checking..." : `Check the stored ${noun}`}
          </Button>
        </div>
      </>
    )}
    {!unknownSave && check.data !== undefined && (
      <p role="status" className="text-sm">
        {check.data}
      </p>
    )}
  </>
);
