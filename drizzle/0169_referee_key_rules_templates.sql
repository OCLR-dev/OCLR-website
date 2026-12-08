CREATE TABLE "referee_key_rules_templates" (
	"edition_slug" text PRIMARY KEY NOT NULL,
	"revision" integer NOT NULL,
	"items" jsonb NOT NULL,
	CONSTRAINT "referee_key_rules_template_revision_positive" CHECK ("referee_key_rules_templates"."revision" > 0)
);
--> statement-breakpoint
ALTER TABLE "referee_key_rules_templates" ADD CONSTRAINT "referee_key_rules_templates_edition_slug_edition_state_slug_fk" FOREIGN KEY ("edition_slug") REFERENCES "public"."edition_state"("slug") ON DELETE no action ON UPDATE no action;