CREATE TABLE "player_contacts" (
	"osu_id" bigint PRIMARY KEY NOT NULL,
	"qq" text,
	"discord_id" text,
	"discord_username" text,
	"discord_state_hash" text,
	"discord_state_expires_at" timestamp with time zone,
	CONSTRAINT "player_contacts_discord_id_unique" UNIQUE("discord_id")
);
--> statement-breakpoint
ALTER TABLE "player_contacts" ADD CONSTRAINT "player_contacts_osu_id_users_osu_id_fk" FOREIGN KEY ("osu_id") REFERENCES "public"."users"("osu_id") ON DELETE cascade ON UPDATE no action;