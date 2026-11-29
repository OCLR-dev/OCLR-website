CREATE TABLE "mappool_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_id" uuid NOT NULL,
	"beatmap_id" bigint NOT NULL,
	"author_id" bigint NOT NULL,
	"request_id" uuid NOT NULL,
	"rating" integer NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mappool_review_author_entry" UNIQUE("entry_id","beatmap_id","author_id"),
	CONSTRAINT "mappool_review_author_request" UNIQUE("author_id","request_id"),
	CONSTRAINT "mappool_review_rating" CHECK ("mappool_reviews"."rating" BETWEEN 1 AND 5),
	CONSTRAINT "mappool_review_body" CHECK (char_length(btrim("mappool_reviews"."body")) BETWEEN 1 AND 1000)
);
--> statement-breakpoint
ALTER TABLE "mappool_reviews" ADD CONSTRAINT "mappool_reviews_entry_id_mappool_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."mappool_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mappool_reviews" ADD CONSTRAINT "mappool_reviews_author_id_users_osu_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("osu_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mappool_review_entry_time" ON "mappool_reviews" USING btree ("entry_id","beatmap_id","created_at");