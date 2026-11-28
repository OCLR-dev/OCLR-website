CREATE TABLE "player_best_score_cache" (
	"osu_id" bigint PRIMARY KEY NOT NULL,
	"scores" jsonb,
	"score_count" integer DEFAULT 0 NOT NULL,
	"play_count" integer,
	"base_pp" double precision,
	"bonus_pp" double precision,
	"derived_pp" double precision,
	"source" text,
	"fetched_at" timestamp with time zone,
	"retry_at" timestamp with time zone DEFAULT now() NOT NULL,
	"not_found_at" timestamp with time zone,
	"error_status" integer,
	CONSTRAINT "player_best_score_cache_id_positive" CHECK ("player_best_score_cache"."osu_id" > 0 AND "player_best_score_cache"."osu_id" <= 9007199254740991),
	CONSTRAINT "player_best_score_cache_scores" CHECK ("player_best_score_cache"."scores" IS NULL OR (jsonb_typeof("player_best_score_cache"."scores") = 'array' AND jsonb_array_length("player_best_score_cache"."scores") <= 100)),
	CONSTRAINT "player_best_score_cache_count" CHECK ("player_best_score_cache"."score_count" >= 0 AND "player_best_score_cache"."score_count" <= 100),
	CONSTRAINT "player_best_score_cache_play_count" CHECK ("player_best_score_cache"."play_count" IS NULL OR "player_best_score_cache"."play_count" >= 0),
	CONSTRAINT "player_best_score_cache_pp" CHECK (("player_best_score_cache"."base_pp" IS NULL OR "player_best_score_cache"."base_pp" >= 0) AND ("player_best_score_cache"."bonus_pp" IS NULL OR "player_best_score_cache"."bonus_pp" >= 0) AND ("player_best_score_cache"."derived_pp" IS NULL OR "player_best_score_cache"."derived_pp" >= 0)),
	CONSTRAINT "player_best_score_cache_source" CHECK ("player_best_score_cache"."source" IS NULL OR "player_best_score_cache"."source" IN ('api', 'web'))
);
--> statement-breakpoint
CREATE INDEX "player_best_score_cache_retry_idx" ON "player_best_score_cache" USING btree ("retry_at");