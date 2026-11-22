
import { z } from "zod";

import { permissionModules } from "@/db/schema";
import { savePermissionsSchema } from "@/lib/staff/validation";

const baseInvitationSchema = z.object({
  emailAddress: z.string()
    .trim()
    .toLowerCase()
    .email()
    .max(254),

  role: z.enum(["operator", "viewer"]),

  permissions: z.array(
    z.object({
      module: z.enum(permissionModules),
      canView: z.boolean(),
      canDetails: z.boolean(),
      canManage: z.boolean(),
    }).strict()
  ).length(permissionModules.length),
}).strict();

export const createInvitationSchema =
  baseInvitationSchema.superRefine((data, ctx) => {
    const result = savePermissionsSchema.safeParse({
      permissions: data.permissions,
    });

    if (
  data.role === "viewer" &&
  data.permissions.some((p) => p.canManage)
) {
  ctx.addIssue({
    code: "custom",
    path: ["permissions"],
    message: "Viewers cannot receive Manage permissions",
  });
}

    if (!result.success) {
      ctx.addIssue({
        code: "custom",
        path: ["permissions"],
        message: "Invalid or incomplete module permissions",
      });
    }
  });
