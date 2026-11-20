
import { db } from "@/db";
import { users } from "@/db/schema";

import { requireOwner } from "@/lib/auth/require-owner";
import { errorResponse } from "@/lib/api/error-response";

export async function GET() {
  try {
    await requireOwner();

    const staff = await db
      .select({
        id: users.id,
        clerkUserId: users.clerkUserId,
        role: users.role,
        isActive: users.isActive,
      })
      .from(users)
      .orderBy(users.createdAt);

    return Response.json(
      { staff },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
