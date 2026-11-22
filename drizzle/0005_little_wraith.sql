CREATE TYPE "public"."staff_invitation_status" AS ENUM('creating', 'pending', 'accepted', 'revoked', 'expired', 'needs_review');--> statement-breakpoint
CREATE TABLE "staff_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email_address" text NOT NULL,
	"clerk_organization_id" text NOT NULL,
	"clerk_invitation_id" text,
	"role" "stocksee_role" NOT NULL,
	"permissions_snapshot" jsonb NOT NULL,
	"status" "staff_invitation_status" DEFAULT 'creating' NOT NULL,
	"invited_by_user_id" text NOT NULL,
	"accepted_user_id" text,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_invitations_clerk_invitation_id_unique" UNIQUE("clerk_invitation_id"),
	CONSTRAINT "staff_invitation_non_owner" CHECK ("staff_invitations"."role" <> 'owner')
);
--> statement-breakpoint
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_invited_by_user_id_users_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_accepted_user_id_users_id_fk" FOREIGN KEY ("accepted_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "staff_invitations_unique_open_email" ON "staff_invitations" USING btree ("email_address") WHERE "staff_invitations"."status" IN (
          'creating',
          'pending',
          'needs_review'
        );