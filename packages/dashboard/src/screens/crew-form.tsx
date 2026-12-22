import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { CrewCreateSchema } from "@tumpel/schemas";
import { PlusIcon, XIcon } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { type Arbiter, type Crew, type CrewMember, type CrewPicker, failureOf, type PersonaSummary } from "../api/port";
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
import { createCheckReport, SaveFeedback } from "../components/uncertain-save";
import { useUnsavedGuard } from "../components/unsaved-guard";
import { WizardFrame } from "../components/wizard-frame";
import { useTenantApi } from "../context";
import { formatTime, personaName } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { keys, useArbiters, useCrew, usePersonas } from "../queries";
import { typedModel } from "../typed-model";

type KnownCrewPicker = Exclude<CrewPicker, { kind: "Unrecognised" }>;

interface MemberDraft {
  id: string;
  personaId: string;
  model: string;
  description: string;
}

interface CrewDraft {
  name: string;
  foremanPersonaId: string;
  members: MemberDraft[];
  picker: KnownCrewPicker;
}

const DISPLAY_NAME_LIMIT = 100;
const MODEL_NAME_LIMIT = 200;
const SUMMARY_LIMIT = 1024;
const CREW_MEMBERS_MIN = 1;
const CREW_MEMBERS_MAX = 100;

interface CrewErrors {
  name: string | null;
  foreman: string | null;
  members: string | null;
  memberFields: (string | null)[];
  picker: string | null;
}

type CrewParse = ReturnType<typeof CrewCreateSchema.safeParse>;

interface CrewValidation {
  parsed: CrewParse;
  errors: CrewErrors;
}

const validateDraft = (draft: CrewDraft, arbiters: Arbiter[]): CrewValidation => {
  const fields = {
    name: draft.name.trim(),
    foremanPersonaId: draft.foremanPersonaId,
    members: draft.members.map((member) => ({
      personaId: member.personaId.trim(),
      model: typedModel(member.model),
      description: member.description.trim(),
    })),
    picker: draft.picker,
  };
  const parsed = CrewCreateSchema.safeParse(fields);
  const errors: CrewErrors = {
    name: null,
    foreman: null,
    members: null,
    memberFields: draft.members.map(() => null),
    picker: null,
  };
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const [root, index] = issue.path;
      if (root === "name" && errors.name === null) errors.name = issue.message;
      else if (root === "foremanPersonaId" && errors.foreman === null) errors.foreman = issue.message;
      else if (root === "members" && typeof index === "number" && errors.memberFields[index] === null)
        errors.memberFields[index] = issue.message;
      else if (root === "members" && errors.members === null) errors.members = issue.message;
      else if (root === "picker" && errors.picker === null) errors.picker = issue.message;
    }
  }
  if (fields.name === "") errors.name ??= "A crew needs a name.";
  else if (fields.name.length > DISPLAY_NAME_LIMIT)
    errors.name ??= `A name holds at most ${DISPLAY_NAME_LIMIT} characters.`;
  if (fields.foremanPersonaId === "") errors.foreman ??= "Pick a foreman.";
  if (draft.members.length < CREW_MEMBERS_MIN || draft.members.length > CREW_MEMBERS_MAX)
    errors.members = `A crew holds ${CREW_MEMBERS_MIN} to ${CREW_MEMBERS_MAX} members.`;
  draft.members.forEach((member, index) => {
    const model = member.model.trim();
    const description = member.description.trim();
    const problems = [
      member.personaId.trim() === "" ? "a persona" : null,
      model.length > MODEL_NAME_LIMIT ? `a model ID of at most ${MODEL_NAME_LIMIT} characters` : null,
      description === ""
        ? "a description"
        : description.length > SUMMARY_LIMIT
          ? `a description of at most ${SUMMARY_LIMIT} characters`
          : null,
    ].filter((item) => item !== null);
    if (problems.length > 0) errors.memberFields[index] ??= `Member ${index + 1} needs ${problems.join(", ")}.`;
  });
  const picker = draft.picker;
  if (picker.kind === "Arbiter" && !arbiters.some((arbiter) => arbiter.arbiterId === picker.arbiterId))
    errors.picker = "That arbiter no longer exists. Pick another arbiter or the foreman.";
  return { parsed, errors };
};

const hasCrewErrors = (errors: CrewErrors): boolean =>
  errors.name !== null ||
  errors.foreman !== null ||
  errors.members !== null ||
  errors.picker !== null ||
  errors.memberFields.some((error) => error !== null);

