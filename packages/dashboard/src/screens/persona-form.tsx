import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { PersonaFileLimit } from "@tumpel/schemas";
import { LoaderCircleIcon } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { toast } from "sonner";
import {
  type Connector,
  failureOf,
  type Harness,
  type HarnessCatalogEntry,
  type KnownPersona,
  PERSONA_FILE_MEDIA_TYPE,
  type Persona,
  type PersonaFileWrite,
  type SecretSet,
  type SessionLifecycleRead,
  type TumpelApi,
} from "../api/port";
import { UNRECOGNISED_EDIT } from "../api/wording";
import { catalogEntryOf, HARNESS_LABELS } from "../catalog";
import { ConfirmDialog } from "../components/confirm-dialog";
import { Field } from "../components/field";
import { PageHeader } from "../components/page-header";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { TEXT_LINK } from "../components/references";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Skeleton } from "../components/ui/skeleton";
import { Textarea } from "../components/ui/textarea";
import { useUnsavedGuard } from "../components/unsaved-guard";
import { useTenantApi } from "../context";
import { formatKib, knownPersona } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { cn } from "../lib";
import { keys, useConnectors, useHarnessCatalog, usePersona, useSecretSets, useSessionLifecycle } from "../queries";
import {
  draftError,
  draftsOf,
  inheritedOf,
  LIFECYCLE_KEYS,
  type LifecycleDrafts,
  LifecycleTimeoutFields,
  settingOf,
} from "./lifecycle-timeouts";
import {
  PersonaSecretSetsCard,
  RunsOn,
  SecretSetChoices,
  type SecretSetsSave,
  useSecretSetsSave,
} from "./persona-secret-sets";

type FileDraft =
  | { kind: "Stored"; file: KnownPersona["files"][number] }
  | { kind: "Changed"; bytes: Uint8Array<ArrayBuffer>; text: string; mediaType: string };

type Drafts = Record<string, FileDraft>;

interface Upload {
  path: string;
  sizeBytes: number;
}

const INLINE_FILE_BYTES = PersonaFileLimit.InlineFileBytes;
const PERSONA_BYTES = PersonaFileLimit.PersonaBytes;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const sizeOf = (draft: FileDraft): number => (draft.kind === "Stored" ? draft.file.sizeBytes : draft.bytes.byteLength);

const strictDecoder = new TextDecoder("utf-8", { fatal: true });

const storedText = (draft: FileDraft | undefined): string | null => {
  if (draft?.kind !== "Stored" || draft.file.source !== "Inline") return null;
  try {
    const text = strictDecoder.decode(Uint8Array.fromBase64(draft.file.content));
    return text.includes("\0") ? null : text;
  } catch {
    return null;
  }
};

const fileBlob = async (
  api: TumpelApi,
  personaId: string,
  path: string,
  file: KnownPersona["files"][number],
): Promise<Blob> => {
  if (file.source === "Inline") return new Blob([Uint8Array.fromBase64(file.content)]);
  if (Date.parse(file.downloadExpiresAt) > Date.now()) return api.getPersonaFile(file.downloadUrl, path);
  const fresh = (await api.getPersona(personaId)).files.find((item) => item.path === path);
  if (fresh?.source !== "Stored") throw new Error(`${path} is no longer a stored file of this persona.`);
  return api.getPersonaFile(fresh.downloadUrl, path);
};

const DownloadFile = ({
  tenantId,
  personaId,
  path,
  file,
}: {
  tenantId: string;
  personaId: string;
  path: string;
  file: KnownPersona["files"][number];
}) => {
  const api = useTenantApi(tenantId);
  const download = useMutation({
    mutationFn: async () => {
      const url = URL.createObjectURL(await fileBlob(api, personaId, path, file));
      const link = document.createElement("a");
      link.href = url;
      link.download = path.split("/").pop() ?? path;
      link.click();
      URL.revokeObjectURL(url);
    },
  });
  return (
    <>
      <button type="button" className="underline" onClick={() => download.mutate()}>
        Download the file
      </button>
      {download.isError && <ProblemBlock error={download.error} onRetry={() => download.mutate()} />}
    </>
  );
};

