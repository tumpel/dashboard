import { Link } from "@tanstack/react-router";
import { type ColumnDef, createColumnHelper } from "@tanstack/react-table";
import { CalendarClockIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Connector, Device, HarnessCatalogEntry, KnownSecretKey, TriggerSummary } from "../../api/port";
import { HARNESS_LABELS } from "../../catalog";
import { PageHeader } from "../../components/page-header";
import { ScheduleStateBadge, ScheduleTarget } from "../../components/schedule-state";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { formatDate, formatTime, HOST_STATES, knownSecretSet, repositoryLabel, SECRET_KIND_NAMES } from "../../fleet";
import { MOBILE_CELL as ARBITER_MOBILE, columnsFor as arbiterColumns } from "../../screens/arbiters-list";
import { AUTH_LABELS, FAILURES, RowActions, StatusBadge, Webhook } from "../../screens/connectors";
import { MOBILE_CELL as HOST_MOBILE, type HostRow, columnsFor as hostColumns } from "../../screens/hosts-list";
import { INVITATION_MOBILE, invitationColumnsFor, MEMBER_MOBILE, memberColumnsFor } from "../../screens/members";
import { MOBILE_CELL as PERSONA_MOBILE, columnsFor as personaColumns } from "../../screens/personas-list";
import {
  COLUMNS as REPOSITORY_COLUMNS,
  MOBILE_CELL as REPOSITORY_MOBILE,
} from "../../screens/prebuild/configuration-list";
import { expiryCell } from "../../screens/secret-set-detail";
import {
  MOBILE_CELL as SET_MOBILE,
  type SecretSetRow,
  columnsFor as secretSetColumns,
} from "../../screens/secret-sets-list";
import { eventLabel, filterSummary, isSchedule, nextRunText, scheduleWhenText } from "../../triggers";
import { CONNECTORS } from "../connector-fixtures";
import { CATALOG, NOW, RELEASE, SECRET_SETS, TENANT_ID } from "../harness";
import { type MadeUpList, useMadeUpList } from "./list-server";
import {
  bySoonest,
  byText,
  byTime,
  type ColumnSort,
  ListTable,
  type ListTableProps,
  useListSearch,
} from "./list-table";
import {
  ARBITER_ROWS,
  DEVICE_ROWS,
  HOST_ROWS,
  INVITATION_ROWS,
  LAST_RUNS,
  MEMBER_ROWS,
  PERSONA_ROWS,
  REPOSITORIES,
  SETS,
  TRIGGER_ROWS,
} from "./made-up";

type TableProps<T> = Omit<ListTableProps<T>, "page" | "refreshing" | "pageSize" | "standardOrder">;

const MadeUpTable = <T,>({ list, ...props }: TableProps<T> & { list: MadeUpList<T> }) => {
  const read = useMadeUpList(list);
  return <ListTable {...props} {...read} standardOrder={list.standardOrder} />;
};

const nothing = (): void => undefined;

const PERSONA_LIST: MadeUpList<(typeof PERSONA_ROWS)[number]> = {
  name: "personas",
  rows: PERSONA_ROWS,
  text: ({ persona }) => `${persona.name}\n${persona.harness}`,
  orders: {
    Name: ({ persona }) => persona.name,
    Harness: ({ persona }) => persona.harness,
    Updated: ({ persona }) => persona.updatedAt,
  },
  standardOrder: "UpdatedDescending",
};

export const PersonasPage = () => (
  <>
    <PageHeader title="Personas" actions={<Button>Create persona</Button>} />
    <MadeUpTable
      list={PERSONA_LIST}
      columns={personaColumns(TENANT_ID)}
      sorts={{
        name: byText("Name", "Persona"),
        harness: byText("Harness", "Harness"),
        updated: byTime("Updated", "Updated"),
      }}
      keyOf={({ persona }) => persona.personaId}
      mobileCell={PERSONA_MOBILE}
      noun="persona"
      hint="Search name or harness"
    />
  </>
);

