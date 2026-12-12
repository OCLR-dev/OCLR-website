CREATE TABLE "referee_auto_reviews" (
	"fixture_id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"match_id" bigint NOT NULL,
	"from_binding" boolean NOT NULL,
	"fixture_version" integer NOT NULL,
	"result_version" integer NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "referee_auto_reviews" ADD CONSTRAINT "referee_auto_reviews_fixture_id_referee_sessions_fixture_id_fk" FOREIGN KEY ("fixture_id") REFERENCES "public"."referee_sessions"("fixture_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referee_auto_reviews" ADD CONSTRAINT "referee_auto_reviews_event_id_referee_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."referee_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "referee_auto_reviews_due" ON "referee_auto_reviews" USING btree ("next_attempt_at");