const mediaTypeOf = (draft: FileDraft | undefined): string => {
  if (draft === undefined) return PERSONA_FILE_MEDIA_TYPE;
  return draft.kind === "Stored" ? draft.file.mediaType : draft.mediaType;
};

const changed = (text: string, previous: FileDraft | undefined): FileDraft => {
  const bytes = new Uint8Array(encoder.encode(text));
  return { kind: "Changed", bytes, text, mediaType: mediaTypeOf(previous) };
};

const storedDrafts = (persona: KnownPersona | null): Drafts =>
  Object.fromEntries((persona?.files ?? []).map((file) => [file.path, { kind: "Stored", file } satisfies FileDraft]));

const writeFile = async (
  api: TumpelApi,
  path: string,
  draft: FileDraft,
  onUpload: (upload: Upload) => void,
): Promise<PersonaFileWrite> => {
  if (draft.kind === "Stored") {
    const { mediaType, digest, sizeBytes } = draft.file;
    return { source: "Stored", path, mediaType, digest, sizeBytes };
  }
  if (draft.bytes.byteLength <= INLINE_FILE_BYTES) {
    return { source: "Inline", path, mediaType: draft.mediaType, content: draft.bytes.toBase64() };
  }
  onUpload({ path, sizeBytes: draft.bytes.byteLength });
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", draft.bytes)).toHex();
  const upload = await api.uploadPersonaFile(digest, draft.bytes.byteLength);
  await api.putPersonaFile(upload, path, draft.bytes);
  return { source: "Stored", path, mediaType: draft.mediaType, digest, sizeBytes: draft.bytes.byteLength };
};

const FileMeter = ({ total }: { total: number }) => {
  const over = total > PERSONA_BYTES;
  return (
    <div className="grid gap-1">
      <div className="flex justify-between text-xs">
        <span className="font-semibold">Files</span>
        <span className={cn(over && "font-semibold text-destructive")}>
          {formatKib(total)} of {formatKib(PERSONA_BYTES)}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-muted">
        <div
          className={cn("h-1.5 rounded-full", over ? "bg-destructive" : "bg-primary")}
          style={{ width: `${Math.min(100, (total / PERSONA_BYTES) * 100)}%` }}
        />
      </div>
    </div>
  );
};

const fileStatus = (draft: FileDraft | undefined, upload: Upload | null, path: string, tooLarge: boolean): string => {
  if (draft === undefined) return "Not set";
  if (upload !== null && upload.path === path) return `${formatKib(sizeOf(draft))}, Uploading`;
  if (tooLarge) return `${formatKib(sizeOf(draft))}, Too large`;
  if (draft.kind === "Stored") return `${formatKib(draft.file.sizeBytes)}, Stored`;
  return `${formatKib(draft.bytes.byteLength)}, Changed`;
};

const FileEditor = ({
  tenantId,
  personaId,
  path,
  draft,
  upload,
  onChange,
  onClear,
}: {
  tenantId: string;
  personaId: string | null;
  path: string;
  draft: FileDraft | undefined;
  upload: Upload | null;
  onChange: (draft: FileDraft | undefined) => void;
  onClear: () => void;
}) => {
  const editorId = useId();
  const picker = useRef<HTMLInputElement>(null);
  const stored = storedText(draft);
  if (upload !== null) {
    return (
      <div
        className="flex min-h-64 items-center justify-center gap-2 rounded-md border bg-card p-4 text-sm wrap-anywhere"
        aria-live="polite"
      >
        <LoaderCircleIcon className="size-4 animate-spin" aria-hidden />
        Uploading {upload.path}, {formatKib(upload.sizeBytes)}...
      </div>
    );
  }
  return (
    <div className="grid gap-2">
      <label htmlFor={editorId} className="font-mono text-xs font-semibold wrap-anywhere">
        {path}
      </label>
      {draft?.kind === "Stored" && personaId !== null && (
        <div className="text-xs text-muted-foreground">
          Stored, {formatKib(draft.file.sizeBytes)}, sha256{" "}
          <span className="font-mono">{draft.file.digest.slice(0, 12)}</span>.{" "}
          {stored === null ? (
            <>
              <DownloadFile tenantId={tenantId} personaId={personaId} path={path} file={draft.file} />, or type below or
              upload a file to replace it.
            </>
          ) : (
            "Edit below or upload a file to replace it."
          )}
        </div>
      )}
      <Textarea
        id={editorId}
        className="min-h-64 p-3 font-mono text-[13px]"
        value={draft?.kind === "Changed" ? draft.text : (stored ?? "")}
        placeholder={draft?.kind === "Stored" ? "Type to replace the stored file" : "Type the file, or upload one"}
        onChange={(event) => onChange(changed(event.target.value, draft))}
        spellCheck={false}
      />
      <div className="flex gap-2">
        <input
          ref={picker}
          type="file"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file === undefined) return;
            void file.arrayBuffer().then((buffer) => {
              const bytes = new Uint8Array(buffer);
              onChange({ kind: "Changed", bytes, text: decoder.decode(bytes), mediaType: mediaTypeOf(draft) });
            });
          }}
        />
        <Button variant="outline" size="sm" onClick={() => picker.current?.click()}>
          Upload file
        </Button>
        <Button variant="outline" size="sm" disabled={draft === undefined} onClick={onClear}>
          Clear
        </Button>
      </div>
    </div>
  );
};

