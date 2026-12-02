"use client";

import { useAppTranslations } from "@/i18n/shared";
import { ContactCopyButton } from "./contact-copy-button";
import { DiscordIcon } from "./discord-icon";
import styles from "./player-contacts.module.css";

export function DiscordProfileContact({
  discordId,
  username,
}: {
  discordId: string;
  username: string | null;
}) {
  const tr = useAppTranslations();
  const profileLabel = tr("Open Discord profile");
  return (
    <span className={`${styles.group} ${styles.contactPair}`}>
      <a
        className={styles.control}
        href={`https://discord.com/users/${discordId}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={profileLabel}
        title={profileLabel}
      >
        <DiscordIcon />
        {!username && discordId}
      </a>
      {username && <ContactCopyButton kind="discord" value={username} />}
    </span>
  );
}
