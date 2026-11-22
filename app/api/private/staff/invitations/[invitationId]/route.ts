
import { clerkClient } from "@clerk/nextjs/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { writeDb } from "@/db/write";
import { staffInvitations } from "@/db/schema";

import { requireOwner } from "@/lib/auth/require-owner";
import {
  errorResponse,
  isSameOrigin,
} from "@/lib/api/error-response";

type Context = {
  params: Promise<{ invitationId: string }>;
};

const idSchema = z.string().uuid();

const openStatuses = [
  "creating",
  "pending",
  "needs_review",
] as const;

async function getLocalInvitation(
  context: Context,
  organizationId: string
) {
  const { invitationId } = await context.params;

  if (!idSchema.safeParse(invitationId).success) {
    return null;
  }

  const [invitation] = await db
    .select()
    .from(staffInvitations)
    .where(
      and(
        eq(staffInvitations.id, invitationId),
        eq(
          staffInvitations.clerkOrganizationId,
          organizationId
        )
      )
    )
    .limit(1);

  return invitation ?? null;
}

// Update only an invitation that is still unfinished.
// Never overwrite a provisioned employee's accepted record.
async function updateLocalStatus(
  invitationId: string,
  status: "pending" | "revoked" | "expired"
) {
  const [updated] = await writeDb
    .update(staffInvitations)
    .set({
      status,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(staffInvitations.id, invitationId),
        inArray(staffInvitations.status, [...openStatuses])
      )
    )
    .returning({ id: staffInvitations.id });

  return Boolean(updated);
}

// POST — Check Clerk and reconcile the local status.
export async function POST(
  request: Request,
  context: Context
) {
  try {
    await requireOwner();

    if (!isSameOrigin(request)) {
      return Response.json(
        { error: "Invalid request origin" },
        { status: 403 }
      );
    }

    const organizationId =
      process.env.CLERK_ORGANIZATION_ID;

    if (!organizationId) {
      return Response.json(
        { error: "Organization not configured" },
        { status: 503 }
      );
    }

    const local = await getLocalInvitation(
      context,
      organizationId
    );

    if (!local) {
      return Response.json(
        { error: "Invitation not found" },
        { status: 404 }
      );
    }

    if (local.status === "accepted") {
      return Response.json({
        status: "provisioned",
        message: "Employee already provisioned",
      });
    }

    if (
      local.status === "revoked" ||
      local.status === "expired"
    ) {
      return Response.json({
        status: local.status,
      });
    }

    if (!local.clerkInvitationId) {
      return Response.json(
        {
          error:
            "Clerk invitation ID is missing. " +
            "Manual reconciliation required.",
        },
        { status: 409 }
      );
    }

    const clerk = await clerkClient();

    let external;

    try {
      external =
        await clerk.organizations.getOrganizationInvitation({
          organizationId,
          invitationId: local.clerkInvitationId,
        });
    } catch {
      return Response.json(
        {
          error:
            "Cannot verify invitation in Clerk. " +
            "Do not release its reserved place.",
        },
        { status: 503 }
      );
    }

    // Confirm Clerk and Neon refer to the same invitation.
    if (
      external.id !== local.clerkInvitationId ||
      external.organizationId !== organizationId ||
      external.emailAddress.trim().toLowerCase() !==
        local.emailAddress.trim().toLowerCase()
    ) {
      return Response.json(
        { error: "Invitation identity mismatch" },
        { status: 409 }
      );
    }

    // An accepted Clerk invitation still needs Neon
    // provisioning through /onboarding.
    if (external.status === "accepted") {
      return Response.json({
        status: "awaiting_provisioning",
        message:
          "Accepted in Clerk. Employee must complete StockSee onboarding.",
      });
    }

    if (
      external.status !== "pending" &&
      external.status !== "revoked" &&
      external.status !== "expired"
    ) {
      return Response.json(
        { error: "Unknown invitation status" },
        { status: 409 }
      );
    }

    const updated = await updateLocalStatus(
      local.id,
      external.status
    );

    if (!updated) {
      return Response.json(
        { error: "Invitation changed; refresh and retry" },
        { status: 409 }
      );
    }

    return Response.json({
      success: true,
      status: external.status,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

// DELETE — Revoke a pending Clerk invitation.
export async function DELETE(
  request: Request,
  context: Context
) {
  try {
    const owner = await requireOwner();

    if (!isSameOrigin(request)) {
      return Response.json(
        { error: "Invalid request origin" },
        { status: 403 }
      );
    }

    const organizationId =
      process.env.CLERK_ORGANIZATION_ID;

    if (!organizationId) {
      return Response.json(
        { error: "Organization not configured" },
        { status: 503 }
      );
    }

    const local = await getLocalInvitation(
      context,
      organizationId
    );

    if (!local) {
      return Response.json(
        { error: "Invitation not found" },
        { status: 404 }
      );
    }

    if (local.status === "revoked") {
      return Response.json({
        success: true,
        status: "already_revoked",
      });
    }

    if (
      local.status === "accepted" ||
      local.status === "expired" ||
      local.acceptedUserId
    ) {
      return Response.json(
        { error: "Invitation cannot be revoked" },
        { status: 409 }
      );
    }

    if (!local.clerkInvitationId) {
      return Response.json(
        { error: "Manual reconciliation required" },
        { status: 409 }
      );
    }

    const clerk = await clerkClient();

    let external;

    try {
      external =
        await clerk.organizations.getOrganizationInvitation({
          organizationId,
          invitationId: local.clerkInvitationId,
        });
    } catch {
      return Response.json(
        { error: "Clerk status verification unavailable" },
        { status: 503 }
      );
    }

    if (
      external.id !== local.clerkInvitationId ||
      external.organizationId !== organizationId ||
      external.emailAddress.trim().toLowerCase() !==
        local.emailAddress.trim().toLowerCase()
    ) {
      return Response.json(
        { error: "Invitation identity mismatch" },
        { status: 409 }
      );
    }

    if (external.status === "accepted") {
      return Response.json(
        {
          error:
            "Employee already accepted. " +
            "Complete onboarding instead.",
        },
        { status: 409 }
      );
    }

    if (external.status === "pending") {
      try {
        const revoked =
          await clerk.organizations.revokeOrganizationInvitation({
            organizationId,
            invitationId: local.clerkInvitationId,
            requestingUserId: owner.clerkUserId,
          });

        if (revoked.status !== "revoked") {
          return Response.json(
            { error: "Revocation not confirmed" },
            { status: 503 }
          );
        }
      } catch {
        return Response.json(
          {
            error:
              "Revocation outcome uncertain. " +
              "Check Clerk before retrying.",
          },
          { status: 503 }
        );
      }
    } else if (
      external.status !== "revoked" &&
      external.status !== "expired"
    ) {
      return Response.json(
        { error: "Invitation status needs review" },
        { status: 409 }
      );
    }

    // Synchronize the confirmed external state.
    const finalStatus =
      external.status === "expired" ? "expired" : "revoked";

    try {
      const updated = await updateLocalStatus(
        local.id,
        finalStatus
      );

      if (!updated) {
        return Response.json(
          {
            error:
              "Invitation changed during revocation. " +
              "Reconcile its current status.",
          },
          { status: 409 }
        );
      }
    } catch {
      return Response.json(
        {
          error:
            "Clerk state changed but Neon could not update. " +
            "Reconcile this invitation.",
        },
        { status: 503 }
      );
    }

    return Response.json({
      success: true,
      status: finalStatus,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