const DeletePersonaDialog = ({ tenantId, persona }: { tenantId: string; persona: Persona }) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const dialog = useHashDialog();
  const remove = useMutation({
    mutationFn: () => api.deletePersona(persona.personaId),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: keys.persona(tenantId, persona.personaId) });
      void queryClient.invalidateQueries({ queryKey: keys.personas(tenantId) });
      toast(`${persona.name} deleted.`);
      void navigate({ to: "/t/$tenantId/personas", params: { tenantId } });
    },
  });
  return (
    <ConfirmDialog
      open={dialog.isOpen("delete")}
      onClose={dialog.close}
      title={`Delete ${persona.name}?`}
      description="The persona and its files go. A persona that sessions ran on cannot be deleted; edit it instead."
      cancelLabel="Cancel"
      confirmLabel="Delete persona"
      pendingLabel="Deleting..."
      destructive
      confirmDisabled={false}
      mutation={remove}
      refusalActions={null}
      onConfirm={() => remove.mutate()}
    />
  );
};

const HarnessChangeDialog = ({
  change,
  onConfirm,
  onCancel,
}: {
  change: { harness: Harness; dropped: string[] };
  onConfirm: () => void;
  onCancel: () => void;
}) => (
  <ConfirmDialog
    open
    onClose={onCancel}
    title={`Switch to ${HARNESS_LABELS[change.harness]}?`}
    description={`${HARNESS_LABELS[change.harness]} reads no file at ${change.dropped.join(", ")}. Switching clears ${change.dropped.length === 1 ? "it" : "them"}.`}
    cancelLabel={`Keep ${change.dropped.length === 1 ? "the file" : "the files"}`}
    confirmLabel="Switch and clear"
    pendingLabel="Switch and clear"
    destructive
    confirmDisabled={false}
    mutation={null}
    refusalActions={null}
    onConfirm={onConfirm}
  />
);

