-- A null value retains the original 6/5/5, T4+ award policy.
ALTER TABLE "award_settings" ADD COLUMN "thresholds" jsonb;
