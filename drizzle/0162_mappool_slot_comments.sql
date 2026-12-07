CREATE TABLE "mappool_slot_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"edition_slug" text NOT NULL,
	"pool_id" uuid NOT NULL,
	"category" "mappool_category" NOT NULL,
	"position" integer NOT NULL,
	"request_id" uuid NOT NULL,
	"author_id" bigint NOT NULL,
	"author_name" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mappool_slot_comment_request_unique" UNIQUE("pool_id","category","position","author_id","request_id"),
	CONSTRAINT "mappool_slot_comment_position" CHECK ("mappool_slot_comments"."position" BETWEEN 1 AND 999),
	CONSTRAINT "mappool_slot_comment_body" CHECK (char_length(btrim("mappool_slot_comments"."body")) BETWEEN 1 AND 2000)
);
--> statement-breakpoint
ALTER TABLE "mappool_slot_comments" ADD CONSTRAINT "mappool_slot_comments_edition_slug_edition_state_slug_fk" FOREIGN KEY ("edition_slug") REFERENCES "public"."edition_state"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mappool_slot_comments" ADD CONSTRAINT "mappool_slot_comments_pool_id_edition_slug_mappools_id_edition_slug_fk" FOREIGN KEY ("pool_id","edition_slug") REFERENCES "public"."mappools"("id","edition_slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mappool_slot_comment_target_idx" ON "mappool_slot_comments" USING btree ("edition_slug","pool_id","category","position","created_at");