
import "server-only";

import { db } from "@/db";
import {
  permissionModules,
  staffPermissions,
} from "@/db/schema";

import { and, eq } from "drizzle-orm";

import {
  requireStockSeeAccess,
  AccessError,
} from "@/lib/auth/require-access";

// Valid StockSee modules
export type PermissionModule =
  (typeof permissionModules)[number];

// Valid permission actions
export type PermissionAction =
  | "view"
  | "details"
  | "manage";

// Check the CURRENT signed-in user's permissions
export async function requireModulePermission(
  module: PermissionModule,
  action: PermissionAction
) {
  // Step 1: Verify Clerk and StockSee access
  const user = await requireStockSeeAccess();

  // Step 2: Owners have all BASE module permissions
  if (user.role === "owner") {
    return user;
  }

  // Step 3: Viewers cannot manage records
  if (user.role === "viewer" && action === "manage") {
    throw new AccessError(403, "Permission denied");
  }

  // Step 4: Read THIS user's module permissions
  const [permission] = await db
    .select({
      canView: staffPermissions.canView,
      canDetails: staffPermissions.canDetails,
      canManage: staffPermissions.canManage,
    })
    .from(staffPermissions)
    .where(
      and(
        eq(staffPermissions.userId, user.userId),
        eq(staffPermissions.module, module)
      )
    )
    .limit(1);

  // Step 5: No permission record = denied
  if (!permission) {
    throw new AccessError(403, "Permission denied");
  }

  // Step 6: Check the requested action
  const allowed = {
    view: permission.canView,
    details: permission.canDetails,
    manage: permission.canManage,
  }[action];

  if (!allowed) {
    throw new AccessError(403, "Permission denied");
  }

  // Step 7: Authorized
  return user;
}
