CREATE TABLE "mappool_entry_skillsets" (
	"entry_id" uuid PRIMARY KEY NOT NULL,
	"skillset_tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"skillset_version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "mappool_entry_skillset_version_valid" CHECK ("mappool_entry_skillsets"."skillset_version" > 0)
);
--> statement-breakpoint
ALTER TABLE "mappool_entry_skillsets" ADD CONSTRAINT "mappool_entry_skillsets_entry_id_mappool_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."mappool_entries"("id") ON DELETE cascade ON UPDATE no action;