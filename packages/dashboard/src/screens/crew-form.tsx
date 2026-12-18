import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { CrewCreateSchema } from "@tumpel/schemas";
import { PlusIcon, XIcon } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { toast } from "sonner";
import type { Arbiter, Crew, CrewMember, CrewPicker, Persona } from "../api/port";
import { UNRECOGNISED_EDIT, UNRECOGNISED_LABEL } from "../api/wording";
import { ConfirmDialog } from "../components/confirm-dialog";
import { Field } from "../components/field";
import { PageHeader } from "../components/page-header";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { ResourceTable } from "../components/resource-table";
import { TableSkeleton } from "../components/table-skeleton";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Skeleton } from "../components/ui/skeleton";
import { useUnsavedGuard } from "../components/unsaved-guard";
import { WizardFrame } from "../components/wizard-frame";
import { useTenantApi } from "../context";
import { personaName } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { keys, useArbiters, useCrew, usePersonas } from "../queries";

type KnownCrewPicker = Exclude<CrewPicker, { kind: "Unrecognised" }>;

interface MemberDraft {
  id: string;
  personaId: string;
  model: string;
  description: string;
}

const memberDraftOf = (member: CrewMember, id: string): MemberDraft => ({
  id,
  personaId: member.personaId,
  model: member.model,
  description: member.description,
});

const duplicateMember = (members: MemberDraft[]): boolean =>
  new Set(members.map((member) => `${member.personaId} ${member.model}`)).size !== members.length;

interface CrewErrors {
  name: string | null;
  members: string | null;
  memberFields: (string | null)[];
  picker: string | null;
}

const payloadErrors = (
  name: string,
  foremanPersonaId: string,
  members: MemberDraft[],
  picker: KnownCrewPicker,
  arbiters: Arbiter[],
): CrewErrors => {
  const fields = {
    name: name.trim(),
    foremanPersonaId,
    members: members.map((member) => ({
      personaId: member.personaId.trim(),
      model: member.model.trim(),
      description: member.description.trim(),
    })),
    picker,
  };
  const parsed = CrewCreateSchema.safeParse(fields);
  const errors: CrewErrors = { name: null, members: null, memberFields: members.map(() => null), picker: null };
  if (fields.name === "") errors.name = "A crew needs a name.";
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      if (issue.path[0] === "name" && errors.name === null) errors.name = issue.message;
    }
  }
  if (members.length < 1 || members.length > 100) errors.members = "A crew holds 1 to 100 members.";
  members.forEach((member, index) => {
    const problems = [
      member.personaId.trim() === "" ? "a persona" : null,
      member.model.trim() === "" ? "a model ID" : null,
      member.description.trim() === "" ? "a description" : null,
    ].filter((item) => item !== null);
    if (problems.length > 0) errors.memberFields[index] = `Member ${index + 1} needs ${problems.join(", ")}.`;
  });
  if (picker.kind === "Arbiter" && !arbiters.some((arbiter) => arbiter.arbiterId === picker.arbiterId)) {
    errors.picker = "That arbiter no longer exists. Pick another arbiter or the foreman.";
  }
  return errors;
};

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
      requireName={crew.name}
      mutation={remove}
      refusalActions={null}
      onConfirm={() => remove.mutate()}
    />
  );
};