const duplicateMember = (members: MemberDraft[]): boolean =>
  new Set(members.map((member) => `${member.personaId} ${member.model.trim()}`)).size !== members.length;

const useCrewDraft = (crew: Crew | null, initialPicker: KnownCrewPicker, personas: PersonaSummary[]) => {
  const nextId = useRef(0);
  const freshId = (): string => {
    nextId.current += 1;
    return `member-${nextId.current}`;
  };
  const [draft, setDraft] = useState<CrewDraft>(() =>
    crew === null
      ? { name: "", foremanPersonaId: personas[0]?.personaId ?? "", members: [], picker: initialPicker }
      : {
          name: crew.name,
          foremanPersonaId: crew.foremanPersonaId,
          members: crew.members.map((member) => ({
            id: freshId(),
            personaId: member.personaId,
            model: member.model ?? "",
            description: member.description,
          })),
          picker: initialPicker,
        },
  );
  const [dirty, setDirty] = useState(false);
  const guard = useUnsavedGuard(dirty);
  const edit = (apply: (current: CrewDraft) => CrewDraft) => {
    setDraft(apply);
    setDirty(true);
  };
  return { draft, edit, dirty, setDirty, guard, freshId };
};

const useCrewSave = (
  tenantId: string,
  crew: Crew | null,
  parsedRef: { current: CrewParse },
  onSaved: (saved: Crew) => void,
) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const [unknownSave, setUnknownSave] = useState(false);
  const submitted = useRef({ name: "", updatedAt: crew?.updatedAt ?? 0 });
  const save = useMutation({
    mutationFn: (): Promise<Crew> => {
      const parsed = parsedRef.current;
      if (!parsed.success) throw new Error(parsed.error.issues.map((issue) => issue.message).join(" "));
      submitted.current = { name: parsed.data.name, updatedAt: crew?.updatedAt ?? 0 };
      return crew === null ? api.createCrew(parsed.data) : api.updateCrew(crew.crewId, parsed.data);
    },
    onSuccess: (saved) => {
      setUnknownSave(false);
      queryClient.setQueryData(keys.crew(tenantId, saved.crewId), saved);
      void queryClient.invalidateQueries({ queryKey: keys.crews(tenantId) });
      toast(crew === null ? `${saved.name} created.` : `${saved.name} saved.`);
      onSaved(saved);
    },
    onError: (error) => {
      if (failureOf(error).kind !== "Problem") setUnknownSave(true);
    },
  });
  const check = useMutation({
    mutationFn: async (): Promise<string> => {
      const { name, updatedAt } = submitted.current;
      if (crew === null) {
        const stored = await api.listCrews();
        queryClient.setQueryData(keys.crews(tenantId), stored);
        return createCheckReport("crew", "crews", name, stored.filter((item) => item.name === name).length);
      }
      const stored = await api.getCrew(crew.crewId);
      queryClient.setQueryData(keys.crew(tenantId, crew.crewId), stored);
      return stored.updatedAt === updatedAt
        ? "The stored crew is unchanged, so the save did not land. You can save again."
        : `The stored crew changed at ${formatTime(stored.updatedAt)}, so the save may have landed. Check it before saving again.`;
    },
    onSuccess: () => setUnknownSave(false),
  });
  return { save, busy: save.isPending, unknownSave, check };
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
  personas: PersonaSummary[];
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
      <Field id={ids.model} label="Model (optional)" error={null} hint={null}>
        <Input
          id={ids.model}
          value={draft.model}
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

