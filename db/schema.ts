import {
  pgEnum,
  pgTable,
  text,
  timestamp,
  boolean
} from "drizzle-orm/pg-core";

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