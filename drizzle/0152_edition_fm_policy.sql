ALTER TABLE "edition_state" ADD COLUMN "fm_mode" "fm_mode" DEFAULT 'free_mod' NOT NULL;--> statement-breakpoint
ALTER TABLE "edition_state" ADD COLUMN "fm_restrictions" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- Adopt one existing policy per edition. Prefer a published pool that actually
-- contains FM slots, then other pools with FM slots, then published pools.
WITH configured AS (
  SELECT p.*,
    EXISTS (
      SELECT 1 FROM "mappool_entries" e
      WHERE e."pool_id" = p."id" AND e."category" = 'FM'
    ) AS has_fm
  FROM "mappools" p
  WHERE p."fm_mode" IS NOT NULL
), chosen AS (
  SELECT DISTINCT ON ("edition_slug") "edition_slug", "fm_mode", "fm_restrictions"
  FROM configured
  ORDER BY "edition_slug", (has_fm AND "published_at" IS NOT NULL) DESC,
    has_fm DESC, "published_at" ASC NULLS LAST, "updated_at" DESC, "id"
)
UPDATE "edition_state" AS edition
SET "fm_mode" = chosen."fm_mode", "fm_restrictions" = chosen."fm_restrictions"
FROM chosen
WHERE edition."slug" = chosen."edition_slug";
