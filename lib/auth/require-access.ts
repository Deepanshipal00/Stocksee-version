import "server-only";

import {
  auth,
  clerkClient,
} from "@clerk/nextjs/server";

import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";

export class AccessError extends Error {
  constructor(
    public status: 401 | 403 | 503,
    message: string
  ) {
    super(message);
  }
}

export async function requireStockSeeAccess() {
  const { userId, orgId } = await auth();

  if (!userId) {
    throw new AccessError(401, "Not authenticated");
  }

  const expectedOrgId =
    process.env.CLERK_ORGANIZATION_ID;

  if (!expectedOrgId || orgId !== expectedOrgId) {
    throw new AccessError(403, "Organization access denied");
  }

  // Check CURRENT membership with Clerk.
  let membershipIsActive = false;

  try {
    const client = await clerkClient();

    const result =
      await client.organizations.getOrganizationMembershipList({
        organizationId: expectedOrgId,
        userId: [userId],
        limit: 1,
      });

    membershipIsActive = result.data.some(
      (member) => member.publicUserData?.userId === userId
    );
  } catch {
    throw new AccessError(
      503,
      "Membership verification unavailable"
    );
  }

  if (!membershipIsActive) {
    throw new AccessError(403, "Membership revoked");
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.clerkUserId, userId))
    .limit(1);

  if (!user || !user.isActive) {
    throw new AccessError(403, "StockSee access denied");
  }

  return {
    userId: user.id,
    clerkUserId: user.clerkUserId,
    role: user.role,
  };
}