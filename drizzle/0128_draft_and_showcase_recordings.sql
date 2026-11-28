CREATE TABLE "draft_recordings" (
	"session_id" uuid PRIMARY KEY NOT NULL,
	"vod_url" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mappool_showcase_recordings" (
	"pool_id" uuid PRIMARY KEY NOT NULL,
	"vod_url" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "draft_recordings" ADD CONSTRAINT "draft_recordings_session_id_draft_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."draft_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mappool_showcase_recordings" ADD CONSTRAINT "mappool_showcase_recordings_pool_id_mappools_id_fk" FOREIGN KEY ("pool_id") REFERENCES "public"."mappools"("id") ON DELETE cascade ON UPDATE no action;