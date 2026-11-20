
import { z } from "zod";
import { permissionModules } from "@/db/schema";

const permissionRow = z.object({
  module: z.enum(permissionModules),
  canView: z.boolean(),
  canDetails: z.boolean(),
  canManage: z.boolean(),
}).strict();

export const savePermissionsSchema = z.object({
  permissions: z.array(permissionRow)
    .length(permissionModules.length),
}).strict().superRefine((data, ctx) => {
  const seen = new Set<string>();

  data.permissions.forEach((p, index) => {
    if (seen.has(p.module)) {
      ctx.addIssue({
        code: "custom",
        path: ["permissions", index, "module"],
        message: "Duplicate module",
      });
    }

    seen.add(p.module);

    if (p.canManage && !p.canDetails) {
      ctx.addIssue({
        code: "custom",
        path: ["permissions", index],
        message: "Manage requires Details",
      });
    }

    if (p.canDetails && !p.canView) {
      ctx.addIssue({
        code: "custom",
        path: ["permissions", index],
        message: "Details requires View",
      });
    }
  });
});
