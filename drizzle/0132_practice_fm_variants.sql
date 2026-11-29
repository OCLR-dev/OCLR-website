ALTER TABLE "player_practice_records" DROP CONSTRAINT "player_practice_owner_entry_unique";--> statement-breakpoint
ALTER TABLE "player_practice_records" ADD COLUMN "variant" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_practice_records" ADD COLUMN "mods" text;--> statement-breakpoint
ALTER TABLE "player_practice_records" ADD CONSTRAINT "player_practice_owner_entry_variant_unique" UNIQUE("edition_slug","user_id","entry_id","variant");--> statement-breakpoint
ALTER TABLE "player_practice_records" ADD CONSTRAINT "player_practice_variant_valid" CHECK ("player_practice_records"."variant" BETWEEN 1 AND 3);--> statement-breakpoint
ALTER TABLE "player_practice_records" ADD CONSTRAINT "player_practice_mods_valid" CHECK ("player_practice_records"."mods" IS NULL OR "player_practice_records"."mods" IN ('NM', 'HD', 'HR', 'EZ', 'HD+HR', 'HD+EZ'));