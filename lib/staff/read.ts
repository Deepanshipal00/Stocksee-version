import "server-only";

import { clerkClient } from "@clerk/nextjs/server";
import { desc, eq } from "drizzle-orm";

import { db } from "@/db";
import { staffInvitations, users } from "@/db/schema";
import { AccessError } from "@/lib/auth/require-access";

export type StaffReadResult<T> =
  | { data: T; error?: never }
  | { data?: never; error: string };

export async function getStaffDirectory() {
  const staff = await db
    .select({
      id: users.id,
      clerkUserId: users.clerkUserId,
      displayName: users.displayName,
      emailAddress: users.emailAddress,
      role: users.role,
      isActive: users.isActive,
    })
    .from(users)
    .orderBy(users.createdAt);

  return { staff };
}

export type StaffDirectoryData = Awaited<ReturnType<typeof getStaffDirectory>>;

export async function getInvitationSummary() {
  const organizationId = process.env.CLERK_ORGANIZATION_ID;
  const maxUsers = Number(process.env.STOCKSEE_MAX_ORG_USERS ?? "4");

  if (!organizationId || !Number.isSafeInteger(maxUsers) || maxUsers < 1 || maxUsers > 20) {
    throw new AccessError(503, "Organization configuration invalid");
  }

  const clerk = await clerkClient();
  const [members, pending, localInvitations] = await Promise.all([
    clerk.organizations.getOrganizationMembershipList({ organizationId, limit: 100 }),
    clerk.organizations.getOrganizationInvitationList({
      organizationId,
      status: ["pending"],
      limit: 100,
    }),
    db.select({
      id: staffInvitations.id,
      emailAddress: staffInvitations.emailAddress,
      role: staffInvitations.role,
      status: staffInvitations.status,
      createdAt: staffInvitations.createdAt,
    })
      .from(staffInvitations)
      .where(eq(staffInvitations.clerkOrganizationId, organizationId))
      .orderBy(desc(staffInvitations.createdAt)),
  ]);

  if (members.totalCount > members.data.length || pending.totalCount > pending.data.length) {
    throw new AccessError(503, "Capacity information unavailable");
  }

  const memberEmails = new Set(
    members.data
      .map((member) => member.publicUserData?.identifier?.trim().toLowerCase())
      .filter((email): email is string => !!email)
  );
  const openStatuses = new Set(["creating", "pending", "needs_review"]);
  const reservedEmails = new Set([
    ...pending.data.map((invitation) => invitation.emailAddress.toLowerCase()),
    ...localInvitations
      .filter((invitation) => openStatuses.has(invitation.status))
      .map((invitation) => invitation.emailAddress.toLowerCase()),
  ]);

  for (const email of memberEmails) {
    reservedEmails.delete(email);
  }

  return {
    capacity: {
      maxUsers,
      members: members.totalCount,
      reserved: reservedEmails.size,
      remaining: Math.max(0, maxUsers - members.totalCount - reservedEmails.size),
    },
    invitations: localInvitations.slice(0, 20).map((invitation) => ({
      ...invitation,
      createdAt: invitation.createdAt.toISOString(),
    })),
  };
}

export type InvitationSummary = Awaited<ReturnType<typeof getInvitationSummary>>;
