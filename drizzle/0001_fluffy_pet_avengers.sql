CREATE TYPE "public"."stocksee_role" AS ENUM('owner', 'operator', 'viewer');--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "role" "stocksee_role" DEFAULT 'viewer' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;