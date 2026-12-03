ALTER TABLE "mappool_candidate_comments" ALTER COLUMN "candidate_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "mappool_candidate_comments" ADD COLUMN "beatmap_id" bigint;--> statement-breakpoint
UPDATE "mappool_candidate_comments" AS comment
SET "beatmap_id" = candidate."beatmap_id"
FROM "mappool_candidates" AS candidate
WHERE comment."candidate_id" = candidate."id"
  AND comment."edition_slug" = candidate."edition_slug";--> statement-breakpoint
ALTER TABLE "mappool_candidate_comments" ALTER COLUMN "beatmap_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "mappool_candidate_comments" ADD CONSTRAINT "mappool_candidate_comments_edition_slug_edition_state_slug_fk" FOREIGN KEY ("edition_slug") REFERENCES "public"."edition_state"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mappool_discussion_beatmap_idx" ON "mappool_candidate_comments" USING btree ("edition_slug","beatmap_id","created_at");