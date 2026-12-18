import { failureOf } from "../api/port";
import { ProblemBlock, ProblemCard } from "./problem-block";
import { Button } from "./ui/button";

const MAY_HAVE_LANDED = {
  title: "The save may have landed",
  detail:
    "The control plane did not answer after the save was sent, so the stored record may already hold these changes.",
  fix: "Check the stored record before sending again.",
};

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
