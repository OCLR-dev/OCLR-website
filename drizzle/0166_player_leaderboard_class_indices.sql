ALTER TABLE "player_leaderboard_rows" ADD COLUMN "era_index" double precision;--> statement-breakpoint
ALTER TABLE "player_leaderboard_rows" ADD COLUMN "dra_index" double precision;--> statement-breakpoint
ALTER TABLE "player_leaderboard_rows" ADD COLUMN "rws_index" double precision;--> statement-breakpoint
ALTER TABLE "player_leaderboard_rows" ADD CONSTRAINT "player_leaderboard_row_indices" CHECK (("player_leaderboard_rows"."era_index" IS NULL OR ("player_leaderboard_rows"."era_index" >= 0 AND "player_leaderboard_rows"."era_index" <= 1))
        AND ("player_leaderboard_rows"."dra_index" IS NULL OR ("player_leaderboard_rows"."dra_index" >= 0 AND "player_leaderboard_rows"."dra_index" <= 1))
        AND ("player_leaderboard_rows"."rws_index" IS NULL OR ("player_leaderboard_rows"."rws_index" >= 0 AND "player_leaderboard_rows"."rws_index" <= 1)));