const setRows: SecretSetRow[] = SETS.map((secretSet) => ({
  secretSet,
  usedBy: PERSONA_ROWS.filter(({ persona }) => persona.secretSetIds.includes(secretSet.secretSetId)).length,
}));

const SET_LIST: MadeUpList<SecretSetRow> = {
  name: "secret-sets",
  rows: setRows,
  text: ({ secretSet }) => [secretSet.name, ...secretSet.keys.map((key) => key.name)].join("\n"),
  orders: {
    Name: ({ secretSet }) => secretSet.name,
    Updated: ({ secretSet }) => secretSet.updatedAt,
  },
  standardOrder: "UpdatedDescending",
};

export const SecretSetsPage = () => (
  <>
    <PageHeader title="Secret sets" actions={<Button>Create secret set</Button>} />
    <MadeUpTable
      list={SET_LIST}
      columns={secretSetColumns(TENANT_ID, NOW)}
      sorts={{ name: byText("Name", "Secret set"), updated: byTime("Updated", "Updated") }}
      keyOf={({ secretSet }) => secretSet.secretSetId}
      mobileCell={SET_MOBILE}
      noun="secret set"
      hint="Search set or secret"
    />
  </>
);

const HOST_LIST: MadeUpList<HostRow> = {
  name: "hosts",
  rows: HOST_ROWS,
  text: ({ host }) => [host.name, ...host.labels].join("\n"),
  orders: { Name: ({ host }) => host.name },
  standardOrder: "NameAscending",
  state: ({ host }) => host.state,
};

const HostStates = () => {
  const { query, change } = useListSearch();
  return (
    <fieldset className="flex gap-1 overflow-x-auto max-sm:order-1 max-sm:w-full">
      <legend className="sr-only">Filter by state</legend>
      {[undefined, ...HOST_STATES].map((state) => (
        <Button
          key={state ?? "All"}
          size="sm"
          variant={query.state === state ? "secondary" : "ghost"}
          className="max-sm:h-11"
          aria-pressed={query.state === state}
          onClick={() => change({ state: state === undefined ? [] : [state], after: [] })}
        >
          {state ?? "All"}
        </Button>
      ))}
    </fieldset>
  );
};

export const HostsPage = () => (
  <>
    <PageHeader title="Hosts" actions={<Button>Enrol a host</Button>} />
    <MadeUpTable
      list={HOST_LIST}
      columns={hostColumns(TENANT_ID, false, nothing)}
      sorts={{ name: byText("Name", "Host") }}
      keyOf={({ host }) => host.hostId}
      mobileCell={HOST_MOBILE}
      noun="host"
      hint="Search name or label"
      filters={<HostStates />}
    />
  </>
);

const personaNameOf = (personaId: string): string =>
  PERSONA_ROWS.find(({ persona }) => persona.personaId === personaId)?.persona.name ?? personaId;

const triggerColumn = createColumnHelper<TriggerSummary>();

