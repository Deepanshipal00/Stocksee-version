
import { randomUUID } from "node:crypto";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { and, desc, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { writeDb } from "@/db/write";

import {
    users,
    staffPermissions,
    staffInvitations,
    staffAccessAudit,
} from "@/db/schema";

import { savePermissionsSchema } from "@/lib/staff/validation";
import { isSameOrigin, errorResponse } from "@/lib/api/error-response";

function normalizeEmail(value: string) {
    return value.trim().toLowerCase();
}

export async function POST(request: Request) {
    try {
        // 1. Clerk authentication
        const { userId } = await auth();

        if (!userId) {
            return Response.json(
                { error: "Sign in required" },
                { status: 401 }
            );
        }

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

        const clerk = await clerkClient();

        // 2. Verify live Clerk membership and user identity
        let member;
        let clerkUser;



        try {
            const [membershipResult, userResult] =
                await Promise.all([
                    clerk.organizations.getOrganizationMembershipList({
                        organizationId,
                        userId: [userId],
                        limit: 1,
                    }),
                    clerk.users.getUser(userId),
                ]);

            member = membershipResult.data.find(
                (m) => m.publicUserData?.userId === userId
            );

            clerkUser = userResult;
        } catch {
            return Response.json(
                { error: "Identity verification unavailable" },
                { status: 503 }
            );
        }

        if (!member) {
            return Response.json(
                { error: "Organization membership required" },
                { status: 403 }
            );
        }

        // Only verified email addresses can match invitations.
        const verifiedEmails = clerkUser.emailAddresses
            .filter(
                (email) => email.verification?.status === "verified"
            )
            .map((email) =>
                normalizeEmail(email.emailAddress)
            );

        if (verifiedEmails.length === 0) {
            return Response.json(
                { error: "Verified email required" },
                { status: 403 }
            );
        }

        // 3. Find the approved invitation in Neon
        const invitations = await db
            .select()
            .from(staffInvitations)
            .where(
                and(
                    eq(staffInvitations.clerkOrganizationId, organizationId),
                    inArray(
                        staffInvitations.emailAddress,
                        verifiedEmails
                    ),
                    inArray(
                        staffInvitations.status,
                        ["pending", "accepted"]
                    )
                )
            )
            .orderBy(desc(staffInvitations.createdAt));

        const invitation = invitations[0];

        if (!invitation || !invitation.clerkInvitationId) {
            return Response.json(
                { error: "Approved invitation not found" },
                { status: 403 }
            );
        }

        // 4. Confirm the actual Clerk invitation was accepted
        let clerkInvitation;

        try {
            clerkInvitation =
                await clerk.organizations.getOrganizationInvitation({
                    organizationId,
                    invitationId: invitation.clerkInvitationId,
                });
        } catch {
            return Response.json(
                { error: "Invitation verification unavailable" },
                { status: 503 }
            );
        }

        if (
            clerkInvitation.status !== "accepted" ||
            clerkInvitation.organizationId !== organizationId ||
            clerkInvitation.id !== invitation.clerkInvitationId ||
            normalizeEmail(clerkInvitation.emailAddress) !==
            invitation.emailAddress ||
            clerkInvitation.role !== "org:member"
        ) {
            return Response.json(
                { error: "Invitation is not valid for provisioning" },
                { status: 409 }
            );
        }

        // 5. Validate approved permissions again
        const approved = savePermissionsSchema.safeParse({
            permissions: invitation.permissionsSnapshot,
        });

        if (
            !approved.success ||
            invitation.role === "owner" ||
            (invitation.role === "viewer" &&
                approved.data.permissions.some((p) => p.canManage))
        ) {
            return Response.json(
                { error: "Invitation permissions require review" },
                { status: 409 }
            );
        }

        // 6. Atomically provision the employee in Neon

        const employeeName =
            clerkUser.username?.trim() ||
            [clerkUser.firstName, clerkUser.lastName]
                .filter(Boolean)
                .join(" ")
                .trim() ||
            invitation.emailAddress;


        const result = await writeDb.transaction(async (tx) => {
            const [locked] = await tx
                .select()
                .from(staffInvitations)
                .where(eq(staffInvitations.id, invitation.id))
                .for("update");

            if (!locked) {
                return { outcome: "conflict" } as const;
            }

            // A repeated request should not create another employee.
            if (locked.status === "accepted") {
                if (!locked.acceptedUserId) {
                    return { outcome: "conflict" } as const;
                }

                const [existing] = await tx
                    .select({
                        id: users.id,
                        clerkUserId: users.clerkUserId,
                    })
                    .from(users)
                    .where(eq(users.id, locked.acceptedUserId))
                    .limit(1);

                if (existing?.clerkUserId === userId) {
                    return {
                        outcome: "already",
                        id: existing.id,
                    } as const;
                }

                return { outcome: "conflict" } as const;
            }

            if (
                locked.status !== "pending" ||
                locked.clerkInvitationId !== clerkInvitation.id ||
                locked.role === "owner"
            ) {
                return { outcome: "conflict" } as const;
            }

            // Revalidate the locked invitation's snapshot.
            const validated = savePermissionsSchema.safeParse({
                permissions: locked.permissionsSnapshot,
            });

            if (
                !validated.success ||
                (locked.role === "viewer" &&
                    validated.data.permissions.some((p) => p.canManage))
            ) {
                return { outcome: "conflict" } as const;
            }

            const [existingUser] = await tx
                .select({ id: users.id })
                .from(users)
                .where(eq(users.clerkUserId, userId))
                .limit(1);

            // Existing accounts require separate reconciliation.
            if (existingUser) {
                return { outcome: "conflict" } as const;
            }

            const newUserId = randomUUID();

            await tx.insert(users).values({
                id: newUserId,
                clerkUserId: userId,
                displayName: employeeName || null,
                emailAddress: locked.emailAddress,
                role: locked.role,
                isActive: true,
            });


            await tx.insert(staffPermissions).values(
                validated.data.permissions.map((permission) => ({
                    userId: newUserId,
                    ...permission,
                }))
            );

            await tx.insert(staffAccessAudit).values({
                actorUserId: locked.invitedByUserId,
                targetUserId: newUserId,
                action: "staff.provisioned",
                before: {},
                after: {
                    role: locked.role,
                    permissions: validated.data.permissions,
                },
            });

            await tx
                .update(staffInvitations)
                .set({
                    status: "accepted",
                    acceptedUserId: newUserId,
                    acceptedAt: new Date(),
                    updatedAt: new Date(),
                })
                .where(eq(staffInvitations.id, locked.id));

            return {
                outcome: "created",
                id: newUserId,
            } as const;
        });

        if (result.outcome === "conflict") {
            return Response.json(
                { error: "Provisioning requires review" },
                { status: 409 }
            );
        }

        return Response.json(
            {
                success: true,
                status:
                    result.outcome === "created"
                        ? "provisioned"
                        : "already_provisioned",
                userId: result.id,
            },
            {
                status: result.outcome === "created" ? 201 : 200,
                headers: {
                    "Cache-Control": "private, no-store",
                },
            }
        );
    } catch (error) {
        return errorResponse(error);
    }
}
