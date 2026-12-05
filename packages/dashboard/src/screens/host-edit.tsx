import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { HostPatchSchema } from "@tumpel/schemas";
import { useId, useState } from "react";
import { toast } from "sonner";
import type { Host } from "../api/port";
import { Field } from "../components/field";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Skeleton } from "../components/ui/skeleton";
import { useUnsavedGuard } from "../components/unsaved-guard";
import { useTenantApi } from "../context";
import { hostPatchOf } from "../fleet";
import { keys, useHost } from "../queries";
import { AdmissionPanel } from "./host-detail";

const NAME = HostPatchSchema.shape.name.unwrap();
const MEMORY_PERCENT = HostPatchSchema.shape.memoryOversubscriptionPercent.unwrap();
const DISK_PERCENT = HostPatchSchema.shape.diskOversubscriptionPercent.unwrap();

const percentOf = (text: string, schema: typeof MEMORY_PERCENT): number | null => {
  if (!/^\d+$/.test(text)) return null;
  const parsed = schema.safeParse(Number(text));
  return parsed.success ? parsed.data : null;
};

const PercentField = ({
  label,
  text,
  range,
  invalid,
  disabled,
  onChange,
}: {
  label: string;
  text: string;
  range: string;
  invalid: boolean;
  disabled: boolean;
  onChange: (text: string) => void;
}) => {
  const id = useId();
  return (
    <Field id={id} label={label} error={invalid ? range : null} hint={range}>
      <Input
        id={id}
        inputMode="numeric"
        className="text-base sm:text-sm"
        value={text}
        disabled={disabled}
        aria-invalid={invalid}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
};

interface Edits {
  name?: string;
  memory?: string;
  disk?: string;
}

const HostEditor = ({ tenantId, host }: { tenantId: string; host: Host }) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const nameId = useId();
  const [edits, setEdits] = useState<Edits>({});
  const edit = (field: keyof Edits, text: string, matchesSaved: boolean) => {
    const { [field]: _, ...others } = edits;
    setEdits(matchesSaved ? others : { ...others, [field]: text });
  };
  const name = edits.name ?? host.name;
  const memoryText = edits.memory ?? String(host.memoryOversubscriptionPercent);
  const diskText = edits.disk ?? String(host.diskOversubscriptionPercent);
  const memoryPercent = percentOf(memoryText, MEMORY_PERCENT);
  const diskPercent = percentOf(diskText, DISK_PERCENT);
  const nameValid = NAME.safeParse(name).success;
  const draft = {
    ...host,
    memoryOversubscriptionPercent: memoryPercent ?? host.memoryOversubscriptionPercent,
    diskOversubscriptionPercent: diskPercent ?? host.diskOversubscriptionPercent,
  };
  const patch = hostPatchOf(host, { ...draft, name });
  const changed = Object.keys(patch).length > 0;
  const valid = nameValid && memoryPercent !== null && diskPercent !== null;
  const guard = useUnsavedGuard(changed || !valid);
  const save = useMutation({
    mutationFn: () => api.patchHost(host.hostId, patch),
    onSuccess: (saved) => {
      guard.release();
      queryClient.setQueryData(keys.host(tenantId, saved.hostId), saved);
      void queryClient.invalidateQueries({ queryKey: keys.hosts(tenantId) });
      toast(`${saved.name} saved.`);
      void navigate({ to: "/t/$tenantId/hosts/$hostId", params: { tenantId, hostId: saved.hostId } });
    },
  });
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Settings</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Field
              id={nameId}
              label="Name"
              error={nameValid ? null : `Up to ${NAME.maxLength} characters.`}
              hint={null}
            >
              <Input
                id={nameId}
                className="text-base sm:text-sm"
                value={name}
                disabled={save.isPending}
                aria-invalid={!nameValid}
                onChange={(event) => edit("name", event.target.value, event.target.value === host.name)}
              />
            </Field>
            <PercentField
              label="Memory oversubscription (%)"
              text={memoryText}
              range={`A whole number from 0 to ${MEMORY_PERCENT.maxValue}.`}
              invalid={memoryPercent === null}
              disabled={save.isPending}
              onChange={(text) =>
                edit("memory", text, percentOf(text, MEMORY_PERCENT) === host.memoryOversubscriptionPercent)
              }
            />
            <PercentField
              label="Disk oversubscription (%)"
              text={diskText}
              range={`A whole number from 0 to ${DISK_PERCENT.maxValue}.`}
              invalid={diskPercent === null}
              disabled={save.isPending}
              onChange={(text) =>
                edit("disk", text, percentOf(text, DISK_PERCENT) === host.diskOversubscriptionPercent)
              }
            />
            <p className="text-sm text-muted-foreground">A change applies to boxes placed after you save.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Admission</CardTitle>
          </CardHeader>
          <CardContent>
            <AdmissionPanel host={draft} />
          </CardContent>
        </Card>
      </div>
      {save.isError && <ProblemBlock error={save.error} />}
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={save.isPending || !changed || !valid} onClick={() => save.mutate()}>
          {save.isPending ? "Saving..." : "Save"}
        </Button>
        <Button variant="outline" asChild>
          <Link to="/t/$tenantId/hosts/$hostId" params={{ tenantId, hostId: host.hostId }}>
            Cancel
          </Link>
        </Button>
      </div>
      {guard.dialog}
    </div>
  );
};

export const EditHostScreen = () => {
  const { tenantId, hostId } = useParams({ from: "/t/$tenantId/hosts/$hostId/edit" });
  const host = useHost(tenantId, hostId);
  const crumb = (
    <Link to="/t/$tenantId/hosts" params={{ tenantId }} search={{ state: [] }} className="hover:underline">
      Hosts /
    </Link>
  );
  if (host.data === undefined) {
    return (
      <>
        <PageHeader title="Edit host" crumb={crumb} />
        {host.isError ? (
          <ProblemBlock error={host.error} onRetry={() => void host.refetch()} />
        ) : (
          <Skeleton className="h-64 w-full" />
        )}
      </>
    );
  }
  return (
    <>
      <PageHeader title={`Edit ${host.data.name}`} crumb={crumb} />
      {host.isError && (
        <div className="mb-4">
          <ProblemBlock error={host.error} onRetry={() => void host.refetch()} />
        </div>
      )}
      <HostEditor tenantId={tenantId} host={host.data} />
    </>
  );
};
