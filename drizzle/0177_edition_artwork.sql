-- Keep only the current normalized file per slot. Revision history stores references.
CREATE TABLE "edition_artwork" (
 "edition_slug" text NOT NULL REFERENCES "edition_state" ("slug") ON DELETE CASCADE,
 "slot" text NOT NULL CHECK ("slot" IN ('logo','background','keyVisual')),
 "id" uuid NOT NULL UNIQUE,
 "image" bytea NOT NULL CHECK (octet_length("image") BETWEEN 1 AND 1048576),
 PRIMARY KEY ("edition_slug","slot")
);
--> statement-breakpoint
CREATE TRIGGER oclr_guard_archive_source BEFORE INSERT OR UPDATE OR DELETE ON edition_artwork
 FOR EACH ROW EXECUTE FUNCTION oclr_guard_archive_source('edition');
