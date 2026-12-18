import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { PlusIcon, XIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { toast } from "sonner";
import { type Arbiter, type Crew, type CrewMember, type CrewPicker, failureOf, type Persona } from "../api/port";
import { UNRECOGNISED_EDIT } from "../api/wording";
import { ConfirmDialog } from "../components/confirm-dialog";
import { Field } from "../components/field";
import { PageHeader } from "../components/page-header";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Skeleton } from "../components/ui/skeleton";
import { useUnsavedGuard } from "../components/unsaved-guard";
import { useTenantApi } from "../context";
import { useHashDialog } from "../hash-dialog";
import { keys, useArbiters, useCrew, usePersonas } from "../queries";

interface MemberDraft {
  personaId: string;
  model: string;
  description: string;
}

const memberDraftOf = (member: CrewMember): MemberDraft => ({
  personaId: member.personaId,
  model: member.model,
  description: member.description,
});

const pickerOf = (picker: CrewPicker): { kind: "Foreman" } | { kind: "Arbiter"; arbiterId: string } =>
  picker.kind === "Arbiter" ? { kind: "Arbiter", arbiterId: picker.arbiterId } : { kind: "Foreman" };

const duplicateMember = (members: MemberDraft[]): boolean =>
  new Set(members.map((member) => `${member.personaId} ${member.model}`)).size !== members.length;

const DeleteCrewDialog = ({ tenantId, crew }: { tenantId: string; crew: Crew }) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const dialog = useHashDialog();
  const remove = useMutation({
    mutationFn: () => api.deleteCrew(crew.crewId),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: keys.crew(tenantId, crew.crewId) });
      void queryClient.invalidateQueries({ queryKey: keys.crews(tenantId) });
      toast(`${crew.name} deleted.`);
      void navigate({ to: "/t/$tenantId/personas/crews", params: { tenantId } });
    },
  });
  return (
    <ConfirmDialog
      open={dialog.isOpen("delete")}
      onClose={dialog.close}
      title={`Delete ${crew.name}?`}
      description="The crew goes. Personas and arbiters it names stay."
      cancelLabel="Cancel"
      confirmLabel="Delete crew"
      pendingLabel="Deleting..."
      destructive
      confirmDisabled={false}
      mutation={remove}
      refusalActions={null}
      onConfirm={() => remove.mutate()}
    />
  );
};

