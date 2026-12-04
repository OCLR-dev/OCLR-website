CREATE TABLE "player_practice_votes" (
	"edition_slug" text NOT NULL,
	"team_id" uuid NOT NULL,
	"user_id" bigint NOT NULL,
	"entry_id" uuid NOT NULL,
	"context_key" text NOT NULL,
	"vote" text,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "player_practice_votes_edition_slug_team_id_user_id_entry_id_pk" PRIMARY KEY("edition_slug","team_id","user_id","entry_id"),
	CONSTRAINT "player_practice_vote_valid" CHECK ("player_practice_votes"."vote" IS NULL OR "player_practice_votes"."vote" IN ('ban', 'pick'))
);
--> statement-breakpoint
ALTER TABLE "player_practice_records" ADD COLUMN "score_attempts" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "player_practice_votes" ADD CONSTRAINT "player_practice_votes_edition_slug_edition_state_slug_fk" FOREIGN KEY ("edition_slug") REFERENCES "public"."edition_state"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_practice_votes" ADD CONSTRAINT "player_practice_votes_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_practice_votes" ADD CONSTRAINT "player_practice_votes_user_id_users_osu_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("osu_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "player_practice_votes_team_entry_idx" ON "player_practice_votes" USING btree ("edition_slug","team_id","entry_id");