const MemberRow = ({
  draft,
  error,
  disabled,
  personas,
  onChange,
  onRemove,
}: {
  draft: MemberDraft;
  error: string | null;
  disabled: boolean;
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
          disabled={disabled}
          onChange={(event) => onChange({ ...draft, personaId: event.target.value })}
        >
          {personas.map((persona) => (
            <option key={persona.personaId} value={persona.personaId}>
              {persona.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field id={ids.model} label="Model" error={null} hint="The model ID the harness runs.">
        <Input
          id={ids.model}
          value={draft.model}
          placeholder="Model ID"
          disabled={disabled}
          onChange={(event) => onChange({ ...draft, model: event.target.value })}
        />
      </Field>
      <Field id={ids.description} label="Description" error={error} hint={null}>
        <Input
          id={ids.description}
          value={draft.description}
          disabled={disabled}
          onChange={(event) => onChange({ ...draft, description: event.target.value })}
        />
      </Field>
      <div className="flex items-end">
        <Button variant="outline" size="icon" aria-label="Remove member" disabled={disabled} onClick={onRemove}>
          <XIcon aria-hidden />
        </Button>
      </div>
    </div>
  );
};

const CrewForm = ({
  tenantId,
  crew,
  initialPicker,
  personas,
  arbiters,
}: {
  tenantId: string;
  crew: Crew | null;
  initialPicker: KnownCrewPicker;
  personas: Persona[];
  arbiters: Arbiter[];
}) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const ids = { name: useId(), foreman: useId(), picker: useId(), arbiter: useId() };
  const nextMemberId = useRef(0);
  const freshId = (): string => {
    nextMemberId.current += 1;
    return `member-${nextMemberId.current}`;
  };
  const [name, setName] = useState(crew?.name ?? "");
  const [foremanPersonaId, setForemanPersonaId] = useState(crew?.foremanPersonaId ?? personas[0]?.personaId ?? "");
  const [members, setMembers] = useState<MemberDraft[]>(() =>
    (crew?.members ?? []).map((member) => memberDraftOf(member, freshId())),
  );
  const [picker, setPicker] = useState<KnownCrewPicker>(initialPicker);
  const [dirty, setDirty] = useState(false);
  const guard = useUnsavedGuard(dirty);
  const repeated = duplicateMember(members);
  const errors = payloadErrors(name, foremanPersonaId, members, picker, arbiters);
  const hasErrors =
    errors.name !== null || errors.members !== null || errors.picker !== null || errors.memberFields.some(Boolean);

  const edit = (apply: () => void) => {
    apply();
    setDirty(true);
    save.reset();
  };
  const editMember = (id: string, draft: MemberDraft) =>
    edit(() => setMembers((current) => current.map((item) => (item.id === id ? draft : item))));
  const addMember = () =>
    edit(() =>
      setMembers((current) => [
        ...current,
        { id: freshId(), personaId: personas[0]?.personaId ?? "", model: "", description: "" },
      ]),
    );
  const removeMember = (id: string) => edit(() => setMembers((current) => current.filter((item) => item.id !== id)));

  const save = useMutation({
    mutationFn: (): Promise<Crew> => {
      const fields = {
        name: name.trim(),
        foremanPersonaId,
        members: members.map((member) => ({
          personaId: member.personaId.trim(),
          model: member.model.trim(),
          description: member.description.trim(),
        })),
        picker,
      };
      const parsed = CrewCreateSchema.safeParse(fields);
      if (!parsed.success) throw new Error(parsed.error.issues.map((issue) => issue.message).join(" "));
      if (crew === null) return api.createCrew(fields);
      return api.updateCrew(crew.crewId, fields);
    },
    onSuccess: (saved) => {
      setName(saved.name);
      setForemanPersonaId(saved.foremanPersonaId);
      setMembers(saved.members.map((member) => memberDraftOf(member, freshId())));
      setPicker(
        saved.picker.kind === "Arbiter" ? { kind: "Arbiter", arbiterId: saved.picker.arbiterId } : { kind: "Foreman" },
      );
      setDirty(false);
      guard.release();
      queryClient.setQueryData(keys.crew(tenantId, saved.crewId), saved);
      void queryClient.invalidateQueries({ queryKey: keys.crews(tenantId) });
      toast(crew === null ? `${saved.name} created.` : `${saved.name} saved.`);
      void navigate({
        to: "/t/$tenantId/personas/crews/$crewId",
        params: { tenantId, crewId: saved.crewId },
      });
    },
  });
  const busy = save.isPending;

  return (
    <>
      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Crew</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Field id={ids.name} label="Name" error={dirty ? errors.name : null} hint={null}>
              <Input
                id={ids.name}
                value={name}
                disabled={busy}
                onChange={(event) => edit(() => setName(event.target.value))}
              />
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
                disabled={busy}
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
              error={dirty ? errors.picker : null}
              hint="The foreman decides, or the chosen arbiter rules between the members."
            >
              <NativeSelect
                id={ids.picker}
                value={picker.kind}
                disabled={busy}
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
                  disabled={busy}
                  onChange={(event) => edit(() => setPicker({ kind: "Arbiter", arbiterId: event.target.value }))}
                >
                  {picker.arbiterId !== "" && !arbiters.some((arbiter) => arbiter.arbiterId === picker.arbiterId) && (
                    <option value={picker.arbiterId}>Missing arbiter {picker.arbiterId}</option>
                  )}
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
            {dirty && errors.members !== null && (
              <p role="alert" className="text-xs font-semibold text-destructive">
                {errors.members}
              </p>
            )}
            {members.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No members yet. A crew without members has no one to pick between.
              </p>
            )}
            {members.map((member, index) => (
              <MemberRow
                key={member.id}
                draft={member}
                error={dirty ? (errors.memberFields[index] ?? null) : null}
                disabled={busy}
                personas={personas}
                onChange={(draft) => editMember(member.id, draft)}
                onRemove={() => removeMember(member.id)}
              />
            ))}
            <div>
              <Button variant="outline" size="sm" disabled={busy} onClick={addMember}>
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
        {save.isError && <ProblemBlock error={save.error} />}
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={busy || repeated || hasErrors} onClick={() => save.mutate()}>
            {busy ? "Saving..." : crew === null ? "Create crew" : "Save"}
          </Button>
          <Button
            variant="outline"
            render={
              <Link
                to={crew === null ? "/t/$tenantId/personas/crews" : "/t/$tenantId/personas/crews/$crewId"}
                params={crew === null ? { tenantId } : { tenantId, crewId: crew.crewId }}
              />
            }
          >
            Cancel
          </Button>
        </div>
      </div>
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

const crewCrumb = (tenantId: string) => (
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
);

interface MemberRow {
  member: CrewMember;
  personaName: string;
}

const memberColumn = createColumnHelper<MemberRow>();

const CrewData = ({
  tenantId,
  personas,
  arbiters,
  crew,
}: {
  tenantId: string;
  personas: Persona[];
  arbiters: Arbiter[];
  crew: Crew;
}) => {
  const pickerLabel = (): string => {
    const picker = crew.picker;
    if (picker.kind === "Foreman") return "Foreman";
    if (picker.kind !== "Arbiter") return UNRECOGNISED_LABEL;
    return arbiters.find((arbiter) => arbiter.arbiterId === picker.arbiterId)?.name ?? picker.arbiterId;
  };
  const memberRows = crew.members.map((member) => ({
    member,
    personaName: personaName(personas, member.personaId),
  }));
  const memberColumns = [
    memberColumn.display({
      id: "persona",
      header: "Persona",
      cell: ({ row }) => (
        <Link
          to="/t/$tenantId/personas/$personaId"
          params={{ tenantId, personaId: row.original.member.personaId }}
          search={{ file: [] }}
          className="wrap-anywhere hover:underline"
        >
          {row.original.personaName}
        </Link>
      ),
    }),
    memberColumn.display({
      id: "model",
      header: "Model",
      cell: ({ row }) => <span className="font-mono text-[13px] wrap-anywhere">{row.original.member.model}</span>,
    }),
    memberColumn.display({
      id: "description",
      header: "Description",
      cell: ({ row }) => (
        <span className="max-w-80 whitespace-normal break-words">{row.original.member.description}</span>
      ),
    }),
  ];
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Crew</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm">
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Foreman</span>
            <Link
              to="/t/$tenantId/personas/$personaId"
              params={{ tenantId, personaId: crew.foremanPersonaId }}
              search={{ file: [] }}
              className="wrap-anywhere hover:underline"
            >
              {personaName(personas, crew.foremanPersonaId)}
            </Link>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Picks between</span>
            <span>{pickerLabel()}</span>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
        </CardHeader>
        <CardContent>
          <ResourceTable
            rows={memberRows}
            columns={memberColumns}
            keyOf={(row) => `${row.member.personaId}-${row.member.model}`}
            mobileCell={{ persona: "primary" }}
            noun="member"
          />
        </CardContent>
      </Card>
    </div>
  );
};

export const NewCrewScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/personas/crews/new" });
  const personas = usePersonas(tenantId);
  const arbiters = useArbiters(tenantId);
  const body = (): ReactNode => {
    if (personas.isError) return <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />;
    if (arbiters.isError) return <ProblemBlock error={arbiters.error} onRetry={() => void arbiters.refetch()} />;
    if (personas.isPending || arbiters.isPending) return <FormSkeleton />;
    return (
      <CrewForm
        tenantId={tenantId}
        crew={null}
        initialPicker={{ kind: "Foreman" }}
        personas={personas.data}
        arbiters={arbiters.data}
      />
    );
  };
  return (
    <WizardFrame
      title="New crew"
      crumb={
        <Link to="/t/$tenantId/personas/crews" params={{ tenantId }} className="hover:underline">
          Crews /
        </Link>
      }
    >
      {body()}
    </WizardFrame>
  );
};

export const EditCrewScreen = () => {
  const { tenantId, crewId } = useParams({ from: "/t/$tenantId/personas/crews/$crewId/edit" });
  const crew = useCrew(tenantId, crewId);
  const personas = usePersonas(tenantId);
  const arbiters = useArbiters(tenantId);
  const picker = crew.data?.picker;
  if (crew.isError) {
    return (
      <>
        <PageHeader title="Crew" crumb={crewCrumb(tenantId)} />
        <ProblemBlock error={crew.error} onRetry={() => void crew.refetch()} />
      </>
    );
  }
  if (crew.isPending || picker === undefined) {
    return (
      <>
        <PageHeader title="Crew" crumb={crewCrumb(tenantId)} />
        <FormSkeleton />
      </>
    );
  }
  if (picker.kind !== "Foreman" && picker.kind !== "Arbiter") {
    return (
      <>
        <PageHeader title={crew.data.name} crumb={crewCrumb(tenantId)} />
        <ProblemCard wording={UNRECOGNISED_EDIT} />
      </>
    );
  }
  if (personas.isError) return <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />;
  if (arbiters.isError) return <ProblemBlock error={arbiters.error} onRetry={() => void arbiters.refetch()} />;
  if (personas.isPending || arbiters.isPending) return <FormSkeleton />;
  return (
    <>
      <PageHeader title={`Edit ${crew.data.name}`} crumb={crewCrumb(tenantId)} />
      <CrewForm
        key={`${crew.data.crewId}-${crew.data.updatedAt}`}
        tenantId={tenantId}
        crew={crew.data}
        initialPicker={picker}
        personas={personas.data}
        arbiters={arbiters.data}
      />
    </>
  );
};

export const CrewScreen = () => {
  const { tenantId, crewId } = useParams({ from: "/t/$tenantId/personas/crews/$crewId" });
  const crew = useCrew(tenantId, crewId);
  const personas = usePersonas(tenantId);
  const arbiters = useArbiters(tenantId);
  const picker = crew.data?.picker;
  if (crew.isError) {
    return (
      <>
        <PageHeader title="Crew" crumb={crewCrumb(tenantId)} />
        <ProblemBlock error={crew.error} onRetry={() => void crew.refetch()} />
      </>
    );
  }
  if (crew.isPending || picker === undefined) {
    return (
      <>
        <PageHeader title="Crew" crumb={crewCrumb(tenantId)} />
        <div className="grid gap-6" aria-busy>
          <Card>
            <CardHeader>
              <Skeleton className="h-6 w-24" />
            </CardHeader>
            <CardContent className="grid gap-2">
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-2/3" />
            </CardContent>
          </Card>
          <TableSkeleton rows={3} />
        </div>
      </>
    );
  }
  if (picker.kind !== "Foreman" && picker.kind !== "Arbiter") {
    return (
      <>
        <PageHeader title={crew.data.name} crumb={crewCrumb(tenantId)} />
        <ProblemCard wording={UNRECOGNISED_EDIT} />
      </>
    );
  }
  return (
    <>
      <PageHeader
        title={crew.data.name}
        crumb={crewCrumb(tenantId)}
        actions={
          <>
            <Button
              variant="outline"
              render={
                <Link to="/t/$tenantId/personas/crews/$crewId/edit" params={{ tenantId, crewId: crew.data.crewId }} />
              }
            >
              Edit
            </Button>
            <Button variant="destructive" render={<Link to="." hash="delete" />}>
              Delete
            </Button>
          </>
        }
      />
      {personas.isError && <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />}
      {arbiters.isError && <ProblemBlock error={arbiters.error} onRetry={() => void arbiters.refetch()} />}
      <CrewData tenantId={tenantId} personas={personas.data ?? []} arbiters={arbiters.data ?? []} crew={crew.data} />
      <DeleteCrewDialog tenantId={tenantId} crew={crew.data} />
    </>
  );
};