const MemberRow = ({
  draft,
  personas,
  onChange,
  onRemove,
}: {
  draft: MemberDraft;
  personas: Persona[];
  onChange: (draft: MemberDraft) => void;
  onRemove: () => void;
}) => {
  const ids = { persona: useId(), model: useId(), description: useId() };
  return (
    <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
      <Field id={ids.persona} label="Persona" error={null} hint={null}>
        <NativeSelect
          id={ids.persona}
          value={draft.personaId}
          onChange={(event) => onChange({ ...draft, personaId: event.target.value })}
        >
          {personas.map((persona) => (
            <option key={persona.personaId} value={persona.personaId}>
              {persona.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field id={ids.model} label="Model" error={null} hint={null}>
        <Input
          id={ids.model}
          value={draft.model}
          placeholder="claude-sonnet-5-5"
          onChange={(event) => onChange({ ...draft, model: event.target.value })}
        />
      </Field>
      <Field id={ids.description} label="Description" error={null} hint={null}>
        <Input
          id={ids.description}
          value={draft.description}
          onChange={(event) => onChange({ ...draft, description: event.target.value })}
        />
      </Field>
      <div className="flex items-end">
        <Button variant="outline" size="icon" aria-label="Remove member" onClick={onRemove}>
          <XIcon aria-hidden />
        </Button>
      </div>
    </div>
  );
};

const CrewEditor = ({
  tenantId,
  crew,
  personas,
  arbiters,
}: {
  tenantId: string;
  crew: Crew | null;
  personas: Persona[];
  arbiters: Arbiter[];
}) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const ids = { name: useId(), foreman: useId(), picker: useId(), arbiter: useId() };
  const [name, setName] = useState(crew?.name ?? "");
  const [foremanPersonaId, setForemanPersonaId] = useState(crew?.foremanPersonaId ?? personas[0]?.personaId ?? "");
  const [members, setMembers] = useState<MemberDraft[]>(() => (crew?.members ?? []).map(memberDraftOf));
  const [picker, setPicker] = useState(pickerOf(crew?.picker ?? { kind: "Foreman" }));
  const [dirty, setDirty] = useState(false);
  const guard = useUnsavedGuard(dirty);
  const repeated = duplicateMember(members);
  const missing = [
    name.trim() === "" ? "a name" : null,
    foremanPersonaId === "" ? "a foreman" : null,
    picker.kind === "Arbiter" && picker.arbiterId === "" ? "an arbiter" : null,
  ].filter((item) => item !== null);

  const edit = (apply: () => void) => {
    apply();
    setDirty(true);
    save.reset();
  };
  const editMember = (index: number, draft: MemberDraft) =>
    edit(() => setMembers((current) => current.map((item, at) => (at === index ? draft : item))));
  const addMember = () =>
    edit(() =>
      setMembers((current) => [...current, { personaId: personas[0]?.personaId ?? "", model: "", description: "" }]),
    );
  const removeMember = (index: number) => edit(() => setMembers((current) => current.filter((_, at) => at !== index)));

  const save = useMutation({
    mutationFn: (): Promise<Crew> => {
      const fields = {
        name: name.trim(),
        foremanPersonaId,
        members: members.map((member) => ({
          personaId: member.personaId,
          model: member.model.trim(),
          description: member.description.trim(),
        })),
        picker,
      };
      if (crew === null) return api.createCrew(fields);
      return api.updateCrew(crew.crewId, fields);
    },
    onSuccess: (saved) => {
      guard.release();
      queryClient.setQueryData(keys.crew(tenantId, saved.crewId), saved);
      void queryClient.invalidateQueries({ queryKey: keys.crews(tenantId) });
      toast(crew === null ? `${saved.name} created.` : `${saved.name} saved.`);
      void navigate({
        to: "/t/$tenantId/personas/crews/$crewId",
        params: { tenantId, crewId: saved.crewId },
        replace: crew !== null,
      });
    },
  });
  const transient = save.isError && failureOf(save.error).kind !== "Problem";
  const busy = save.isPending;

  return (
    <>
      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Crew</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Field id={ids.name} label="Name" error={null} hint={null}>
              <Input id={ids.name} value={name} onChange={(event) => edit(() => setName(event.target.value))} />
            </Field>
            <Field
              id={ids.foreman}
              label="Foreman"
              error={null}
              hint={
                personas.length === 0
                  ? "No persona yet. Create one under Personas first."
                  : "The persona that leads the crew."
              }
            >
              <NativeSelect
                id={ids.foreman}
                value={foremanPersonaId}
                onChange={(event) => edit(() => setForemanPersonaId(event.target.value))}
              >
                {personas.map((persona) => (
                  <option key={persona.personaId} value={persona.personaId}>
                    {persona.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field
              id={ids.picker}
              label="Picks between members"
              error={null}
              hint="The foreman decides, or the chosen arbiter rules between the members."
            >
              <NativeSelect
                id={ids.picker}
                value={picker.kind}
                onChange={(event) =>
                  edit(() =>
                    setPicker(
                      event.target.value === "Arbiter"
                        ? { kind: "Arbiter", arbiterId: arbiters[0]?.arbiterId ?? "" }
                        : { kind: "Foreman" },
                    ),
                  )
                }
              >
                <option value="Foreman">Foreman</option>
                <option value="Arbiter">Arbiter</option>
              </NativeSelect>
            </Field>
            {picker.kind === "Arbiter" && (
              <Field
                id={ids.arbiter}
                label="Arbiter"
                error={null}
                hint={arbiters.length === 0 ? "No arbiter yet. Create one under Harnesses first." : null}
              >
                <NativeSelect
                  id={ids.arbiter}
                  value={picker.arbiterId}
                  onChange={(event) => edit(() => setPicker({ kind: "Arbiter", arbiterId: event.target.value }))}
                >
                  {arbiters.map((arbiter) => (
                    <option key={arbiter.arbiterId} value={arbiter.arbiterId}>
                      {arbiter.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Members</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {members.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No members yet. A crew without members has no one to pick between.
              </p>
            )}
            {members.map((member, index) => (
              <MemberRow
                key={`${member.personaId}-${member.model}-${member.description}`}
                draft={member}
                personas={personas}
                onChange={(draft) => editMember(index, draft)}
                onRemove={() => removeMember(index)}
              />
            ))}
            <div>
              <Button variant="outline" size="sm" onClick={addMember}>
                <PlusIcon aria-hidden /> Add member
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
      <div className="mt-6 grid gap-3">
        {repeated && (
          <ProblemCard
            wording={{
              title: "A persona and model pair repeats",
              detail:
                "Each member must pair a persona with its own model. The API refuses a crew where a pair repeats.",
              fix: "Change a model or remove the repeated member, then save.",
            }}
          />
        )}
        {save.isError && <ProblemBlock error={save.error} onRetry={transient ? () => save.mutate() : undefined} />}
        {missing.length > 0 && dirty && (
          <p className="text-sm text-muted-foreground">Save needs {missing.join(", ")}.</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={busy || repeated || missing.length > 0} onClick={() => save.mutate()}>
            {busy ? "Saving..." : crew === null ? "Create crew" : "Save"}
          </Button>
          <Button variant="outline" render={<Link to="/t/$tenantId/personas/crews" params={{ tenantId }} />}>
            Cancel
          </Button>
          <div className="flex-1" />
          {crew !== null && (
            <Button variant="destructive" render={<Link to="." hash="delete" />}>
              Delete crew
            </Button>
          )}
        </div>
      </div>
      {crew !== null && <DeleteCrewDialog tenantId={tenantId} crew={crew} />}
      {guard.dialog}
    </>
  );
};

const FormSkeleton = () => (
  <div className="grid gap-6" aria-busy>
    <Card>
      <CardHeader>
        <Skeleton className="h-6 w-24" />
      </CardHeader>
      <CardContent className="grid gap-4">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <Skeleton className="h-6 w-24" />
      </CardHeader>
      <CardContent className="grid gap-3">
        <Skeleton className="h-16 w-full" />
      </CardContent>
    </Card>
  </div>
);

const CrewFrame = ({ tenantId, title, children }: { tenantId: string; title: string; children: ReactNode }) => (
  <>
    <PageHeader
      title={title}
      crumb={
        <>
          <Link to="/t/$tenantId/personas" params={{ tenantId }} className="hover:underline">
            Personas
          </Link>{" "}
          /{" "}
          <Link to="/t/$tenantId/personas/crews" params={{ tenantId }} className="hover:underline">
            Crews
          </Link>{" "}
          /
        </>
      }
    />
    {children}
  </>
);

const CrewPage = ({ tenantId, title, crew }: { tenantId: string; title: string; crew: Crew | null }) => {
  const personas = usePersonas(tenantId);
  const arbiters = useArbiters(tenantId);
  const body = (): ReactNode => {
    if (personas.isError) return <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />;
    if (arbiters.isError) return <ProblemBlock error={arbiters.error} onRetry={() => void arbiters.refetch()} />;
    if (personas.isPending || arbiters.isPending) return <FormSkeleton />;
    return (
      <CrewEditor
        key={crew?.crewId ?? "new"}
        tenantId={tenantId}
        crew={crew}
        personas={personas.data}
        arbiters={arbiters.data}
      />
    );
  };
  return (
    <CrewFrame tenantId={tenantId} title={crew?.name ?? title}>
      {body()}
    </CrewFrame>
  );
};

export const NewCrewScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/personas/crews/new" });
  return <CrewPage tenantId={tenantId} title="New crew" crew={null} />;
};

export const CrewScreen = () => {
  const { tenantId, crewId } = useParams({ from: "/t/$tenantId/personas/crews/$crewId" });
  const crew = useCrew(tenantId, crewId);
  if (crew.isError) {
    return (
      <CrewFrame tenantId={tenantId} title="Crew">
        <ProblemBlock error={crew.error} onRetry={() => void crew.refetch()} />
      </CrewFrame>
    );
  }
  if (crew.isPending) {
    return (
      <CrewFrame tenantId={tenantId} title="Crew">
        <FormSkeleton />
      </CrewFrame>
    );
  }
  if (crew.data.picker.kind !== "Foreman" && crew.data.picker.kind !== "Arbiter") {
    return (
      <CrewFrame tenantId={tenantId} title={crew.data.name}>
        <ProblemCard wording={UNRECOGNISED_EDIT} />
      </CrewFrame>
    );
  }
  return <CrewPage tenantId={tenantId} title="Crew" crew={crew.data} />;
};
