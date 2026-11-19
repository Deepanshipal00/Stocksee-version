import { auth } from "@clerk/nextjs/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function GET() {
  const { userId, orgId } = await auth();

  // 1. Authentication
  if (!userId) {
    return Response.json(
      { error: "Not authenticated" },
      { status: 401 }
    );
  }

  // 2. Manufacturer organization membership
  const expectedOrgId =
    process.env.CLERK_ORGANIZATION_ID;

  if (!expectedOrgId || orgId !== expectedOrgId) {
    return Response.json(
      { error: "Organization access denied" },
      { status: 403 }
    );
  }

  // 3. Internal StockSee access
  const [user] = await db
    .select({
      id: users.id,
      role: users.role,
    })
    .from(users)
    .where(eq(users.clerkUserId, userId))
    .limit(1);

  if (!user) {
    return Response.json(
      { error: "User not provisioned" },
      { status: 403 }
    );
  }

  return Response.json({
    id: user.id,
    role: user.role,
  });
}