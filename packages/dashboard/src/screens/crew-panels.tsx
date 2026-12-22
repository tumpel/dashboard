import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useId, useState } from "react";
import type { Arbiter, Crew, CrewPicker } from "../api/port";
import { UNRECOGNISED_EDIT, type Wording } from "../api/wording";
import { ForemanLink, PausedNote, TEXT_LINK, WorkItemLink } from "../components/crew-work";
import { Facts } from "../components/facts";
import { Field } from "../components/field";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { ReadSection } from "../components/read-section";
import { StateLabel } from "../components/state-label";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Skeleton } from "../components/ui/skeleton";
import { useTenantApi } from "../context";
import { crewKeys, usePauseWork, useWorkItem } from "../crew-queries";

const PAUSE_MESSAGE_LIMIT = 500;

const OTHER_CREW: Wording = {
  title: "This work is not from this crew",
  detail: "The link names work that belongs to another crew, or to no crew.",
  fix: "Close this panel, then open the work from its own crew.",
};

const exactTime = (epochMs: number): string =>
  new Date(epochMs).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

const PauseForm = ({ tenantId, subscriptionId }: { tenantId: string; subscriptionId: string }) => {
  const id = useId();
  const navigate = useNavigate();
  const [message, setMessage] = useState("");
  const pause = usePauseWork(
    tenantId,
    subscriptionId,
    () => void navigate({ to: ".", search: (search) => ({ ...search, work: ["Paused"] }), hash: true }),
  );
  const typed = message.trim();
  return (
    <ReadSection title="Pause" description="The foreman stops waking up. Crew sessions that run now carry on.">
      <Field id={id} label="Why you pause it" error={null} hint="Shows on the work until someone resumes it.">
        <Input
          id={id}
          maxLength={PAUSE_MESSAGE_LIMIT}
          value={message}
          disabled={pause.isPending}
          onChange={(event) => setMessage(event.target.value)}
        />
      </Field>
      <Button
        variant="secondary"
        className="justify-self-start"
        disabled={typed === "" || pause.isPending}
        onClick={() => pause.mutate(typed)}
      >
        {pause.isPending ? "Pausing..." : "Pause the work"}
      </Button>
      {pause.isError && <ProblemBlock error={pause.error} />}
    </ReadSection>
  );
};

export const WorkPanel = ({
  tenantId,
  crewId,
  subscriptionId,
}: {
  tenantId: string;
  crewId: string;
  subscriptionId: string;
}) => {
  const { data: work, error, refetch } = useWorkItem(tenantId, subscriptionId);
  if (work === undefined) {
    if (error !== null) return <ProblemBlock error={error} onRetry={() => void refetch()} />;
    return <Skeleton className="h-64 w-full" />;
  }
  if (work.crewId !== crewId) return <ProblemCard wording={OTHER_CREW} />;
  return (
    <>
      {error !== null && <ProblemBlock error={error} onRetry={() => void refetch()} />}
      <ReadSection title="Goal" description="The work ends when this holds.">
        <p className="text-sm whitespace-pre-line wrap-anywhere">{work.goal}</p>
      </ReadSection>
      <ReadSection title="Plan" description="What the foreman reads each time a crew session reports back.">
        <p className="text-sm whitespace-pre-line wrap-anywhere">{work.prompt}</p>
      </ReadSection>
      <ReadSection title="Status">
        <Facts
          facts={{
            State: <StateLabel state={work.state} />,
            Started: exactTime(work.createdAt),
            [work.state === "Ended" ? "Ended" : "Ends"]: exactTime(
              Date.parse(work.state === "Ended" ? work.endedAt : work.expiresAt),
            ),
            "Work item": <WorkItemLink work={work} />,
            Foreman: <ForemanLink tenantId={tenantId} sessionId={work.sessionId} />,
          }}
        />
      </ReadSection>
      {work.state === "Active" && <PauseForm tenantId={tenantId} subscriptionId={subscriptionId} />}
      {work.state === "Paused" && (
        <ReadSection
          title="Resume"
          description="The foreman wakes up and reads everything that happened since the pause."
        >
          <PausedNote tenantId={tenantId} work={work} />
        </ReadSection>
      )}
    </>
  );
};

