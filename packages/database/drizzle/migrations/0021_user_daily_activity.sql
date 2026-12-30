CREATE TABLE "user_daily_activity" (
	"user_id" uuid NOT NULL,
	"activity_date" date NOT NULL,
	"first_seen_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"last_mutated_at" timestamp (3) with time zone,
	CONSTRAINT "user_daily_activity_user_id_activity_date_pk" PRIMARY KEY("user_id","activity_date")
);
--> statement-breakpoint
CREATE INDEX "user_daily_activity_date_user_idx" ON "user_daily_activity" USING btree ("activity_date","user_id");--> statement-breakpoint
CREATE INDEX "user_daily_activity_date_user_mutated_idx" ON "user_daily_activity" USING btree ("activity_date","user_id") WHERE "user_daily_activity"."last_mutated_at" is not null;