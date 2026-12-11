CREATE TABLE "rating_refresh_cooldowns" (
	"provider" text PRIMARY KEY NOT NULL,
	"resume_at" timestamp with time zone NOT NULL,
	CONSTRAINT "rating_refresh_cooldowns_provider" CHECK ("rating_refresh_cooldowns"."provider" IN ('etx', 'sip', 'otr'))
);
--> statement-breakpoint
ALTER TABLE "otr_rating_cache" ADD COLUMN "attempted_on" date;--> statement-breakpoint
ALTER TABLE "otr_rating_cache" ADD COLUMN "not_found_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sip_rating_cache" ADD COLUMN "attempted_on" date;