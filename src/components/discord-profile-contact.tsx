"use client";

import { useAppTranslations } from "@/i18n/shared";
import { ContactCopyButton } from "./contact-copy-button";
import { DiscordIcon } from "./discord-icon";
import styles from "./player-contacts.module.css";

export function DiscordProfileContact({
  discordId,
  username,
  variant = "inline",
}: {
  discordId: string;
  username: string | null;
  variant?: "inline" | "chips";
}) {
  const tr = useAppTranslations();
  const profileLabel = tr("Open Discord profile");
  const isChips = variant === "chips";
  return (
    <span
      className={
        isChips
          ? styles.chipPair
          : `${styles.group} ${styles.contactPair}`
      }
    >
      <a
        className={isChips ? styles.pairControl : styles.control}
        href={`https://discord.com/users/${discordId}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={profileLabel}
        title={profileLabel}
      >
        <DiscordIcon />
        {!username && <span>{discordId}</span>}
      </a>
      {username && (
        <ContactCopyButton
          kind="discord"
          value={username}
          compactFeedback={isChips}
        />
      )}
    </span>
  );
}