const TRIGGER_COLUMNS = [
  triggerColumn.display({
    id: "name",
    header: "Trigger",
    enableHiding: false,
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/triggers/$triggerId"
        params={{ tenantId: TENANT_ID, triggerId: row.original.triggerId }}
        className="block font-medium whitespace-normal wrap-anywhere hover:underline sm:w-36"
      >
        {row.original.name}
      </Link>
    ),
  }),
  triggerColumn.display({
    id: "starts",
    header: "Starts on",
    cell: ({ row: { original: trigger } }) =>
      isSchedule(trigger) ? (
        <span className="grid justify-items-start gap-0.5 whitespace-normal sm:w-44">
          <span className="inline-flex items-center gap-1.5">
            <CalendarClockIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="font-mono text-xs break-all">{scheduleWhenText(trigger.source.when)}</span>
          </span>
          {trigger.source.when.kind === "Cron" && (
            <span className="text-xs text-muted-foreground wrap-anywhere">{trigger.source.when.timeZone}</span>
          )}
        </span>
      ) : (
        <span className="grid justify-items-start gap-0.5 whitespace-normal sm:w-44">
          <span>
            {trigger.source.kind === "GitHub" ? "GitHub" : "Issue tracker"}{" "}
            <span className="font-mono text-xs break-all">{eventLabel(trigger.source)}</span>
          </span>
          <span className="text-xs text-muted-foreground wrap-anywhere">{filterSummary(trigger.source)}</span>
        </span>
      ),
  }),
  triggerColumn.display({
    id: "persona",
    header: "Persona",
    cell: ({ row }) => (
      <Link
        to="/t/$tenantId/personas/$personaId"
        params={{ tenantId: TENANT_ID, personaId: row.original.personaId }}
        search={{ file: [] }}
        className="block whitespace-normal wrap-anywhere hover:underline sm:w-28"
      >
        {personaNameOf(row.original.personaId)}
      </Link>
    ),
  }),
  triggerColumn.display({
    id: "target",
    header: "Target",
    cell: ({ row: { original: trigger } }) => (
      <span className="block whitespace-normal wrap-anywhere sm:w-32">
        {isSchedule(trigger) ? (
          <ScheduleTarget tenantId={TENANT_ID} trigger={trigger} />
        ) : trigger.sessionId === undefined ? (
          trigger.source.kind === "Connector" && trigger.source.repository !== undefined ? (
            `New session on ${repositoryLabel(trigger.source.repository)}`
          ) : (
            "New session"
          )
        ) : (
          <Link
            to="/t/$tenantId/sessions/$sessionId"
            params={{ tenantId: TENANT_ID, sessionId: trigger.sessionId }}
            className="font-mono text-xs hover:underline"
          >
            {trigger.sessionId}
          </Link>
        )}
      </span>
    ),
  }),
  triggerColumn.display({
    id: "next",
    header: "Next run",
    cell: ({ row: { original: trigger } }) => {
      if (!isSchedule(trigger))
        return <span className="block whitespace-normal text-muted-foreground sm:w-20">On the event</span>;
      if (trigger.source.state.kind !== "Armed") return <ScheduleStateBadge state={trigger.source.state} />;
      return <span className="block whitespace-normal sm:w-20">{nextRunText(trigger.source.state).slice(0, 16)}</span>;
    },
  }),
  triggerColumn.display({
    id: "last",
    header: "Last run",
    cell: ({ row }) => {
      const at = LAST_RUNS.get(row.original.triggerId);
      if (at === undefined || at === null) return <span className="text-muted-foreground">Never</span>;
      return <span className="block whitespace-normal sm:w-20">{formatTime(at).slice(0, 16)}</span>;
    },
  }),
  triggerColumn.display({
    id: "updated",
    header: "Updated",
    cell: ({ row }) => (
      <span className="block whitespace-normal sm:w-20">{formatTime(row.original.updatedAt).slice(0, 16)}</span>
    ),
  }),
];

const TRIGGER_LIST: MadeUpList<(typeof TRIGGER_ROWS)[number]> = {
  name: "triggers",
  rows: TRIGGER_ROWS,
  text: ({ name, prompt }) => `${name}\n${prompt}`,
  orders: { Name: ({ name }) => name, Updated: ({ updatedAt }) => updatedAt },
  standardOrder: "UpdatedDescending",
};

export const TriggersPage = () => (
  <>
    <PageHeader title="Triggers" actions={<Button>New trigger</Button>} />
    <MadeUpTable
      list={TRIGGER_LIST}
      columns={TRIGGER_COLUMNS as ColumnDef<(typeof TRIGGER_ROWS)[number]>[]}
      sorts={{ name: byText("Name", "Trigger"), updated: byTime("Updated", "Updated") }}
      keyOf={({ triggerId }) => triggerId}
      mobileCell={{ name: "primary" }}
      noun="trigger"
      hint="Search name or prompt"
    />
  </>
);

const connectorColumn = createColumnHelper<Connector>();