const PickerField = ({
  tenantId,
  crew,
  picker,
  arbiters,
}: {
  tenantId: string;
  crew: Crew;
  picker: Exclude<CrewPicker, { kind: "Unrecognised" }>;
  arbiters: readonly Arbiter[];
}) => {
  const id = useId();
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: async (arbiterId: string) => {
      const { name, foremanPersonaId, members } = await api.getCrew(crew.crewId);
      return api.updateCrew(crew.crewId, {
        name,
        foremanPersonaId,
        members,
        picker: arbiterId === "" ? { kind: "Foreman" } : { kind: "Arbiter", arbiterId },
      });
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(crewKeys.crew(tenantId, saved.crewId), saved);
      void queryClient.invalidateQueries({ queryKey: crewKeys.crews(tenantId) });
    },
  });
  const storedId = picker.kind === "Arbiter" ? picker.arbiterId : "";
  return (
    <>
      <Field id={id} label="Picks between members" error={null} hint="Saves when you choose. The next task uses it.">
        <NativeSelect
          id={id}
          value={save.isPending ? save.variables : storedId}
          disabled={save.isPending}
          onChange={(event) => save.mutate(event.target.value)}
        >
          <option value="">The foreman</option>
          <optgroup label="Arbiters">
            {storedId !== "" && !arbiters.some((arbiter) => arbiter.arbiterId === storedId) && (
              <option value={storedId}>Missing arbiter {storedId}</option>
            )}
            {arbiters.map((arbiter) => (
              <option key={arbiter.arbiterId} value={arbiter.arbiterId}>
                {arbiter.name}
              </option>
            ))}
          </optgroup>
        </NativeSelect>
      </Field>
      {save.isError && <ProblemBlock error={save.error} />}
    </>
  );
};

export const RosterPanel = ({
  tenantId,
  crew,
  arbiters,
  personaNameOf,
}: {
  tenantId: string;
  crew: Crew;
  arbiters: readonly Arbiter[];
  personaNameOf: (personaId: string) => string;
}) => {
  const personaLink = (personaId: string) => (
    <Link
      to="/t/$tenantId/personas/$personaId"
      params={{ tenantId, personaId }}
      search={{ file: [] }}
      className={TEXT_LINK}
    >
      {personaNameOf(personaId)}
    </Link>
  );
  return (
    <>
      <ReadSection title="Foreman" description="Leads the crew and hands out the work.">
        <p className="text-sm">{personaLink(crew.foremanPersonaId)}</p>
      </ReadSection>
      <ReadSection
        title="Members"
        description="The personas the foreman can give work to."
        action={
          <Button
            variant="secondary"
            size="sm"
            nativeButton={false}
            render={<Link to="/t/$tenantId/crews/$crewId/edit" params={{ tenantId, crewId: crew.crewId }} />}
          >
            Edit
          </Button>
        }
      >
        <ul className="grid gap-3">
          {crew.members.map((member) => (
            <li key={`${member.personaId} ${member.model ?? ""}`} className="grid gap-0.5 text-sm">
              <span className="flex flex-wrap items-center gap-x-2">
                {personaLink(member.personaId)}
                <span className="text-xs text-faint">{member.model ?? "The persona's model"}</span>
              </span>
              <span className="text-muted-foreground wrap-anywhere">{member.description}</span>
            </li>
          ))}
        </ul>
      </ReadSection>
      <ReadSection title="Who picks" description="Chooses the member for each task.">
        {crew.picker.kind === "Unrecognised" ? (
          <ProblemCard wording={UNRECOGNISED_EDIT} />
        ) : (
          <PickerField tenantId={tenantId} crew={crew} picker={crew.picker} arbiters={arbiters} />
        )}
      </ReadSection>
    </>
  );
};
