CREATE TABLE "discord_next_matches" (
	"fixture_id" uuid NOT NULL,
	"team_one_id" uuid NOT NULL,
	"team_two_id" uuid NOT NULL,
	"destination_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"failure" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discord_next_matches_fixture_id_team_one_id_team_two_id_pk" PRIMARY KEY("fixture_id","team_one_id","team_two_id"),
	CONSTRAINT "discord_next_matches_team_order" CHECK ("discord_next_matches"."team_one_id" < "discord_next_matches"."team_two_id")
);
--> statement-breakpoint
ALTER TABLE "discord_schedule_deliveries" ADD COLUMN "response_reminder" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "discord_schedule_deliveries" DROP CONSTRAINT "discord_schedule_deliveries_request_id_version_pk";--> statement-breakpoint
ALTER TABLE "discord_schedule_deliveries" ADD CONSTRAINT "discord_schedule_deliveries_pkey" PRIMARY KEY("request_id","version","response_reminder");--> statement-breakpoint
-- Existing proposals still awaiting their opponent use their edition’s current channel.
INSERT INTO "discord_schedule_deliveries" ("request_id", "version", "destination_id", "response_reminder")
SELECT r."id", r."version", s."proposal_destination_id", TRUE
FROM "schedule_requests" r
JOIN "discord_result_settings" s ON s."edition_slug" = r."edition_slug"
JOIN "edition_state" e ON e."slug" = r."edition_slug"
JOIN "fixtures" f ON f."id" = r."fixture_id" AND f."edition_slug" = r."edition_slug"
WHERE r."status" = 'waiting' AND e."configuration"->>'published' = 'true'
  AND f."published_at" IS NOT NULL AND f."status" = 'scheduled' AND f."scheduled_at" > now()
  AND s."proposals_enabled" AND s."proposal_destination_id" IS NOT NULL
ON CONFLICT DO NOTHING;--> statement-breakpoint
ALTER TABLE "discord_next_matches" ADD CONSTRAINT "discord_next_matches_fixture_id_fixtures_id_fk" FOREIGN KEY ("fixture_id") REFERENCES "public"."fixtures"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discord_next_matches_ready_idx" ON "discord_next_matches" USING btree ("next_attempt_at") WHERE "discord_next_matches"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "discord_next_matches_sending_idx" ON "discord_next_matches" USING btree ("updated_at") WHERE "discord_next_matches"."status" = 'sending';--> statement-breakpoint
CREATE INDEX "discord_next_matches_destination_idx" ON "discord_next_matches" USING btree ("destination_id");