CREATE TABLE "archive_beatmap_cache" (
  "edition_slug" text NOT NULL REFERENCES "edition_state"("slug") ON DELETE CASCADE,
  "beatmap_id" bigint NOT NULL,
  "version" integer NOT NULL,
  "package" jsonb,
  PRIMARY KEY ("edition_slug", "beatmap_id")
);
