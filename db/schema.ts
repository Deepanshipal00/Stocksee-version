import {
  pgEnum,
  pgTable,
  text,
  timestamp,
  boolean,
  primaryKey,
  check
} from "drizzle-orm/pg-core";

import {sql} from 'drizzle-orm'

import { uuid, jsonb } from "drizzle-orm/pg-core";

export const stockseeRole = pgEnum("stocksee_role", [
  "owner",
  "operator",
  "viewer",
]);

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  clerkUserId: text("clerk_user_id").notNull().unique(),
  role: stockseeRole("role").notNull().default("viewer"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", {
    withTimezone: true,
  }).notNull().defaultNow(),
});

// Define Modules

export const permissionModules = [
  "materials",
  "purchases",
  "finished_goods",
  "sales_orders",
  "production_requirements",
  "production_schedule",
  "production_batches",
  "production_completed",
] as const;

export const permissionModuleEnum = pgEnum(
  "stocksee_permission_module",
  permissionModules
);


// Staff Permissions

export const staffPermissions = pgTable(
  "staff_permissions",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, {
        onDelete: "restrict",
      }),

    module: permissionModuleEnum("module")
      .notNull(),

    canView: boolean("can_view")
      .notNull()
      .default(false),

    canDetails: boolean("can_details")
      .notNull()
      .default(false),

    canManage: boolean("can_manage")
      .notNull()
      .default(false),
  },

  (table) => [
    primaryKey({
      columns: [table.userId, table.module],
    }),

    check(
      "permission_dependencies",
      sql`
        (NOT ${table.canManage} OR ${table.canDetails})
        AND
        (NOT ${table.canDetails} OR ${table.canView})
      `
    ),
  ]
);

// Audit Table


export const staffAccessAudit = pgTable(
  "staff_access_audit",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    actorUserId: text("actor_user_id")
      .notNull()
      .references(() => users.id, {
        onDelete: "restrict",
      }),

    targetUserId: text("target_user_id")
      .notNull()
      .references(() => users.id, {
        onDelete: "restrict",
      }),

    action: text("action").notNull(),

    before: jsonb("before").notNull(),

    after: jsonb("after").notNull(),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    }).notNull().defaultNow(),
  }
);
