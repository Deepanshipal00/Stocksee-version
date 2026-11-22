
import { db } from "@/db";
import { writeDb } from "@/db/write";

import {
  users,
  staffPermissions,
  staffAccessAudit,
  permissionModules,
} from "@/db/schema";

import { eq } from "drizzle-orm";
import { requireOwner } from "@/lib/auth/require-owner";
import {
  errorResponse,
  isSameOrigin,
} from "@/lib/api/error-response";

import { savePermissionsSchema } from "@/lib/staff/validation";
import { AccessError } from "@/lib/auth/require-access";


type Context = {
  params: Promise<{ userId: string }>;
};

// Read an employee's individual permissions
export async function GET(
  _request: Request,
  context: Context
) {
  try {
    await requireOwner();

    const { userId } = await context.params;

    const rows = await db
      .select({
        employee: {
          id: users.id,
          role: users.role,
          isActive: users.isActive,
        },
        permission: {
          module: staffPermissions.module,
          canView: staffPermissions.canView,
          canDetails: staffPermissions.canDetails,
          canManage: staffPermissions.canManage,
        },
      })
      .from(users)
      .leftJoin(staffPermissions, eq(staffPermissions.userId, users.id))
      .where(eq(users.id, userId));

    const employee = rows[0]?.employee;

    if (!employee) {
      return Response.json(
        { error: "Employee not found" },
        { status: 404 }
      );
    }

    const permissions = permissionModules.map((module) => {
      const row = rows.find(({ permission }) => permission?.module === module)
        ?.permission;

      return {
        module,
        canView: row?.canView ?? false,
        canDetails: row?.canDetails ?? false,
        canManage: row?.canManage ?? false,
      };
    });

    return Response.json(
      { employee, permissions },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return errorResponse(error);
  }
}

// Save the employee's complete permission matrix
export async function PUT(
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

    const parsed = savePermissionsSchema.safeParse(body);

    if (!parsed.success) {
      return Response.json(
        { error: "Invalid permission configuration" },
        { status: 400 }
      );
    }

    const { userId } = await context.params;
    const newPermissions = parsed.data.permissions;

    const result = await writeDb.transaction(async (tx) => {
      // Recheck Owner access inside the transaction.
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
        throw new AccessError(403, "Owner access revoked");
      }

      // Lock the target employee during the update.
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
      if (employee.role === "owner") return "owner_protected";
      if (!employee.isActive) return "inactive";

      // Capture the old permissions for audit history.
      const previous = await tx
        .select()
        .from(staffPermissions)
        .where(eq(staffPermissions.userId, userId));

      // Replace all eight permission rows together.
      await tx
        .delete(staffPermissions)
        .where(eq(staffPermissions.userId, userId));

      await tx.insert(staffPermissions).values(
        newPermissions.map((p) => ({
          userId,
          ...p,
        }))
      );

      // Record the change within the same transaction.
      await tx.insert(staffAccessAudit).values({
        actorUserId: actor.userId,
        targetUserId: userId,
        action: "permissions.updated",
        before: previous,
        after: newPermissions,
      });

      return "saved";
    });

    if (result === "not_found") {
      return Response.json(
        { error: "Employee not found" },
        { status: 404 }
      );
    }

    if (result === "owner_protected") {
      return Response.json(
        { error: "Owner permissions cannot be edited" },
        { status: 403 }
      );
    }

    if (result === "inactive") {
      return Response.json(
        { error: "Employee is inactive" },
        { status: 409 }
      );
    }

    return Response.json(
      { success: true, message: "Permissions saved" },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