const CONNECTOR_COLUMNS = [
  connectorColumn.display({
    id: "name",
    header: "Connector",
    enableHiding: false,
    cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
  }),
  connectorColumn.display({
    id: "url",
    header: "Server address",
    cell: ({ row }) => (
      <span className="font-mono text-[13px] sm:block sm:max-w-72 sm:truncate" title={row.original.url}>
        {row.original.url}
      </span>
    ),
  }),
  connectorColumn.display({ id: "auth", header: "Sign-in", cell: ({ row }) => AUTH_LABELS[row.original.auth] }),
  connectorColumn.display({
    id: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} waiting={false} />,
  }),
  connectorColumn.display({
    id: "usedBy",
    header: "Used by",
    cell: ({ row }) =>
      row.index === 0 ? "ticket-worker, docs-writer" : <span className="text-muted-foreground">none</span>,
  }),
  connectorColumn.display({
    id: "webhook",
    header: "Webhook",
    cell: ({ row }) => <Webhook connector={row.original} owner />,
  }),
  connectorColumn.display({
    id: "actions",
    header: () => <span className="sr-only">Actions</span>,
    enableHiding: false,
    cell: ({ row }) => <RowActions connector={row.original} onAction={nothing} onAuthorize={nothing} />,
  }),
];

const connectorProblem = ({ status }: Connector): ReactNode =>
  status.state === "AuthorizationFailed" ? (
    <div role="alert" className="grid gap-0.5 text-sm whitespace-normal">
      <span className="font-semibold text-destructive">
        {FAILURES[status.reason].title} {formatDate(Date.parse(status.failedAt))}
      </span>
      <span>{status.detail}</span>
      <span className="text-muted-foreground">{FAILURES[status.reason].fix}</span>
    </div>
  ) : null;

const CONNECTOR_LIST: MadeUpList<Connector> = {
  name: "connectors",
  rows: CONNECTORS,
  text: ({ name, url }) => `${name}\n${url}`,
  orders: { Name: ({ name }) => name },
  standardOrder: "NameAscending",
};

export const ConnectorsPage = () => (
  <>
    <PageHeader title="Connectors" actions={<Button>Add connector</Button>} />
    <MadeUpTable
      list={CONNECTOR_LIST}
      columns={CONNECTOR_COLUMNS}
      sorts={{ name: byText("Name", "Connector") }}
      keyOf={({ connectorId }) => connectorId}
      mobileCell={{ name: "primary", status: "summary", actions: "action" }}
      noun="connector"
      hint="Search name or address"
      rowDetail={connectorProblem}
    />
  </>
);

const REPOSITORY_LIST: MadeUpList<(typeof REPOSITORIES)[number]> = {
  name: "prebuilds",
  rows: REPOSITORIES,
  text: ({ configuration }) => configuration.repository,
  orders: { Updated: ({ configuration }) => configuration.updatedAt },
  standardOrder: "UpdatedDescending",
};

export const PrebuildsPage = () => (
  <>
    <PageHeader
      title="Prebuilds"
      detail={
        <p className="text-sm text-muted-foreground">
          A prebuild holds a repository's installed dependencies, so a session starts without installing them.
        </p>
      }
      actions={
        <Button>
          <PlusIcon aria-hidden /> Onboard a repository
        </Button>
      }
    />
    <MadeUpTable
      list={REPOSITORY_LIST}
      columns={REPOSITORY_COLUMNS}
      sorts={{ updated: byTime("Updated", "Updated") }}
      keyOf={({ configuration }) => configuration.prebuildConfigurationId}
      mobileCell={REPOSITORY_MOBILE}
      noun="repository"
      plural="repositories"
    />
  </>
);

const MEMBER_LIST: MadeUpList<(typeof MEMBER_ROWS)[number]> = {
  name: "members",
  rows: MEMBER_ROWS,
  text: ({ email }) => email,
  orders: { Email: ({ email }) => email },
  standardOrder: "EmailAscending",
};

const INVITATION_LIST: MadeUpList<(typeof INVITATION_ROWS)[number]> = {
  name: "invitations",
  rows: INVITATION_ROWS,
  text: ({ email }) => email,
  orders: {
    Email: ({ email }) => email,
    Created: ({ createdAt }) => createdAt,
    Expires: ({ expiresAt }) => Date.parse(expiresAt),
  },
  standardOrder: "CreatedDescending",
};

