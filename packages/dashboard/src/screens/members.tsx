import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { failureOf, type Invitation, type Member, type Role } from "../api/port";
import { ConfirmDialog } from "../components/confirm-dialog";
import { ListTable, type MobileCell } from "../components/list-table";
import { PageHeader } from "../components/page-header";
import { ProblemBlock } from "../components/problem-block";
import { RoleBadge } from "../components/role-badge";
import { Button } from "../components/ui/button";
import { useTenantApi } from "../context";
import { formatMinute } from "../fleet";
import { useHashDialog } from "../hash-dialog";
import { bySoonest, byText, byTime, useListPage, useListSearch } from "../list-search";
import { memberKeys, useOwner, useWhoami } from "../queries";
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

const memberColumn = createColumnHelper<Member>();

const MEMBER_SORTS = { email: byText("Email", "Email"), role: byText("Role", "Role") };

const MEMBER_MOBILE: MobileCell = {
  email: "primary",
  role: "summary",
  actions: "action",
};

const memberColumnsFor = (yourId: string, owner: boolean, onRemove: (member: Member) => void) => [
  memberColumn.display({
    id: "email",
    header: "Email",
    enableHiding: false,
    cell: ({ row }) => (
      <span className="font-medium wrap-anywhere">
        {row.original.email}
        {row.original.principalId === yourId && <span className="font-normal text-muted-foreground"> (you)</span>}
      </span>
    ),
  }),
  memberColumn.display({
    id: "role",
    header: "Role",
    cell: ({ row }) => <RoleBadge role={row.original.role} />,
  }),
  ...(owner
    ? [
        memberColumn.display({
          id: "actions",
          header: () => <span className="sr-only">Actions</span>,
          enableHiding: false,
          cell: ({ row }) => (
            <Button size="sm" variant="outline" onClick={() => onRemove(row.original)}>
              Remove
            </Button>
          ),
        }),
      ]
    : []),
];

const invitationColumn = createColumnHelper<Invitation>();

const INVITATION_SORTS = {
  email: byText("Email", "Email"),
  role: byText("Role", "Role"),
  invited: byTime("Created", "Invited"),
  expires: bySoonest("Expires", "Expires"),
};

const INVITATION_MOBILE: MobileCell = {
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
    cell: ({ row }) => <span className="whitespace-nowrap">{formatMinute(row.original.createdAt)}</span>,
  }),
  invitationColumn.display({
    id: "expires",
    header: "Expires",
    cell: ({ row }) => <span className="whitespace-nowrap">{formatMinute(Date.parse(row.original.expiresAt))}</span>,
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

export const MembersScreen = () => {
  const { tenantId } = useParams({ from: "/t/$tenantId/members" });
  const navigate = useNavigate();
  const dialog = useHashDialog();
  const whoami = useWhoami(tenantId);
  const api = useTenantApi(tenantId);
  const memberSearch = useListSearch(MEMBER_SORTS, "EmailAscending");
  const members = useListPage(memberKeys.members(tenantId), memberSearch.query, api.listMemberPage, memberSearch);
  const invitationSearch = useListSearch(INVITATION_SORTS, "CreatedDescending", "invite-");
  const invitations = useListPage(
    memberKeys.invitations(tenantId),
    invitationSearch.query,
    api.listInvitationPage,
    invitationSearch,
  );
  const [inviteRole, setInviteRole] = useState<Role>("Member");
  const [removing, setRemoving] = useState<Member | null>(null);
  const [revoking, setRevoking] = useState<Invitation | null>(null);
  const owner = useOwner(tenantId);
  const yourId = whoami.data?.principal.principalId ?? "";
  const tenantName = whoami.data?.tenant.name ?? tenantId;
  const memberColumns = useMemo(() => memberColumnsFor(yourId, owner, setRemoving), [yourId, owner]);
  const invitationColumns = useMemo(() => invitationColumnsFor(owner, setRevoking), [owner]);
  const openInvite = (role: Role) => {
    setInviteRole(role);
    void navigate({ to: ".", hash: "invite", search: (search) => search });
  };

  const memberList = () => {
    if (members.isError) return <ProblemBlock error={members.error} onRetry={() => void members.refetch()} />;
    return (
      <ListTable
        list={memberSearch}
        page={members.data}
        refreshing={members.isPlaceholderData}
        columns={memberColumns}
        keyOf={(member) => member.principalId}
        mobileCell={MEMBER_MOBILE}
        noun="member"
        hint="Search email"
      />
    );
  };

  const invitationList = () => {
    if (invitations.isError) {
      return <ProblemBlock error={invitations.error} onRetry={() => void invitations.refetch()} />;
    }
    if (invitations.isEmpty) return <p className="text-sm text-muted-foreground">No open invites.</p>;
    return (
      <ListTable
        list={invitationSearch}
        page={invitations.data}
        refreshing={invitations.isPlaceholderData}
        columns={invitationColumns}
        keyOf={(invitation) => invitation.invitationId}
        mobileCell={INVITATION_MOBILE}
        noun="open invite"
        hint="Search email"
      />
    );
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
