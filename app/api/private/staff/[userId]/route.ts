
import { z } from "zod";
import { eq } from "drizzle-orm";
import { clerkClient } from "@clerk/nextjs/server";

import { db } from "@/db";
import { writeDb } from "@/db/write";
import { users, staffAccessAudit } from "@/db/schema";

import { requireOwner } from "@/lib/auth/require-owner";
import { AccessError } from "@/lib/auth/require-access";
import {
  errorResponse,
  isSameOrigin,
} from "@/lib/api/error-response";

type Context = {
  params: Promise<{ userId: string }>;
};

const statusSchema = z.object({
  isActive: z.boolean(),
}).strict();

export async function PATCH(
  request: Request,
  context: Context
) {
  try {
    const actor = await requireOwner();

    if (!isSameOrigin(request)) {
      return Response.json(
        { error: "Invalid request origin" },
        { status: 403 }
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return Response.json(
        { error: "Invalid JSON" },
        { status: 400 }
      );
    }

    const parsed = statusSchema.safeParse(body);

    if (!parsed.success) {
      return Response.json(
        { error: "Invalid status request" },
        { status: 400 }
      );
    }

    const requestedStatus = parsed.data.isActive;
    const { userId } = await context.params;

    // Reactivation requires current Clerk membership.
    if (requestedStatus) {
      const [target] = await db
        .select({
          clerkUserId: users.clerkUserId,
          role: users.role,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      if (!target) {
        return Response.json(
          { error: "Employee not found" },
          { status: 404 }
        );
      }

      if (target.role === "owner") {
        return Response.json(
          { error: "Owner account is protected" },
          { status: 403 }
        );
      }

      const organizationId =
        process.env.CLERK_ORGANIZATION_ID;

      if (!organizationId) {
        throw new AccessError(
          503,
          "Organization configuration unavailable"
        );
      }

      let isMember: boolean;

      try {
        const clerk = await clerkClient();

        const response =
          await clerk.organizations.getOrganizationMembershipList({
            organizationId,
            userId: [target.clerkUserId],
            limit: 1,
          });

        isMember = response.data.some(
          (membership) =>
            membership.publicUserData?.userId ===
            target.clerkUserId
        );
      } catch {
        throw new AccessError(
          503,
          "Clerk membership verification unavailable"
        );
      }

      if (!isMember) {
        return Response.json(
          { error: "Employee must rejoin the Organization" },
          { status: 409 }
        );
      }
    }

    const result = await writeDb.transaction(async (tx) => {
      const [currentActor] = await tx
        .select({
          role: users.role,
          isActive: users.isActive,
        })
        .from(users)
        .where(eq(users.id, actor.userId))
        .for("update");

      if (
        !currentActor ||
        currentActor.role !== "owner" ||
        !currentActor.isActive
      ) {
        throw new AccessError(
          403,
          "Owner access revoked"
        );
      }

      const [employee] = await tx
        .select({
          id: users.id,
          role: users.role,
          isActive: users.isActive,
        })
        .from(users)
        .where(eq(users.id, userId))
        .for("update");

      if (!employee) return "not_found";

      if (employee.role === "owner") {
        return "owner_protected";
      }

      if (employee.isActive === requestedStatus) {
        return "unchanged";
      }

      await tx
        .update(users)
        .set({ isActive: requestedStatus })
        .where(eq(users.id, userId));

      await tx.insert(staffAccessAudit).values({
        actorUserId: actor.userId,
        targetUserId: userId,
        action: requestedStatus
          ? "staff.reactivated"
          : "staff.deactivated",
        before: { isActive: employee.isActive },
        after: { isActive: requestedStatus },
      });

      return requestedStatus
        ? "activated"
        : "deactivated";
    });

    if (result === "not_found") {
      return Response.json(
        { error: "Employee not found" },
        { status: 404 }
      );
    }

    if (result === "owner_protected") {
      return Response.json(
        { error: "Owner account is protected" },
        { status: 403 }
      );
    }

    return Response.json(
      { success: true, status: result },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
