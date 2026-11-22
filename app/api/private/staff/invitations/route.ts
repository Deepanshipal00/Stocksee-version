
import { clerkClient } from "@clerk/nextjs/server";
import { and, eq, inArray, sql } from "drizzle-orm";

import { writeDb } from "@/db/write";
import { staffInvitations } from "@/db/schema";

import { requireOwner } from "@/lib/auth/require-owner";
import { errorResponse, isSameOrigin } from "@/lib/api/error-response";
import { createInvitationSchema } from "@/lib/staff/invitation-validation";

// This code uses the existing Node.js default runtime.
// Do not add `export const runtime` with Cache Components enabled.

const OPEN_STATUSES = [
  "creating",
  "pending",
  "needs_review",
] as const;

export async function POST(request: Request) {
  try {
    // 1. Verify the signed-in StockSee Owner.
    const owner = await requireOwner();

    if (!isSameOrigin(request)) {
      return Response.json(
        { error: "Invalid request origin" },
        { status: 403 }
      );
    }

    const organizationId = process.env.CLERK_ORGANIZATION_ID;
    const maxMembers = Number(
      process.env.STOCKSEE_MAX_ORG_USERS ?? "4"
    );

    if (
      !organizationId ||
      !Number.isSafeInteger(maxMembers) ||
      maxMembers < 1 ||
      maxMembers > 20
    ) {
      return Response.json(
        { error: "Organization configuration invalid" },
        { status: 503 }
      );
    }

    // 2. Limit the request size and validate the data.
    const rawBody = await request.text();

    if (rawBody.length > 16_384) {
      return Response.json(
        { error: "Request too large" },
        { status: 413 }
      );
    }

    let body: unknown;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return Response.json(
        { error: "Invalid JSON" },
        { status: 400 }
      );
    }

    const parsed = createInvitationSchema.safeParse(body);

    if (!parsed.success) {
      return Response.json(
        { error: "Invalid invitation details" },
        { status: 400 }
      );
    }

    const {
      emailAddress,
      role,
      permissions,
    } = parsed.data;

    // 3. Read current membership and pending invitations.
    const clerk = await clerkClient();

    const [members, pending] = await Promise.all([
      clerk.organizations.getOrganizationMembershipList({
        organizationId,
        limit: 100,
      }),
      clerk.organizations.getOrganizationInvitationList({
        organizationId,
        status: ["pending"],
        limit: 100,
      }),
    ]);

    // Do not make decisions from incomplete pagination.
    if (members.totalCount > members.data.length ||pending.totalCount > pending.data.length) {
      return Response.json(
        { error: "Invitation count unavailable" },
        { status: 503 }
      );
    }

    const memberEmails = new Set(
      members.data
        .map((member) =>
          member.publicUserData?.identifier?.toLowerCase()
        )
        .filter((email): email is string => !!email)
    );

    if (memberEmails.has(emailAddress)) {
      return Response.json(
        { error: "Employee is already a member" },
        { status: 409 }
      );
    }

    const clerkPendingEmails = new Set(
      pending.data.map((invitation) =>
        invitation.emailAddress.toLowerCase()
      )
    );

    if (clerkPendingEmails.has(emailAddress)) {
      return Response.json(
        { error: "Invitation already pending in Clerk" },
        { status: 409 }
      );
    }

    // 4. Reserve an invitation slot in Neon.
    const reservation = await writeDb.transaction(async (tx) => {
      // Serialize invitation reservations in this dedicated DB.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(53712, 52)`
      );

      const openInvitations = await tx
        .select({
          emailAddress: staffInvitations.emailAddress,
        })
        .from(staffInvitations)
        .where(
          and(
            eq(staffInvitations.clerkOrganizationId, organizationId),
            inArray(staffInvitations.status, [...OPEN_STATUSES])
          )
        );

      const localEmails = openInvitations.map(
        (invitation) => invitation.emailAddress.toLowerCase()
      );

      if (localEmails.includes(emailAddress)) {
        return { outcome: "duplicate" } as const;
      }

      // The same invitation can exist in Clerk and Neon.
      // Count its email only once.
      const pendingEmails = new Set([
        ...clerkPendingEmails,
        ...localEmails,
      ]);

      // A pending entry for an existing member isn't a new seat.
      for (const email of memberEmails) {
        pendingEmails.delete(email);
      }

      const occupiedSlots =
        members.totalCount + pendingEmails.size;

      if (occupiedSlots >= maxMembers) {
        return { outcome: "full" } as const;
      }

      const [invitation] = await tx
        .insert(staffInvitations)
        .values({
          emailAddress,
          clerkOrganizationId: organizationId,
          role,
          permissionsSnapshot: permissions,
          status: "creating",
          invitedByUserId: owner.userId,
        })
        .returning({ id: staffInvitations.id });

      return {
        outcome: "reserved",
        id: invitation.id,
      } as const;
    });

    if (reservation.outcome === "duplicate") {
      return Response.json(
        { error: "An invitation already exists for this email" },
        { status: 409 }
      );
    }

    if (reservation.outcome === "full") {
      return Response.json(
        { error: `Organization limit of ${maxMembers} reached` },
        { status: 409 }
      );
    }

    const localInvitationId = reservation.id;

    // 5. Create the actual Clerk Organization invitation.
    let clerkInvitation;

    try {
      clerkInvitation =
        await clerk.organizations.createOrganizationInvitation({
          organizationId,
          inviterUserId: owner.clerkUserId,
          emailAddress,
          role: "org:member",
        });
    } catch (error) {
      // The external request could have failed before OR after
      // Clerk created the invitation. Do not blindly retry.
      console.error("Clerk invitation needs review", error);

      try {
        await writeDb
          .update(staffInvitations)
          .set({
            status: "needs_review",
            updatedAt: new Date(),
          })
          .where(eq(staffInvitations.id, localInvitationId));
      } catch (updateError) {
        console.error(
          "Invitation review status could not be saved",
          updateError
        );
      }

      return Response.json(
        {
          error:
            "Invitation outcome requires review. " +
            "Check Clerk and Neon before retrying.",
          invitationId: localInvitationId,
        },
        { status: 502 }
      );
    }

    // 6. Save the Clerk invitation ID in Neon.
    try {
      await writeDb
        .update(staffInvitations)
        .set({
          clerkInvitationId: clerkInvitation.id,
          status: "pending",
          updatedAt: new Date(),
        })
        .where(eq(staffInvitations.id, localInvitationId));
    } catch (error) {
      console.error(
        "Clerk invitation created but Neon update failed",
        {
          localInvitationId,
          clerkInvitationId: clerkInvitation.id,
          error,
        }
      );

      return Response.json(
        {
          error:
            "Clerk invitation was created, but StockSee " +
            "requires reconciliation.",
          invitationId: localInvitationId,
        },
        { status: 503 }
      );
    }

    // 7. Return success without exposing invitation tokens.
    return Response.json(
      {
        success: true,
        invitationId: localInvitationId,
        emailAddress,
        status: "pending",
      },
      {
        status: 201,
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
