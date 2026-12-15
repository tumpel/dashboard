import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { failureOf, type Invitation, type Member, type Role } from "../api/port";
import { ColumnsMenu } from "../components/columns-menu";
import { ConfirmDialog } from "../components/confirm-dialog";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { RoleBadge } from "../components/role-badge";
import { TableSkeleton } from "../components/table-skeleton";
import { Button } from "../components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { useTenantApi } from "../context";
import { formatTime } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { memberKeys, useInvitations, useMembers, useOwner, useWhoami } from "../queries";
import { InviteMemberDialog } from "./invite-member";

const isLastOwner = (error: Error | null): boolean => {
  if (error === null) return false;
  const failure = failureOf(error);
  return failure.kind === "Problem" && failure.problem.code === "LastOwner";
};

const RemoveMemberDialog = ({
  tenantId,
  member,
  you,
  onClose,
  onInviteOwner,
}: {
  tenantId: string;
  member: Member;
  you: boolean;
  onClose: () => void;
  onInviteOwner: () => void;
}) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api.removeMember(member.principalId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: memberKeys.members(tenantId) });
      toast(`${member.email} removed. Their devices here are signed out.`);
      onClose();
    },
  });
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title={`Remove ${member.email}?`}
      description={
        <>
          <p>They leave this tenant, and every device and token they signed in here is signed out at once.</p>
          {you && <p className="font-semibold">That is you: this browser is signed out of this tenant too.</p>}
        </>
      }
      cancelLabel="Cancel"
      confirmLabel="Remove"
      pendingLabel="Removing..."
      destructive
      confirmDisabled={false}
      mutation={remove}
      refusalActions={
        isLastOwner(remove.error) ? (
          <Button size="sm" onClick={onInviteOwner}>
            Invite an Owner
          </Button>
        ) : null
      }
      onConfirm={() => remove.mutate()}
    />
  );
};

const RevokeInvitationDialog = ({
  tenantId,
  invitation,
  onClose,
}: {
  tenantId: string;
  invitation: Invitation;
  onClose: () => void;
}) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const revoke = useMutation({
    mutationFn: () => api.revokeInvitation(invitation.invitationId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: memberKeys.invitations(tenantId) });
      toast(`Invite for ${invitation.email} revoked.`);
      onClose();
    },
  });
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title={`Revoke the invite for ${invitation.email}?`}
      description="Its link stops working at once. Invite them again to send a new one."
      cancelLabel="Cancel"
      confirmLabel="Revoke invite"
      pendingLabel="Revoking..."
      destructive
      confirmDisabled={false}
      mutation={revoke}
      refusalActions={null}
      onConfirm={() => revoke.mutate()}
    />
  );
};

interface MemberRow {
  member: Member;
  you: boolean;
}

const memberColumn = createColumnHelper<MemberRow>();

const MEMBER_MOBILE: Record<string, "primary" | "summary" | "action" | undefined> = {
  email: "primary",
  role: "summary",
  actions: "action",
};

const memberColumnsFor = (owner: boolean, onRemove: (member: Member) => void) => [
  memberColumn.display({
    id: "email",
    header: "Email",
    enableHiding: false,
    cell: ({ row }) => (
      <span className="font-medium wrap-anywhere">
        {row.original.member.email}
        {row.original.you && <span className="font-normal text-muted-foreground"> (you)</span>}
      </span>
    ),
  }),
  memberColumn.display({
    id: "role",
    header: "Role",
    cell: ({ row }) => <RoleBadge role={row.original.member.role} />,
  }),
  ...(owner
    ? [
        memberColumn.display({
          id: "actions",
          header: () => <span className="sr-only">Actions</span>,
          enableHiding: false,
          cell: ({ row }) => (
            <Button size="sm" variant="outline" onClick={() => onRemove(row.original.member)}>
              Remove
            </Button>
          ),
        }),
      ]
    : []),
];

