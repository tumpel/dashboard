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
  schema,
  onChange,
}: {
  label: string;
  text: string;
  schema: typeof MEMORY_PERCENT;
  onChange: (text: string) => void;
}) => {
  const id = useId();
  const range = `A whole number from 0 to ${schema.maxValue}.`;
  const invalid = percentOf(text, schema) === null;
  return (
    <Field id={id} label={label} error={invalid ? range : null} hint={range}>
      <Input
        id={id}
        inputMode="numeric"
        className="text-base sm:text-sm"
        value={text}
        aria-invalid={invalid}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
};

const HostEditor = ({ tenantId, host }: { tenantId: string; host: Host }) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const nameId = useId();
  const [name, setName] = useState(host.name);
  const [memoryText, setMemoryText] = useState(String(host.memoryOversubscriptionPercent));
  const [diskText, setDiskText] = useState(String(host.diskOversubscriptionPercent));
  const memoryPercent = percentOf(memoryText, MEMORY_PERCENT);
  const diskPercent = percentOf(diskText, DISK_PERCENT);
  const nameValid = NAME.safeParse(name.trim()).success;
  const draft = {
    ...host,
    memoryOversubscriptionPercent: memoryPercent ?? host.memoryOversubscriptionPercent,
    diskOversubscriptionPercent: diskPercent ?? host.diskOversubscriptionPercent,
  };
  const patch = hostPatchOf(host, { ...draft, name: name.trim() });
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
  const edit = (set: (text: string) => void) => (text: string) => {
    set(text);
    save.reset();
  };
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
                aria-invalid={!nameValid}
                onChange={(event) => edit(setName)(event.target.value)}
              />
            </Field>
            <PercentField
              label="Memory oversubscription (%)"
              text={memoryText}
              schema={MEMORY_PERCENT}
              onChange={edit(setMemoryText)}
            />
            <PercentField
              label="Disk oversubscription (%)"
              text={diskText}
              schema={DISK_PERCENT}
              onChange={edit(setDiskText)}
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
  if (host.isPending) {
    return (
      <>
        <PageHeader title="Edit host" crumb={crumb} />
        <Skeleton className="h-64 w-full" />
      </>
    );
  }
  if (host.isError) {
    return (
      <>
        <PageHeader title="Edit host" crumb={crumb} />
        <ProblemBlock error={host.error} onRetry={() => void host.refetch()} />
      </>
    );
  }
  return (
    <>
      <PageHeader title={`Edit ${host.data.name}`} crumb={crumb} />
      <HostEditor tenantId={tenantId} host={host.data} />
    </>
  );
};