const CrewFields = ({
  draft,
  errors,
  showErrors,
  disabled,
  personas,
  arbiters,
  onEdit,
  freshId,
}: {
  draft: CrewDraft;
  errors: CrewErrors;
  showErrors: boolean;
  disabled: boolean;
  personas: PersonaSummary[];
  arbiters: Arbiter[];
  onEdit: (apply: (current: CrewDraft) => CrewDraft) => void;
  freshId: () => string;
}) => {
  const ids = { name: useId(), foreman: useId(), picker: useId(), arbiter: useId() };
  const picker = draft.picker;
  const pickerError = errors.picker;
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Crew</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field id={ids.name} label="Name" error={showErrors ? errors.name : null} hint={null}>
            <Input
              id={ids.name}
              value={draft.name}
              disabled={disabled}
              onChange={(event) => onEdit((current) => ({ ...current, name: event.target.value }))}
            />
          </Field>
          <Field
            id={ids.foreman}
            label="Foreman"
            error={showErrors ? errors.foreman : null}
            hint={
              personas.length === 0
                ? "No persona yet. Create one under Personas first."
                : "The persona that leads the crew."
            }
          >
            <NativeSelect
              id={ids.foreman}
              value={draft.foremanPersonaId}
              disabled={disabled}
              onChange={(event) => onEdit((current) => ({ ...current, foremanPersonaId: event.target.value }))}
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
            error={pickerError}
            hint="The foreman decides, or the chosen arbiter rules between the members."
          >
            <NativeSelect
              id={ids.picker}
              value={picker.kind}
              disabled={disabled}
              onChange={(event) =>
                onEdit((current) => ({
                  ...current,
                  picker:
                    event.target.value === "Arbiter"
                      ? { kind: "Arbiter", arbiterId: arbiters[0]?.arbiterId ?? "" }
                      : { kind: "Foreman" },
                }))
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
              error={pickerError}
              hint={arbiters.length === 0 ? "No arbiter yet. Create one under Harnesses first." : null}
            >
              <NativeSelect
                id={ids.arbiter}
                value={picker.kind === "Arbiter" ? picker.arbiterId : ""}
                disabled={disabled}
                onChange={(event) =>
                  onEdit((current) => ({
                    ...current,
                    picker: { kind: "Arbiter", arbiterId: event.target.value },
                  }))
                }
              >
                {picker.kind === "Arbiter" &&
                  picker.arbiterId !== "" &&
                  !arbiters.some((arbiter) => arbiter.arbiterId === picker.arbiterId) && (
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
          <p className="text-sm text-muted-foreground">
            Leave a member's model empty to run the model in its persona's settings file, or the harness's default when
            the file names none.
          </p>
        </CardHeader>
        <CardContent className="grid gap-3">
          {showErrors && errors.members !== null && (
            <p role="alert" className="text-xs font-semibold text-destructive">
              {errors.members}
            </p>
          )}
          {draft.members.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No members yet. A crew without members has no one to pick between.
            </p>
          )}
          {draft.members.map((member, index) => (
            <MemberRow
              key={member.id}
              draft={member}
              error={showErrors ? (errors.memberFields[index] ?? null) : null}
              disabled={disabled}
              personas={personas}
              onChange={(next) =>
                onEdit((current) => ({
                  ...current,
                  members: current.members.map((item) => (item.id === member.id ? next : item)),
                }))
              }
              onRemove={() =>
                onEdit((current) => ({
                  ...current,
                  members: current.members.filter((item) => item.id !== member.id),
                }))
              }
            />
          ))}
          <div>
            <Button
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={() =>
                onEdit((current) => ({
                  ...current,
                  members: [
                    ...current.members,
                    { id: freshId(), personaId: personas[0]?.personaId ?? "", model: "", description: "" },
                  ],
                }))
              }
            >
              <PlusIcon aria-hidden /> Add member
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

const CrewEditor = ({
  tenantId,
  crew,
  initialPicker,
  personas,
  arbiters,
  onSaved,
  onCancel,
}: {
  tenantId: string;
  crew: Crew | null;
  initialPicker: KnownCrewPicker;
  personas: PersonaSummary[];
  arbiters: Arbiter[];
  onSaved: (saved: Crew) => void;
  onCancel: () => void;
}) => {
  const { draft, edit, dirty, setDirty, guard, freshId } = useCrewDraft(crew, initialPicker, personas);
  const { parsed, errors } = useMemo(() => validateDraft(draft, arbiters), [draft, arbiters]);
  const parsedRef = useRef(parsed);
  parsedRef.current = parsed;
  const { save, busy, unknownSave, check } = useCrewSave(tenantId, crew, parsedRef, (saved) => {
    setDirty(false);
    guard.release();
    onSaved(saved);
  });
  const repeated = duplicateMember(draft.members);
  const invalid = hasCrewErrors(errors) || repeated;
  const storedUnknown = crew !== null && crew.picker.kind !== "Foreman" && crew.picker.kind !== "Arbiter";
  return (
    <>
      {storedUnknown && <ProblemCard wording={UNRECOGNISED_EDIT} />}
      <CrewFields
        draft={draft}
        errors={errors}
        showErrors={dirty}
        disabled={busy}
        personas={personas}
        arbiters={arbiters}
        onEdit={(apply) => {
          edit(apply);
          save.reset();
        }}
        freshId={freshId}
      />
      <div className="mt-6 grid gap-3">
        {repeated && (
          <ProblemCard
            wording={{
              title: "A persona and model pair repeats",
              detail:
                "Two members share a persona and a model, or a persona and no model. The API refuses a crew where a pair repeats.",
              fix: "Change a model or remove the repeated member, then save.",
            }}
          />
        )}
        <SaveFeedback save={save} unknownSave={unknownSave} check={check} noun="crew" />
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={busy || unknownSave || invalid || storedUnknown} onClick={() => save.mutate()}>
            {busy ? "Saving..." : crew === null ? "Create crew" : "Save"}
          </Button>
          <Button variant="outline" onClick={onCancel}>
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
  personas: PersonaSummary[];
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
      cell: ({ row }) =>
        row.original.member.model === undefined ? (
          <span className="text-muted-foreground">Follows the persona</span>
        ) : (
          <span className="font-mono text-[13px] wrap-anywhere">{row.original.member.model}</span>
        ),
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
    <div className="grid content-start gap-6">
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

const CrewReview = ({
  draft,
  personas,
  arbiters,
}: {
  draft: CrewDraft;
  personas: PersonaSummary[];
  arbiters: Arbiter[];
}) => {
  const pickerLabel = (): string => {
    const picker = draft.picker;
    if (picker.kind === "Foreman") return "Foreman";
    return arbiters.find((arbiter) => arbiter.arbiterId === picker.arbiterId)?.name ?? picker.arbiterId;
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Review the crew</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2 text-sm">
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Name</span>
          <span className="wrap-anywhere">{draft.name.trim()}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Foreman</span>
          <span className="wrap-anywhere">{personaName(personas, draft.foremanPersonaId)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Picks between</span>
          <span>{pickerLabel()}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Members</span>
          <span>
            {draft.members.length} {draft.members.length === 1 ? "member" : "members"}
          </span>
        </div>
        <ul className="grid gap-1">
          {draft.members.map((member) => (
            <li key={member.id} className="rounded-md border px-3 py-2 text-xs">
              {personaName(personas, member.personaId)} on {typedModel(member.model) ?? "the persona's model"}:{" "}
              {member.description.trim() || "no description"}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
};

const NewCrewWizard = ({
  tenantId,
  personas,
  arbiters,
}: {
  tenantId: string;
  personas: PersonaSummary[];
  arbiters: Arbiter[];
}) => {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const { draft, edit, dirty, setDirty, guard, freshId } = useCrewDraft(null, { kind: "Foreman" }, personas);
  const { parsed, errors } = useMemo(() => validateDraft(draft, arbiters), [draft, arbiters]);
  const parsedRef = useRef(parsed);
  parsedRef.current = parsed;
  const { save, busy, unknownSave, check } = useCrewSave(tenantId, null, parsedRef, (saved) => {
    setDirty(false);
    guard.release();
    void navigate({
      to: "/t/$tenantId/personas/crews/$crewId",
      params: { tenantId, crewId: saved.crewId },
    });
  });
  const repeated = duplicateMember(draft.members);
  const invalid = hasCrewErrors(errors) || repeated;
  return (
    <WizardFrame
      title="New crew"
      step={step}
      total={2}
      crumb={
        <Link to="/t/$tenantId/personas/crews" params={{ tenantId }} className="hover:underline">
          Crews /
        </Link>
      }
    >
      {step === 1 ? (
        <>
          <CrewFields
            draft={draft}
            errors={errors}
            showErrors={dirty}
            disabled={busy}
            personas={personas}
            arbiters={arbiters}
            onEdit={(apply) => {
              edit(apply);
              save.reset();
            }}
            freshId={freshId}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={busy || invalid} onClick={() => setStep(2)}>
              Review
            </Button>
            <Button variant="outline" render={<Link to="/t/$tenantId/personas/crews" params={{ tenantId }} />}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <>
          <CrewReview draft={draft} personas={personas} arbiters={arbiters} />
          <div className="grid gap-3">
            {repeated && (
              <ProblemCard
                wording={{
                  title: "A persona and model pair repeats",
                  detail:
                    "Two members share a persona and a model, or a persona and no model. The API refuses a crew where a pair repeats.",
                  fix: "Go back, change a model or remove the repeated member.",
                }}
              />
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button disabled={busy || unknownSave || invalid} onClick={() => save.mutate()}>
                {busy ? "Creating..." : "Create crew"}
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => setStep(1)}>
                Back
              </Button>
            </div>
          </div>
        </>
      )}
      <SaveFeedback save={save} unknownSave={unknownSave} check={check} noun="crew" />
      {guard.dialog}
    </WizardFrame>
  );
};

export const NewCrewScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/personas/crews/new" });
  const personas = usePersonas(tenantId);
  const arbiters = useArbiters(tenantId);
  if (personas.data === undefined || arbiters.data === undefined) {
    if (personas.isError) return <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />;
    if (arbiters.isError) return <ProblemBlock error={arbiters.error} onRetry={() => void arbiters.refetch()} />;
    return (
      <WizardFrame
        title="New crew"
        step={1}
        total={2}
        crumb={
          <Link to="/t/$tenantId/personas/crews" params={{ tenantId }} className="hover:underline">
            Crews /
          </Link>
        }
      >
        <FormSkeleton />
      </WizardFrame>
    );
  }
  return (
    <>
      {personas.isError && <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />}
      {arbiters.isError && <ProblemBlock error={arbiters.error} onRetry={() => void arbiters.refetch()} />}
      <NewCrewWizard tenantId={tenantId} personas={personas.data} arbiters={arbiters.data} />
    </>
  );
};

export const EditCrewScreen = () => {
  const { tenantId, crewId } = useParams({ from: "/t/$tenantId/personas/crews/$crewId/edit" });
  const navigate = useNavigate();
  const crew = useCrew(tenantId, crewId);
  const personas = usePersonas(tenantId);
  const arbiters = useArbiters(tenantId);
  const picker = crew.data?.picker;
  const [remembered, setRemembered] = useState<{ crewId: string; picker: KnownCrewPicker } | null>(null);
  const editPicker = remembered?.crewId === crewId ? remembered.picker : null;
  if (editPicker === null && picker !== undefined && (picker.kind === "Foreman" || picker.kind === "Arbiter"))
    setRemembered({ crewId, picker });
  if (crew.data === undefined) {
    return (
      <>
        <PageHeader title="Crew" crumb={crewCrumb(tenantId)} />
        {crew.isError ? <ProblemBlock error={crew.error} onRetry={() => void crew.refetch()} /> : <FormSkeleton />}
      </>
    );
  }
  if (editPicker === null) {
    return (
      <>
        <PageHeader title={crew.data.name} crumb={crewCrumb(tenantId)} />
        <ProblemCard wording={UNRECOGNISED_EDIT} />
      </>
    );
  }
  return (
    <>
      <PageHeader title={`Edit ${crew.data.name}`} crumb={crewCrumb(tenantId)} />
      {crew.isError && <ProblemBlock error={crew.error} onRetry={() => void crew.refetch()} />}
      {personas.isError && <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />}
      {arbiters.isError && <ProblemBlock error={arbiters.error} onRetry={() => void arbiters.refetch()} />}
      {(personas.isPending || arbiters.isPending) && <FormSkeleton />}
      {!personas.isPending && !arbiters.isPending && (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_24rem]">
          <CrewEditor
            key={crew.data.crewId}
            tenantId={tenantId}
            crew={crew.data}
            initialPicker={editPicker}
            personas={personas.data ?? []}
            arbiters={arbiters.data ?? []}
            onSaved={(saved) =>
              void navigate({
                to: "/t/$tenantId/personas/crews/$crewId",
                params: { tenantId, crewId: saved.crewId },
              })
            }
            onCancel={() =>
              void navigate({
                to: "/t/$tenantId/personas/crews/$crewId",
                params: { tenantId, crewId: crew.data.crewId },
              })
            }
          />
          <CrewData
            tenantId={tenantId}
            personas={personas.data ?? []}
            arbiters={arbiters.data ?? []}
            crew={crew.data}
          />
        </div>
      )}
    </>
  );
};

export const CrewScreen = () => {
  const { tenantId, crewId } = useParams({ from: "/t/$tenantId/personas/crews/$crewId" });
  const crew = useCrew(tenantId, crewId);
  const personas = usePersonas(tenantId);
  const arbiters = useArbiters(tenantId);
  const picker = crew.data?.picker;
  if (crew.data === undefined || picker === undefined) {
    return (
      <>
        <PageHeader title="Crew" crumb={crewCrumb(tenantId)} />
        {crew.isError ? (
          <ProblemBlock error={crew.error} onRetry={() => void crew.refetch()} />
        ) : (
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
        )}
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
      {crew.isError && <ProblemBlock error={crew.error} onRetry={() => void crew.refetch()} />}
      {personas.isError && <ProblemBlock error={personas.error} onRetry={() => void personas.refetch()} />}
      {arbiters.isError && <ProblemBlock error={arbiters.error} onRetry={() => void arbiters.refetch()} />}
      <CrewData tenantId={tenantId} personas={personas.data ?? []} arbiters={arbiters.data ?? []} crew={crew.data} />
      <DeleteCrewDialog tenantId={tenantId} crew={crew.data} />
    </>
  );
};