export const MembersPage = () => (
  <>
    <PageHeader title="Members" actions={<Button>Invite</Button>} />
    <MadeUpTable
      list={MEMBER_LIST}
      columns={memberColumnsFor("prn_design0", true, nothing)}
      sorts={{ email: byText("Email", "Email") }}
      keyOf={({ principalId }) => principalId}
      mobileCell={MEMBER_MOBILE}
      noun="member"
      hint="Search email"
    />
  </>
);

export const InvitesPage = () => (
  <>
    <PageHeader title="Members" />
    <h2 className="mb-3 font-semibold">Open invites</h2>
    <MadeUpTable
      list={INVITATION_LIST}
      columns={invitationColumnsFor(true, nothing)}
      sorts={{
        email: byText("Email", "Email"),
        invited: byTime("Created", "Invited"),
        expires: bySoonest("Expires", "Expires"),
      }}
      keyOf={({ invitationId }) => invitationId}
      mobileCell={INVITATION_MOBILE}
      noun="open invite"
      hint="Search email"
    />
  </>
);

const deviceColumn = createColumnHelper<Device>();

const DEVICE_COLUMNS = [
  deviceColumn.display({
    id: "name",
    header: "Device",
    enableHiding: false,
    cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
  }),
  deviceColumn.display({ id: "created", header: "Signed in", cell: ({ row }) => formatDate(row.original.createdAt) }),
  deviceColumn.display({ id: "used", header: "Last used", cell: ({ row }) => formatTime(row.original.lastUsedAt) }),
  deviceColumn.display({
    id: "actions",
    header: () => <span className="sr-only">Actions</span>,
    enableHiding: false,
    cell: () => (
      <Button size="sm" variant="outline">
        Revoke
      </Button>
    ),
  }),
];

const DEVICE_LIST: MadeUpList<Device> = {
  name: "devices",
  rows: DEVICE_ROWS,
  text: ({ name }) => name,
  orders: {
    Name: ({ name }) => name,
    Created: ({ createdAt }) => createdAt,
    LastUsed: ({ lastUsedAt }) => lastUsedAt,
  },
  standardOrder: "LastUsedDescending",
};

export const DevicesPage = () => (
  <>
    <PageHeader title="Account" />
    <h2 className="mb-3 font-semibold">Your devices</h2>
    <MadeUpTable
      list={DEVICE_LIST}
      columns={DEVICE_COLUMNS}
      sorts={{
        name: byText("Name", "Device"),
        created: byTime("Created", "Signed in"),
        used: byTime("LastUsed", "Last used"),
      }}
      keyOf={({ deviceId }) => deviceId}
      mobileCell={{ name: "primary", actions: "action" }}
      noun="device"
      hint="Search device"
    />
  </>
);

const ARBITER_LIST: MadeUpList<(typeof ARBITER_ROWS)[number]> = {
  name: "arbiters",
  rows: ARBITER_ROWS,
  text: ({ arbiter }) => `${arbiter.name}\n${arbiter.model}`,
  orders: { Name: ({ arbiter }) => arbiter.name, Updated: ({ arbiter }) => arbiter.updatedAt },
  standardOrder: "UpdatedDescending",
};

export const ArbitersPage = () => (
  <>
    <PageHeader title="Arbiters" crumb="Harnesses /" actions={<Button>Create arbiter</Button>} />
    <MadeUpTable
      list={ARBITER_LIST}
      columns={arbiterColumns(TENANT_ID)}
      sorts={{ name: byText("Name", "Arbiter"), updated: byTime("Updated", "Updated") }}
      keyOf={({ arbiter }) => arbiter.arbiterId}
      mobileCell={ARBITER_MOBILE}
      noun="arbiter"
      hint="Search name or model"
    />
  </>
);

const harnessColumn = createColumnHelper<HarnessCatalogEntry>();

