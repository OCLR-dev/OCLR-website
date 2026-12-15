ALTER TABLE "chat_artwork_captions" ADD COLUMN "issue" jsonb;--> statement-breakpoint
ALTER TABLE "chat_index_runs" ADD COLUMN "artwork" jsonb;