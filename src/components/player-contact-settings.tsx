"use client";

import { useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { OclrProfile } from "@/lib/read-api-contract";
import { playerContactWrite } from "@/lib/player-contact-contract";
import { jsonMutationRequest } from "./json-mutation-request";
import { usePendingRefresh } from "./use-pending-refresh";
import { DiscordIcon } from "./discord-icon";
import { QqIcon } from "./qq-icon";
import { DiscordProfileContact } from "./discord-profile-contact";
import { ContactCopyButton } from "./contact-copy-button";
import styles from "./player-contacts.module.css";

export function PlayerContactSettings({
  contacts,
  discordReady,
  discordStatus,
}: {
  contacts: OclrProfile["contacts"];
  discordReady: boolean;
  discordStatus?: string;
}) {
  const tr = useAppTranslations();
  const editor = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [savedQq, setSavedQq] = useState(contacts?.qq ?? "");
  const [qqError, setQqError] = useState("");
  const [busy, setBusy] = useState(false);
  const { refreshing, refresh } = usePendingRefresh();
  const pending = busy || refreshing;
  const callbackMessages: Record<string, string> = {
    cancelled: tr("Discord linking cancelled."),
    failed: tr("Discord linking failed. Please try again."),
    taken: tr("This Discord account is already linked to another player."),
  };
  const [notice, setNotice] = useState(
    discordStatus && Object.hasOwn(callbackMessages, discordStatus)
      ? callbackMessages[discordStatus]
      : "",
  );
  const discordLabel = discordReady
    ? tr("Link Discord")
    : tr("Discord linking is unavailable.");

  async function submit(action: "link" | "unlink" | "qq", qq?: string) {
    setBusy(true);
    setNotice("");
    setQqError("");
    try {
      const response = await jsonMutationRequest(playerContactWrite.path, {
        action,
        qq,
      });
      if (!response.ok) throw new Error();
      if (action === "link") {
        window.location.assign((await response.json()).url);
        return;
      }
      if (action === "qq") {
        setSavedQq(qq ?? "");
        editor.current?.hidePopover();
        setNotice(tr("QQ contact updated."));
      } else {
        setNotice(tr("Discord account unlinked."));
      }
      refresh();
    } catch {
      const error = tr(
        "Could not update your contact details. Please try again.",
      );
      if (action === "qq") setQqError(error);
      else setNotice(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div
        id="contacts"
        className={styles.group}
        role="group"
        aria-label={tr("Public contact details")}
      >
        <span className={`${styles.group} ${styles.contactPair}`}>
          <button
            type="button"
            popoverTarget="qq-editor"
            className={styles.control}
            title={tr("Edit QQ number")}
            aria-label={tr("Edit QQ number")}
          >
            <QqIcon />
          </button>
          {savedQq && (
            <ContactCopyButton key={savedQq} kind="qq" value={savedQq} />
          )}
        </span>
        <form
          id="qq-editor"
          ref={editor}
          popover="auto"
          className={styles.editor}
          aria-label={tr("QQ number")}
          onToggle={(event) => {
            if (event.newState === "open" && input.current) {
              input.current.value = savedQq;
              input.current.focus();
              setQqError("");
            }
          }}
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending) void submit("qq", input.current?.value.trim() ?? "");
          }}
        >
          <label htmlFor="public-qq">{tr("QQ number")}</label>
          <div className={styles.entry}>
            <input
              id="public-qq"
              ref={input}
              type="text"
              inputMode="numeric"
              pattern="[1-9][0-9]{4,11}"
              maxLength={12}
              defaultValue={savedQq}
              aria-describedby="qq-help"
              disabled={pending}
            />
            <button disabled={pending}>{tr("Confirm")}</button>
          </div>
          <p id="qq-help" className="small muted">
            {tr("Enter 5–12 digits, or clear the field and save to remove QQ.")}
          </p>
          {qqError && <p role="alert">{qqError}</p>}
        </form>
        {contacts?.discordId ? (
          <>
            <DiscordProfileContact
              discordId={contacts.discordId}
              username={contacts.discordUsername}
            />
            <button
              type="button"
              className={styles.unlink}
              disabled={pending}
              onClick={() => void submit("unlink")}
            >
              {tr("Unlink Discord")}
            </button>
          </>
        ) : (
          <button
            type="button"
            className={styles.control}
            disabled={pending || !discordReady}
            aria-label={discordLabel}
            title={discordLabel}
            onClick={() => void submit("link")}
          >
            <DiscordIcon />
          </button>
        )}
      </div>
      <span role="status" className={styles.feedback}>
        {notice}
      </span>
    </>
  );
}