const MemberTable = ({
  rows,
  owner,
  onRemove,
}: {
  rows: MemberRow[];
  owner: boolean;
  onRemove: (member: Member) => void;
}) => {
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const columns = useMemo(() => memberColumnsFor(owner, onRemove), [owner, onRemove]);
  const table = useReactTable({
    data: rows,
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
  });
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">
          {rows.length} {rows.length === 1 ? "member" : "members"}
        </span>
        <ColumnsMenu table={table} />
      </div>
      <Table mobile wrapClassName="sm:max-h-[70dvh] sm:overflow-y-auto">
        <TableHeader className="sticky top-0 z-10">
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => (
                <TableHead key={header.id}>{flexRender(header.column.columnDef.header, header.getContext())}</TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.original.member.principalId}>
              {row.getVisibleCells().map((cell) => (
                <TableCell
                  key={cell.id}
                  label={typeof cell.column.columnDef.header === "string" ? cell.column.columnDef.header : undefined}
                  mobile={MEMBER_MOBILE[cell.column.id]}
                >
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};

const invitationColumn = createColumnHelper<Invitation>();

const INVITATION_MOBILE: Record<string, "primary" | "summary" | "action" | undefined> = {
  email: "primary",
  role: "summary",
  actions: "action",
};

const invitationColumnsFor = (owner: boolean, onRevoke: (invitation: Invitation) => void) => [
  invitationColumn.display({
    id: "email",
    header: "Invited email",
    enableHiding: false,
    cell: ({ row }) => <span className="font-medium wrap-anywhere">{row.original.email}</span>,
  }),
  invitationColumn.display({
    id: "role",
    header: "Role",
    cell: ({ row }) => <RoleBadge role={row.original.role} />,
  }),
  invitationColumn.display({
    id: "invited",
    header: "Invited",
    cell: ({ row }) => <span className="whitespace-nowrap">{formatTime(row.original.createdAt).slice(0, 16)}</span>,
  }),
  invitationColumn.display({
    id: "expires",
    header: "Expires",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatTime(Date.parse(row.original.expiresAt)).slice(0, 16)}</span>
    ),
  }),
  ...(owner
    ? [
        invitationColumn.display({
          id: "actions",
          header: () => <span className="sr-only">Actions</span>,
          enableHiding: false,
          cell: ({ row }) => (
            <Button size="sm" variant="outline" onClick={() => onRevoke(row.original)}>
              Revoke
            </Button>
          ),
        }),
      ]
    : []),
];

const InvitationTable = ({
  rows,
  owner,
  onRevoke,
}: {
  rows: Invitation[];
  owner: boolean;
  onRevoke: (invitation: Invitation) => void;
}) => {
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const columns = useMemo(() => invitationColumnsFor(owner, onRevoke), [owner, onRevoke]);
  const table = useReactTable({
    data: rows,
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
  });
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">
          {rows.length} {rows.length === 1 ? "open invite" : "open invites"}
        </span>
        <ColumnsMenu table={table} />
      </div>
      <Table mobile wrapClassName="sm:max-h-[70dvh] sm:overflow-y-auto">
        <TableHeader className="sticky top-0 z-10">
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => (
                <TableHead key={header.id}>{flexRender(header.column.columnDef.header, header.getContext())}</TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.original.invitationId}>
              {row.getVisibleCells().map((cell) => (
                <TableCell
                  key={cell.id}
                  label={typeof cell.column.columnDef.header === "string" ? cell.column.columnDef.header : undefined}
                  mobile={INVITATION_MOBILE[cell.column.id]}
                >
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};

export const MembersScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/members" });
  const navigate = useNavigate();
  const dialog = useHashDialog();
  const whoami = useWhoami(tenantId);
  const members = useMembers(tenantId);
  const invitations = useInvitations(tenantId);
  const [inviteRole, setInviteRole] = useState<Role>("Member");
  const [removing, setRemoving] = useState<Member | null>(null);
  const [revoking, setRevoking] = useState<Invitation | null>(null);
  const owner = useOwner(tenantId);
  const yourId = whoami.data?.principal.principalId ?? "";
  const tenantName = whoami.data?.tenant.name ?? tenantId;
  const openInvite = (role: Role) => {
    setInviteRole(role);
    void navigate({ to: ".", hash: "invite", search: (search) => search });
  };

  const memberList = () => {
    if (members.isPending) return <TableSkeleton rows={3} />;
    if (members.isError) return <ProblemBlock error={members.error} onRetry={() => void members.refetch()} />;
    return (
      <MemberTable
        rows={members.data.map((member) => ({ member, you: member.principalId === yourId }))}
        owner={owner}
        onRemove={setRemoving}
      />
    );
  };

  const invitationList = () => {
    if (invitations.isPending) return <TableSkeleton rows={1} />;
    if (invitations.isError) {
      return <ProblemBlock error={invitations.error} onRetry={() => void invitations.refetch()} />;
    }
    if (invitations.data.length === 0) return <p className="text-sm text-muted-foreground">No open invites.</p>;
    return <InvitationTable rows={invitations.data} owner={owner} onRevoke={setRevoking} />;
  };

  return (
    <>
      <PageHeader
        title="Members"
        actions={owner ? <Button onClick={() => openInvite("Member")}>Invite</Button> : undefined}
      />
      <div className="grid gap-6">
        {memberList()}
        <section className="grid gap-3" aria-labelledby="open-invites">
          <h2 id="open-invites" className="font-semibold">
            Open invites
          </h2>
          {invitationList()}
          <p className="text-sm text-muted-foreground">
            An invite stays open until the person accepts it, an Owner revokes it, or it expires after seven days.
          </p>
          {whoami.isSuccess && !owner && (
            <p className="text-sm">Only an Owner invites and removes members. Owners are listed above.</p>
          )}
        </section>
      </div>
      {dialog.isOpen("invite") && (
        <InviteMemberDialog
          tenantId={tenantId}
          tenantName={tenantName}
          initialRole={inviteRole}
          onClose={dialog.close}
        />
      )}
      {removing !== null && (
        <RemoveMemberDialog
          tenantId={tenantId}
          member={removing}
          you={removing.principalId === yourId}
          onClose={() => setRemoving(null)}
          onInviteOwner={() => {
            setRemoving(null);
            openInvite("Owner");
          }}
        />
      )}
      {revoking !== null && (
        <RevokeInvitationDialog tenantId={tenantId} invitation={revoking} onClose={() => setRevoking(null)} />
      )}
    </>
  );
};
