ALTER TABLE "archive_rel_statistics" ADD COLUMN "value_source_provenance_kind" text;--> statement-breakpoint
ALTER TABLE "archive_rel_statistics" ADD COLUMN "value_source_provenance_evidence" text;--> statement-breakpoint
ALTER TABLE "archive_rel_statistics" ADD COLUMN "value_source_provenance_title" text;--> statement-breakpoint
ALTER TABLE "archive_rel_statistics" ADD COLUMN "value_source_provenance_captured_on" text;--> statement-breakpoint
ALTER TABLE "archive_rel_statistics" ADD COLUMN "value_source_provenance_evidence_url" text;--> statement-breakpoint
ALTER TABLE "archive_rel_statistics" ADD COLUMN "value_source_provenance_note" text;--> statement-breakpoint
ALTER TABLE "archive_rel_statistics" ADD COLUMN "value_source_provenance_record_hash" text;--> statement-breakpoint
ALTER TABLE "archive_rel_statistics" ADD COLUMN "value_source_provenance_covered_mp_ids" bigint[];