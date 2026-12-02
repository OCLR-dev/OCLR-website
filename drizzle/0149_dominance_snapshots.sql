CREATE TABLE "dominance_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scope" text NOT NULL,
	"source_hash" text NOT NULL,
	"calculated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"result" jsonb NOT NULL,
	CONSTRAINT "dominance_snapshots_hash" CHECK ("dominance_snapshots"."source_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "dominance_snapshots_result" CHECK (jsonb_typeof("dominance_snapshots"."result") = 'object')
);
--> statement-breakpoint
CREATE INDEX "dominance_snapshots_source_idx" ON "dominance_snapshots" USING btree ("scope","source_hash","calculated_at");