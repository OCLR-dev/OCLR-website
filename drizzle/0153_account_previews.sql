CREATE TABLE "account_previews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"session_hash" text,
	"operator_id" bigint NOT NULL,
	"target_id" bigint NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "account_previews_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "account_previews" ADD CONSTRAINT "account_previews_session_hash_sessions_token_hash_fk" FOREIGN KEY ("session_hash") REFERENCES "public"."sessions"("token_hash") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_previews_session_idx" ON "account_previews" USING btree ("session_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "account_previews_active_session_idx" ON "account_previews" USING btree ("session_hash") WHERE "account_previews"."ended_at" IS NULL;