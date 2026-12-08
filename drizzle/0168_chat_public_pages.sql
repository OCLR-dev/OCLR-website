CREATE TABLE "chat_public_pages" (
	"url" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"keywords" text[] NOT NULL,
	"model" text,
	"embedding" public.vector,
	"checked_at" timestamp with time zone NOT NULL,
	"last_used_at" timestamp with time zone NOT NULL,
	"retry_at" timestamp with time zone,
	"embedding_attempt_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "chat_public_pages_keywords_idx" ON "chat_public_pages" USING gin ("keywords");--> statement-breakpoint
CREATE INDEX "chat_public_pages_checked_idx" ON "chat_public_pages" USING btree ("checked_at");