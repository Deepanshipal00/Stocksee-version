import {
  pgEnum,
  pgTable,
  text,
  timestamp,
  boolean,
  primaryKey,
  check,
  uniqueIndex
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
  displayName: text("display_name"),
  emailAddress: text("email_address"),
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

//  Invitation status table

export const invitationStatusEnum = pgEnum(
  "staff_invitation_status",
  [
    "creating",
    "pending",
    "accepted",
    "revoked",
    "expired",
    "needs_review",
  ]
);

export type InvitationPermission = {
  module: (typeof permissionModules)[number];
  canView: boolean;
  canDetails: boolean;
  canManage: boolean;
};


export const staffInvitations = pgTable(
  "staff_invitations",
  {
    id: uuid("id")
      .defaultRandom()
      .primaryKey(),

    emailAddress: text("email_address")
      .notNull(),

    clerkOrganizationId: text("clerk_organization_id")
      .notNull(),

    clerkInvitationId: text("clerk_invitation_id")
      .unique(),

    role: stockseeRole("role")
      .notNull(),

    permissionsSnapshot: jsonb("permissions_snapshot")
      .$type<InvitationPermission[]>()
      .notNull(),

    status: invitationStatusEnum("status")
      .notNull()
      .default("creating"),

    invitedByUserId: text("invited_by_user_id")
      .notNull()
      .references(() => users.id, {
        onDelete: "restrict",
      }),

    acceptedUserId: text("accepted_user_id")
      .references(() => users.id, {
        onDelete: "restrict",
      }),

    acceptedAt: timestamp("accepted_at", {
      withTimezone: true,
    }),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),

    updatedAt: timestamp("updated_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // Only one unfinished invitation per email.
    uniqueIndex("staff_invitations_unique_open_email")
      .on(table.emailAddress)
      .where(
        sql`${table.status} IN (
          'creating',
          'pending',
          'needs_review'
        )`
      ),

    // New invitations cannot assign the Owner role.
    check(
      "staff_invitation_non_owner",
      sql`${table.role} <> 'owner'`
    ),
  ]
);