const PersonaEditor = ({
  tenantId,
  persona,
  catalog,
  secretSets,
  connectors,
  lifecycle,
  initialHarness,
  openFile,
  secretSetsSave,
  onSaved,
}: {
  tenantId: string;
  persona: KnownPersona | null;
  catalog: HarnessCatalogEntry[];
  secretSets: SecretSet[];
  connectors: Connector[];
  lifecycle: SessionLifecycleRead;
  initialHarness: Harness;
  openFile: string | undefined;
  secretSetsSave: SecretSetsSave | null;
  onSaved: () => void;
}) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const ids = { name: useId(), harness: useId() };
  const [name, setName] = useState(persona?.name ?? "");
  const [chosenHarness, setHarness] = useState<Harness>(initialHarness);
  const harness = persona?.harness ?? chosenHarness;
  const [secretSetIds, setSecretSetIds] = useState<string[]>([]);
  const [connectorIds, setConnectorIds] = useState<string[]>(persona?.connectorIds ?? []);
  const [lifecycleDrafts, setLifecycleDrafts] = useState<LifecycleDrafts>(draftsOf(persona?.sessionLifecycle ?? {}));
  const [lifecycleTouched, setLifecycleTouched] = useState(false);
  const [drafts, setDrafts] = useState<Drafts>(() => storedDrafts(persona));
  const [dirty, setDirty] = useState(false);
  const [upload, setUpload] = useState<Upload | null>(null);
  const [harnessChange, setHarnessChange] = useState<{ harness: Harness; dropped: string[] } | null>(null);
  const guard = useUnsavedGuard(dirty);

  const harnesses = [...new Set(catalog.map((item) => item.harness).filter((item) => item !== "Unrecognised"))];
  const entry = catalogEntryOf(catalog, harness);
  const catalogPaths = entry?.personaFilePaths ?? [];
  const paths = [...catalogPaths, ...Object.keys(drafts).filter((path) => !catalogPaths.includes(path))];
  const selected = openFile !== undefined && paths.includes(openFile) ? openFile : paths[0];
  const total = Object.values(drafts).reduce((sum, draft) => sum + sizeOf(draft), 0);
  const tooBig = total > PERSONA_BYTES;
  const largest = Object.entries(drafts).sort(([, left], [, right]) => sizeOf(right) - sizeOf(left))[0]?.[0];
  const outsideCatalog = Object.keys(drafts).filter((path) => !catalogPaths.includes(path));
  const missing = [
    name.trim() === "" ? "a name" : null,
    persona === null && secretSetIds.length === 0 ? "a secret set" : null,
    LIFECYCLE_KEYS.some((key) => draftError(key, lifecycleDrafts[key]) !== null)
      ? "valid session lifecycle times"
      : null,
  ].filter((item) => item !== null);

  const edit = (apply: () => void) => {
    apply();
    setDirty(true);
    save.reset();
  };
  const selectFile = (path: string) =>
    void navigate({ to: ".", search: (search) => ({ ...search, file: [path] }), replace: true });
  const setDraft = (path: string, draft: FileDraft | undefined) =>
    edit(() =>
      setDrafts((current) => {
        const { [path]: _, ...rest } = current;
        return draft === undefined ? rest : { ...rest, [path]: draft };
      }),
    );
  const switchHarness = (next: Harness) => {
    const nextPaths = catalogEntryOf(catalog, next)?.personaFilePaths ?? [];
    edit(() => {
      setHarness(next);
      setDrafts((current) => Object.fromEntries(Object.entries(current).filter(([path]) => nextPaths.includes(path))));
    });
    setHarnessChange(null);
  };
  const askHarness = (next: Harness) => {
    const nextPaths = catalogEntryOf(catalog, next)?.personaFilePaths ?? [];
    const dropped = Object.keys(drafts).filter((path) => !nextPaths.includes(path));
    if (dropped.length === 0) switchHarness(next);
    else setHarnessChange({ harness: next, dropped });
  };

  const save = useMutation({
    mutationFn: async (): Promise<Persona> => {
      const files: PersonaFileWrite[] = [];
      for (const [path, draft] of Object.entries(drafts)) files.push(await writeFile(api, path, draft, setUpload));
      setUpload(null);
      const fields = {
        name: name.trim(),
        connectorIds,
        files,
      };
      const sessionLifecycle = settingOf(lifecycleDrafts);
      if (persona === null) {
        const [secretSetId = ""] = secretSetIds;
        return api.createPersona({ ...fields, secretSetId, secretSetIds, sessionLifecycle, harness: chosenHarness });
      }
      return api.updatePersona(persona.personaId, {
        ...fields,
        ...(lifecycleTouched ? { sessionLifecycle } : {}),
        tumpelMcp: persona.tumpelMcp,
        boxMemoryMib: persona.boxMemoryMib,
        boxDiskMib: persona.boxDiskMib,
      });
    },
    onSettled: () => setUpload(null),
    onSuccess: (saved) => {
      guard.release();
      onSaved();
      queryClient.setQueryData(keys.persona(tenantId, saved.personaId), saved);
      void queryClient.invalidateQueries({ queryKey: keys.personas(tenantId) });
      toast(persona === null ? `${saved.name} created.` : `${saved.name} saved.`);
      void navigate({
        to: "/t/$tenantId/personas/$personaId",
        params: { tenantId, personaId: saved.personaId },
        search: { file: [] },
        replace: persona !== null,
      });
    },
  });
  const transient = save.isError && failureOf(save.error).kind !== "Problem";
  const busy = save.isPending;

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        <div className="grid content-start gap-6">
          {persona !== null && secretSetsSave !== null && (
            <PersonaSecretSetsCard
              tenantId={tenantId}
              persona={persona}
              entry={entry}
              secretSets={secretSets}
              save={secretSetsSave}
            />
          )}
          <Card>
            <CardHeader>
              <CardTitle>Settings</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <Field id={ids.name} label="Name" error={null} hint={null}>
                <Input id={ids.name} value={name} onChange={(event) => edit(() => setName(event.target.value))} />
              </Field>
              <Field
                id={ids.harness}
                label="Harness"
                error={null}
                hint={persona === null ? null : "Fixed when the persona was created."}
              >
                <NativeSelect
                  id={ids.harness}
                  value={harness}
                  disabled={persona !== null}
                  onChange={(event) => {
                    const next = harnesses.find((item) => item === event.target.value);
                    if (next !== undefined) askHarness(next);
                  }}
                >
                  {(harness === "Unrecognised" ? [harness] : harnesses).map((item) => (
                    <option key={item} value={item}>
                      {HARNESS_LABELS[item]}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              {persona === null && (
                <fieldset className="grid gap-1 text-sm">
                  <legend className="mb-1 font-medium">Secret sets</legend>
                  {secretSets.length === 0 && (
                    <p className="text-muted-foreground">
                      No secret set yet.{" "}
                      <Link to="/t/$tenantId/secrets" params={{ tenantId }} className={TEXT_LINK}>
                        Create one
                      </Link>{" "}
                      first.
                    </p>
                  )}
                  <SecretSetChoices
                    secretSets={secretSets}
                    chosenIds={secretSetIds}
                    keepsOne={false}
                    onChange={(chosen) => edit(() => setSecretSetIds(chosen))}
                  />
                </fieldset>
              )}
              {persona === null && entry !== undefined && secretSetIds.length > 0 && (
                <div className="grid gap-1 text-sm">
                  <h3 className="text-muted-foreground">Runs on</h3>
                  <RunsOn
                    entry={entry}
                    secretSets={secretSets.filter((set) => secretSetIds.includes(set.secretSetId))}
                  />
                </div>
              )}
              <fieldset className="grid gap-1 text-sm">
                <legend className="mb-1 font-medium">Connectors</legend>
                {connectors.map((connector) => (
                  <label key={connector.connectorId} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={connectorIds.includes(connector.connectorId)}
                      onChange={(event) => {
                        const { checked } = event.target;
                        edit(() =>
                          setConnectorIds((current) =>
                            checked
                              ? [...current, connector.connectorId]
                              : current.filter((item) => item !== connector.connectorId),
                          ),
                        );
                      }}
                    />
                    <span className="truncate">{connector.name}</span>
                    {connector.status.state !== "Connected" && (
                      <span className="text-xs text-muted-foreground">not connected</span>
                    )}
                  </label>
                ))}
                <p className="text-xs text-muted-foreground">
                  {connectors.length === 0
                    ? "No connectors yet. An Owner adds them under Connectors."
                    : "Sessions on this persona can call these MCP servers."}
                </p>
              </fieldset>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Session lifecycle</CardTitle>
              <p className="text-sm text-muted-foreground">
                How long this persona's sessions wait in each state. An empty field uses the tenant's time.
              </p>
            </CardHeader>
            <CardContent className="grid gap-4">
              <LifecycleTimeoutFields
                drafts={lifecycleDrafts}
                inherited={inheritedOf(lifecycle)}
                onChange={(key, text) =>
                  edit(() => {
                    setLifecycleDrafts({ ...lifecycleDrafts, [key]: text });
                    setLifecycleTouched(true);
                  })
                }
              />
            </CardContent>
          </Card>
        </div>
        <Card>
          <CardHeader>
            <CardTitle>Files</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <FileMeter total={total} />
            <div className="grid gap-3 md:grid-cols-[13rem_1fr]">
              <div className="grid content-start gap-2">
                <ul className="grid gap-1.5" aria-label="Persona files">
                  {paths.map((path) => {
                    const draft = drafts[path];
                    const marked = tooBig && path === largest;
                    return (
                      <li key={path}>
                        <button
                          type="button"
                          aria-current={path === selected}
                          onClick={() => selectFile(path)}
                          className={cn(
                            "grid w-full rounded-md border bg-card px-3 py-1.5 text-left",
                            path === selected && "border-primary bg-accent",
                            marked && "border-2 border-destructive",
                          )}
                        >
                          <span className="truncate font-mono text-xs font-semibold">{path}</span>
                          <span className={cn("text-[11px] text-muted-foreground", marked && "font-semibold")}>
                            {catalogPaths.includes(path)
                              ? fileStatus(draft, upload, path, marked)
                              : "Not in the catalog; clear it"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <p className="text-[11px] text-muted-foreground">
                  {entry === undefined
                    ? `The catalog lists no version of ${HARNESS_LABELS[harness]}.`
                    : catalogPaths.length === 0
                      ? `${HARNESS_LABELS[harness]} ${entry.harnessVersion} reads no persona files.`
                      : `Paths come from the catalog for ${HARNESS_LABELS[harness]} ${entry.harnessVersion}.`}
                </p>
              </div>
              {selected !== undefined && (
                <FileEditor
                  key={selected}
                  tenantId={tenantId}
                  personaId={persona?.personaId ?? null}
                  path={selected}
                  draft={drafts[selected]}
                  upload={upload}
                  onChange={(draft) => setDraft(selected, draft)}
                  onClear={() => setDraft(selected, undefined)}
                />
              )}
            </div>
          </CardContent>
        </Card>
      </div>
      <div className="mt-6 grid gap-3">
        {tooBig && (
          <ProblemCard
            wording={{
              title: "Files over the persona limit",
              detail: `The files hold ${formatKib(total)} together. A persona holds at most ${formatKib(PERSONA_BYTES)}. Nothing was uploaded.`,
              fix: `Shorten ${largest ?? "a file"} or remove a file, then save.`,
            }}
          />
        )}
        {outsideCatalog.length > 0 && !tooBig && (
          <ProblemCard
            wording={{
              title: "Files the harness does not read",
              detail: `${HARNESS_LABELS[harness]} reads no file at ${outsideCatalog.join(", ")}. The API refuses a persona with one.`,
              fix: "Clear those files, then save.",
            }}
          />
        )}
        {save.isError && <ProblemBlock error={save.error} onRetry={transient ? () => save.mutate() : undefined} />}
        {missing.length > 0 && dirty && (
          <p className="text-sm text-muted-foreground">Save needs {missing.join(", ")}.</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            disabled={busy || tooBig || outsideCatalog.length > 0 || missing.length > 0}
            onClick={() => save.mutate()}
          >
            {busy ? "Saving..." : persona === null ? "Create persona" : "Save"}
          </Button>
          <Button variant="outline" render={<Link to="/t/$tenantId/personas" params={{ tenantId }} />}>
            Cancel
          </Button>
          <div className="flex-1" />
          {persona !== null && (
            <Button variant="destructive" render={<Link to="." hash="delete" search={(search) => search} />}>
              Delete persona
            </Button>
          )}
        </div>
      </div>
      {harnessChange !== null && (
        <HarnessChangeDialog
          change={harnessChange}
          onConfirm={() => switchHarness(harnessChange.harness)}
          onCancel={() => setHarnessChange(null)}
        />
      )}
      {persona !== null && <DeletePersonaDialog tenantId={tenantId} persona={persona} />}
      {guard.dialog}
    </>
  );
};

const FormSkeleton = () => (
  <div className="grid gap-6 lg:grid-cols-[18rem_1fr]" aria-busy>
    <Card>
      <CardHeader>
        <Skeleton className="h-6 w-24" />
      </CardHeader>
      <CardContent className="grid gap-4">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <Skeleton className="h-6 w-16" />
      </CardHeader>
      <CardContent className="grid gap-3">
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-64 w-full" />
      </CardContent>
    </Card>
  </div>
);

const PersonaFrame = ({ tenantId, title, children }: { tenantId: string; title: string; children: ReactNode }) => (
  <>
    <PageHeader
      title={title}
      crumb={
        <Link to="/t/$tenantId/personas" params={{ tenantId }} className="hover:underline">
          Personas /
        </Link>
      }
    />
    {children}
  </>
);

const editedFields = ({ personaId, name, connectorIds, sessionLifecycle, files }: KnownPersona): string =>
  JSON.stringify([
    personaId,
    name,
    connectorIds,
    sessionLifecycle,
    files.map((file) => [file.path, file.mediaType, file.digest]),
  ]);

const PersonaPage = ({
  tenantId,
  title,
  persona,
  initialHarness,
  openFile,
  secretSetsSave,
}: {
  tenantId: string;
  title: string;
  persona: KnownPersona | null;
  initialHarness: Harness | undefined;
  openFile: string | undefined;
  secretSetsSave: SecretSetsSave | null;
}) => {
  const catalog = useHarnessCatalog(tenantId);
  const secretSets = useSecretSets(tenantId);
  const connectors = useConnectors(tenantId);
  const lifecycle = useSessionLifecycle(tenantId);
  const [saves, setSaves] = useState(0);
  const body = (): ReactNode => {
    if (catalog.isError) return <ProblemBlock error={catalog.error} onRetry={() => void catalog.refetch()} />;
    if (secretSets.isError) {
      return <ProblemBlock error={secretSets.error} onRetry={() => void secretSets.refetch()} />;
    }
    if (connectors.isError) {
      return <ProblemBlock error={connectors.error} onRetry={() => void connectors.refetch()} />;
    }
    if (lifecycle.isError) return <ProblemBlock error={lifecycle.error} onRetry={() => void lifecycle.refetch()} />;
    if (catalog.isPending || secretSets.isPending || connectors.isPending || lifecycle.isPending) {
      return <FormSkeleton />;
    }
    const firstHarness =
      initialHarness ?? catalog.data.map((entry) => entry.harness).find((harness) => harness !== "Unrecognised");
    if (firstHarness === undefined) {
      return (
        <ProblemCard
          wording={{
            title: "The harness catalog is empty",
            detail: "HarnessCatalog_list answered no harness, so a persona has nothing to run.",
            fix: "Report it; the control plane ships with a catalog.",
          }}
        />
      );
    }
    return (
      <PersonaEditor
        key={`${saves}-${persona === null ? "new" : editedFields(persona)}`}
        tenantId={tenantId}
        persona={persona}
        catalog={catalog.data}
        secretSets={secretSets.data}
        connectors={connectors.data}
        lifecycle={lifecycle.data}
        initialHarness={firstHarness}
        openFile={openFile}
        secretSetsSave={secretSetsSave}
        onSaved={() => setSaves((count) => count + 1)}
      />
    );
  };
  return (
    <PersonaFrame tenantId={tenantId} title={persona?.name ?? title}>
      {body()}
    </PersonaFrame>
  );
};

export const NewPersonaScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/personas/new" });
  const { harness, file } = useSearch({ from: "/t/$tenantId/personas/new" });
  return (
    <PersonaPage
      tenantId={tenantId}
      title="New persona"
      persona={null}
      initialHarness={harness[0]}
      openFile={file[0]}
      secretSetsSave={null}
    />
  );
};

export const PersonaScreen = () => {
  const { tenantId, personaId } = useParams({ from: "/t/$tenantId/personas/$personaId" });
  const { file } = useSearch({ from: "/t/$tenantId/personas/$personaId" });
  const persona = usePersona(tenantId, personaId);
  const secretSetsSave = useSecretSetsSave(tenantId, personaId);
  if (persona.isError) {
    return (
      <PersonaFrame tenantId={tenantId} title="Persona">
        <ProblemBlock error={persona.error} onRetry={() => void persona.refetch()} />
      </PersonaFrame>
    );
  }
  if (persona.isPending) {
    return (
      <PersonaFrame tenantId={tenantId} title="Persona">
        <FormSkeleton />
      </PersonaFrame>
    );
  }
  const known = knownPersona(persona.data);
  if (known === null) {
    return (
      <PersonaFrame tenantId={tenantId} title={persona.data.name}>
        <ProblemCard wording={UNRECOGNISED_EDIT} />
      </PersonaFrame>
    );
  }
  return (
    <PersonaPage
      tenantId={tenantId}
      title="Persona"
      persona={known}
      initialHarness={undefined}
      openFile={file[0]}
      secretSetsSave={secretSetsSave}
    />
  );
};
