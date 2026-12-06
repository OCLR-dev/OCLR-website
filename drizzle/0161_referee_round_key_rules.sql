CREATE TABLE "referee_round_key_rules" (
	"round_id" uuid PRIMARY KEY NOT NULL,
	"edition_slug" text NOT NULL,
	"revision" integer NOT NULL,
	"items" jsonb NOT NULL,
	"updated_by" bigint NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referee_key_rules_revision_positive" CHECK ("referee_round_key_rules"."revision" > 0)
);
--> statement-breakpoint
ALTER TABLE "referee_round_key_rules" ADD CONSTRAINT "referee_round_key_rules_updated_by_users_osu_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("osu_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referee_round_key_rules" ADD CONSTRAINT "referee_round_key_rules_round_id_edition_slug_tournament_rounds_id_edition_slug_fk" FOREIGN KEY ("round_id","edition_slug") REFERENCES "public"."tournament_rounds"("id","edition_slug") ON DELETE no action ON UPDATE no action;