ALTER TABLE "player_practice_records" ADD COLUMN "team_scores" jsonb;--> statement-breakpoint
ALTER TABLE "player_practice_records" ADD CONSTRAINT "player_practice_team_scores_valid" CHECK ("player_practice_records"."team_scores" IS NULL OR (
        jsonb_typeof("player_practice_records"."team_scores") = 'object'
        AND "player_practice_records"."team_scores" ?& ARRAY['best', 'average']
        AND ("player_practice_records"."team_scores"->>'best' IS NULL OR (
          jsonb_typeof("player_practice_records"."team_scores"->'best') = 'number'
          AND "player_practice_records"."team_scores"->>'best' ~ '^[0-9]+$'
          AND ("player_practice_records"."team_scores"->>'best')::numeric <= 9007199254740991
        ))
        AND ("player_practice_records"."team_scores"->>'average' IS NULL OR (
          jsonb_typeof("player_practice_records"."team_scores"->'average') = 'number'
          AND "player_practice_records"."team_scores"->>'average' ~ '^[0-9]+$'
          AND ("player_practice_records"."team_scores"->>'average')::numeric <= 9007199254740991
        ))
        AND ("player_practice_records"."team_scores"->>'best' IS NULL OR "player_practice_records"."team_scores"->>'average' IS NULL
          OR ("player_practice_records"."team_scores"->>'average')::numeric <= ("player_practice_records"."team_scores"->>'best')::numeric)
      ));