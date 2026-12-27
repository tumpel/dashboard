import { useMutation } from "@tanstack/react-query";
import { PencilIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { UNRECOGNISED_EDIT, UNRECOGNISED_LABEL } from "../api/wording";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { Button } from "../components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Checkbox } from "../components/ui/checkbox";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "../components/ui/sheet";
import {
  ALWAYS_WAKES,
  type ChoosableEvent,
  chosenOf,
  type ListedEvent,
  WAKE_GROUPS,
  WAKE_TEXTS,
  type WakeEvent,
  type WakeText,
  withChoice,
} from "../wake-events";

const TITLE = "What wakes a foreman";

const EventChoice = ({
  text: { label, hint },
  checked,
  onChange,
  children,
}: {
  text: WakeText;
  checked: boolean;
  onChange?: (checked: boolean) => void;
  children?: ReactNode;
}) => {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="-mx-2 flex min-h-11 items-start gap-3 rounded-md px-2 py-2 text-sm hover:bg-muted">
        <Checkbox
          id={id}
          className="mt-0.5"
          checked={checked}
          disabled={onChange === undefined}
          onCheckedChange={onChange}
        />
        <span className="grid min-w-0 gap-0.5">
          <span className="font-medium">{label}</span>
          <span className="text-xs text-muted-foreground">{hint}</span>
        </span>
      </label>
      {children}
    </>
  );
};

const isKnown = (event: ListedEvent): event is WakeEvent => event !== "Unrecognised";

export const ForemanWakeSettings = ({
  events,
  isOwner,
  onSave,
}: {
  events: ListedEvent[];
  isOwner: boolean;
  onSave: (events: WakeEvent[]) => Promise<unknown>;
}) => {
  const [editing, setEditing] = useState(false);
  const save = useMutation({
    mutationFn: ({ next }: { event: ChoosableEvent; next: WakeEvent[] }) => onSave(next),
    scope: { id: "foreman-wake-settings" },
  });
  const shown = save.isPending ? save.variables.next : events;
  const chosen = chosenOf(shown);
  const known = shown.filter(isKnown);
  const complete = known.length === shown.length;

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>{TITLE}</CardTitle>
        <CardDescription>
          A foreman gives work to other sessions and sleeps in between. Its subscription says what wakes it up.
        </CardDescription>
        <CardAction>
          <Button
            variant="secondary"
            size="sm"
            disabled={!isOwner}
            aria-describedby={isOwner ? undefined : "foreman-wake-owner-only"}
            onClick={() => setEditing(true)}
          >
            <PencilIcon aria-hidden /> Edit
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!isOwner && (
          <p id="foreman-wake-owner-only" className="text-sm text-muted-foreground">
            Only an Owner changes this list.
          </p>
        )}
        <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-[12rem_minmax(0,1fr)]">
          <div className="contents">
            <dt className="grid content-start gap-0.5 text-muted-foreground">
              By default
              <span className="text-xs">A change counts for new subscriptions only.</span>
            </dt>
            <dd>
              <ul className="grid gap-1.5">
                {chosen.map((event) => (
                  <li key={event} className="font-medium">
                    {WAKE_TEXTS[event].label}
                  </li>
                ))}
                {!complete && <li className="font-medium">{UNRECOGNISED_LABEL}</li>}
                {complete && chosen.length === 0 && (
                  <li>Nothing. Only the events that are always on wake a foreman.</li>
                )}
              </ul>
            </dd>
          </div>
          <div className="contents">
            <dt className="grid content-start gap-0.5 text-muted-foreground">
              Always on
              <span className="text-xs">You can't switch these off.</span>
            </dt>
            <dd>
              <ul className="grid gap-1.5">
                {ALWAYS_WAKES.map(({ label, hint }) => (
                  <li key={label} className="grid gap-0.5">
                    <span className="font-medium">{label}</span>
                    <span className="text-xs text-muted-foreground">{hint}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        </dl>
      </CardContent>
      <Sheet
        open={editing}
        onOpenChange={(open) => {
          setEditing(open);
          if (save.isError) save.reset();
        }}
      >
        <SheetContent className="overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="text-[17px] font-semibold">{TITLE}</SheetTitle>
            <SheetDescription>
              Each change saves at once. It counts for new subscriptions only. A subscription that exists keeps its own
              list.
            </SheetDescription>
          </SheetHeader>
          {!complete && <ProblemCard wording={UNRECOGNISED_EDIT} />}
          {complete &&
            WAKE_GROUPS.map(({ title, events: group }) => (
              <fieldset key={title}>
                <legend className="mb-1 text-muted-foreground">{title}</legend>
                <div className="grid gap-1">
                  {group.map((event) => (
                    <EventChoice
                      key={event}
                      text={WAKE_TEXTS[event]}
                      checked={chosen.includes(event)}
                      onChange={(checked) => save.mutate({ event, next: withChoice(known, event, checked) })}
                    >
                      {save.isError && save.variables.event === event && (
                        <ProblemBlock error={save.error} onRetry={() => save.mutate(save.variables)} />
                      )}
                    </EventChoice>
                  ))}
                </div>
              </fieldset>
            ))}
          {complete && (
            <fieldset>
              <legend className="mb-1 text-muted-foreground">Always on. You can't switch these off.</legend>
              <div className="grid gap-1">
                {ALWAYS_WAKES.map((text) => (
                  <EventChoice key={text.label} text={text} checked />
                ))}
              </div>
            </fieldset>
          )}
        </SheetContent>
      </Sheet>
    </Card>
  );
};
