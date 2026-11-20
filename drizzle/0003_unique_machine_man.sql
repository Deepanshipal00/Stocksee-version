CREATE TYPE "public"."stocksee_permission_module" AS ENUM('materials', 'purchases', 'finished_goods', 'sales_orders', 'production_requirements', 'production_schedule', 'production_batches', 'production_completed');--> statement-breakpoint
CREATE TABLE "staff_permissions" (
	"user_id" text NOT NULL,
	"module" "stocksee_permission_module" NOT NULL,
	"can_view" boolean DEFAULT false NOT NULL,
	"can_details" boolean DEFAULT false NOT NULL,
	"can_manage" boolean DEFAULT false NOT NULL,
	CONSTRAINT "staff_permissions_user_id_module_pk" PRIMARY KEY("user_id","module"),
	CONSTRAINT "permission_dependencies" CHECK (
        (NOT "staff_permissions"."can_manage" OR "staff_permissions"."can_details")
        AND
        (NOT "staff_permissions"."can_details" OR "staff_permissions"."can_view")
      )
);
--> statement-breakpoint
ALTER TABLE "staff_permissions" ADD CONSTRAINT "staff_permissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;