const HARNESS_COLUMNS = [
  harnessColumn.display({
    id: "harness",
    header: "Harness",
    enableHiding: false,
    cell: ({ row }) => <span className="font-medium">{HARNESS_LABELS[row.original.harness]}</span>,
  }),
  harnessColumn.display({
    id: "version",
    header: "Version",
    cell: ({ row }) => <span className="font-mono text-[13px]">{row.original.harnessVersion}</span>,
  }),
  harnessColumn.display({
    id: "credentials",
    header: "Credentials",
    cell: ({ row }) => (
      <span className="text-xs">
        {row.original.credentials.map(({ kind, provider }) => `${provider} ${kind}`).join(", ")}
      </span>
    ),
  }),
  harnessColumn.display({
    id: "release",
    header: "Current release",
    cell: ({ row: { original: entry } }) => {
      const image = RELEASE.images.find(({ harness }) => harness === entry.harness);
      if (image !== undefined) return image.architecture;
      return (
        <Badge variant="outline" className="tint [--c:var(--fabric-warn)]">
          Not in release
        </Badge>
      );
    },
  }),
];

const HARNESS_LIST: MadeUpList<HarnessCatalogEntry> = {
  name: "harnesses",
  rows: CATALOG,
  text: ({ harness, harnessVersion }) => `${harness}\n${harnessVersion}`,
  orders: { Harness: ({ harness }) => harness },
  standardOrder: "HarnessAscending",
};

export const HarnessesPage = () => (
  <>
    <PageHeader title="Harnesses" />
    <MadeUpTable
      list={HARNESS_LIST}
      columns={HARNESS_COLUMNS}
      sorts={{ harness: byText("Harness", "Harness") }}
      keyOf={({ harness }) => harness}
      mobileCell={{ harness: "primary", version: "summary" }}
      noun="harness"
      plural="harnesses"
      hint="Search harness"
    />
  </>
);

const secretColumn = createColumnHelper<KnownSecretKey>();

const SECRET_COLUMNS = [
  secretColumn.display({
    id: "name",
    header: "Name",
    enableHiding: false,
    cell: ({ row }) => <span className="font-mono text-[13px]">{row.original.name}</span>,
  }),
  secretColumn.display({ id: "kind", header: "Kind", cell: ({ row }) => SECRET_KIND_NAMES[row.original.kind] }),
  secretColumn.display({
    id: "provider",
    header: "Provider",
    cell: ({ row }) => ("provider" in row.original ? row.original.provider : ""),
  }),
  secretColumn.display({ id: "expires", header: "Expires", cell: ({ row }) => expiryCell(row.original, NOW) }),
  secretColumn.display({ id: "updated", header: "Updated", cell: ({ row }) => formatTime(row.original.updatedAt) }),
];

const SECRET_LIST: MadeUpList<KnownSecretKey> = {
  name: "secrets",
  rows: SECRET_SETS.slice(0, 1).flatMap((set) => knownSecretSet(set)?.keys ?? []),
  text: ({ name }) => name,
  orders: {
    Name: ({ name }) => name,
    Kind: ({ kind }) => SECRET_KIND_NAMES[kind],
    Provider: (key) => ("provider" in key ? key.provider : ""),
    Expires: (key) => ("expiresAt" in key ? Date.parse(String(key.expiresAt)) : Number.MAX_SAFE_INTEGER),
    Updated: ({ updatedAt }) => updatedAt,
  },
  standardOrder: "UpdatedDescending",
};

const SECRET_SORTS: Record<string, ColumnSort> = {
  name: byText("Name", "Name"),
  kind: byText("Kind", "Kind"),
  provider: byText("Provider", "Provider"),
  expires: bySoonest("Expires", "Expires"),
  updated: byTime("Updated", "Updated"),
};

export const SecretSetPage = () => (
  <>
    <PageHeader title="Anthropic team" crumb="Secret sets /" />
    <MadeUpTable
      list={SECRET_LIST}
      columns={SECRET_COLUMNS}
      sorts={SECRET_SORTS}
      keyOf={({ name }) => name}
      mobileCell={{ name: "primary", expires: "summary" }}
      noun="secret"
      hint="Search name"
    />
  </>
);
