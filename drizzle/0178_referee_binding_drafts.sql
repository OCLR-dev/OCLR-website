-- Drafts are only visible to round managers. Live referee reads use referee_round_policies.
CREATE TABLE "referee_binding_drafts" (
  "round_id" uuid PRIMARY KEY,
  "edition_slug" text NOT NULL,
  "draft" jsonb NOT NULL,
  FOREIGN KEY ("round_id", "edition_slug")
    REFERENCES "tournament_rounds" ("id", "edition_slug") ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TRIGGER oclr_guard_archive_source
  BEFORE INSERT OR UPDATE OR DELETE ON referee_binding_drafts
  FOR EACH ROW EXECUTE FUNCTION oclr_guard_archive_source('edition');
