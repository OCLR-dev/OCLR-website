ALTER TABLE "player_practice_records" DROP CONSTRAINT "player_practice_feel_valid";--> statement-breakpoint
ALTER TABLE "player_practice_records" ALTER COLUMN "feel" SET DATA TYPE integer
USING CASE "feel" WHEN 'bad' THEN 1 WHEN 'normal' THEN 5 WHEN 'good' THEN 10 END;--> statement-breakpoint
ALTER TABLE "player_practice_records" ADD CONSTRAINT "player_practice_feel_valid" CHECK ("player_practice_records"."feel" IS NULL OR "player_practice_records"."feel" BETWEEN 1 AND 10);
