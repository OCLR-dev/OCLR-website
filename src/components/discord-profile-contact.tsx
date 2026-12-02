"use client";

import { useEffect, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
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
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(""), 2400);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  const profileLabel = tr("Open Discord profile");
  async function copyUsername() {
    if (!username) return;
    try {
      await navigator.clipboard.writeText(username);
      setFeedback(tr("Copied"));
    } catch {
      setFeedback(tr("Could not copy the username."));
    }
  }
  return (
    <span className={`${styles.group} ${styles.discord}`}>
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
      {username && (
        <button
          type="button"
          className={styles.control}
          title={tr("Copy Discord username")}
          aria-label={`${tr("Copy Discord username")} · @${username}`}
          onClick={copyUsername}
        >
          @{username}
        </button>
      )}
      <span role="status" className={styles.feedback}>
        {feedback}
      </span>
    </span>
  );
}
