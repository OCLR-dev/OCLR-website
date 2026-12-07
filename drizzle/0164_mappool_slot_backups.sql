CREATE TABLE "mappool_slot_backups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"edition_slug" text NOT NULL,
	"pool_id" uuid NOT NULL,
	"category" "mappool_category" NOT NULL,
	"position" integer NOT NULL,
	"beatmap_id" bigint NOT NULL,
	"metadata" jsonb NOT NULL,
	"metadata_fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"added_by_id" bigint NOT NULL,
	"added_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mappool_slot_backup_unique" UNIQUE("pool_id","category","position","beatmap_id"),
	CONSTRAINT "mappool_slot_backup_position" CHECK ("mappool_slot_backups"."position" BETWEEN 1 AND 999),
	CONSTRAINT "mappool_slot_backup_beatmap_id" CHECK ("mappool_slot_backups"."beatmap_id" > 0)
);
--> statement-breakpoint
ALTER TABLE "mappool_slot_backups" ADD CONSTRAINT "mappool_slot_backups_edition_slug_edition_state_slug_fk" FOREIGN KEY ("edition_slug") REFERENCES "public"."edition_state"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mappool_slot_backups" ADD CONSTRAINT "mappool_slot_backups_pool_id_edition_slug_mappools_id_edition_slug_fk" FOREIGN KEY ("pool_id","edition_slug") REFERENCES "public"."mappools"("id","edition_slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mappool_slot_backup_target_idx" ON "mappool_slot_backups" USING btree ("edition_slug","pool_id","category","position","created_at");