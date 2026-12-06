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

const validQqPattern = /^[1-9]\d{4,11}$/;

export function PlayerContactSettings({
  contacts,
  discordReady,
  discordStatus,
  variant = "inline",
}: {
  contacts: OclrProfile["contacts"];
  discordReady: boolean;
  discordStatus?: string;
  variant?: "inline" | "chips";
}) {
  const tr = useAppTranslations();
  const editor = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [savedQq, setSavedQq] = useState(contacts?.qq ?? "");
  const [draftQq, setDraftQq] = useState(contacts?.qq ?? "");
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

  function closeEditor() {
    editor.current?.hidePopover();
  }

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
        const nextQq = qq ?? "";
        setSavedQq(nextQq);
        setDraftQq(nextQq);
        closeEditor();
        setNotice(
          nextQq ? tr("QQ contact updated.") : tr("QQ contact removed."),
        );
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

  const isChips = variant === "chips";
  const hasSavedQq = savedQq.length > 0;
  const qqValid = validQqPattern.test(draftQq);
  const canSave = !pending && draftQq !== savedQq && (draftQq === "" ? hasSavedQq : qqValid);

  function handleQqSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const trimmed = draftQq.trim();
    if (trimmed === savedQq) {
      closeEditor();
      return;
    }
    if (!trimmed) {
      if (hasSavedQq) {
        void submit("qq", "");
      } else {
        setQqError(tr("Enter 5–12 digits starting with 1–9."));
        input.current?.focus();
      }
      return;
    }
    if (!validQqPattern.test(trimmed)) {
      setQqError(tr("Enter 5–12 digits starting with 1–9."));
      input.current?.focus();
      return;
    }
    void submit("qq", trimmed);
  }

  return (
    <>
      <div
        id="contacts"
        className={isChips ? styles.chipsGroup : styles.group}
        role="group"
        aria-label={tr("Public contact details")}
      >
        {isChips && !hasSavedQq ? (
          <button
            type="button"
            popoverTarget="qq-editor"
            className={`${styles.chip} ${styles.chipDashed}`}
            title={tr("Add QQ number")}
            aria-label={tr("Add QQ number")}
          >
            <QqIcon />
            <span>{tr("QQ · Add number")}</span>
          </button>
        ) : (
          <span
            className={
              isChips ? styles.chipPair : `${styles.group} ${styles.contactPair}`
            }
          >
            <button
              type="button"
              popoverTarget="qq-editor"
              className={isChips ? styles.pairControl : styles.control}
              title={tr("Edit QQ number")}
              aria-label={tr("Edit QQ number")}
            >
              <QqIcon />
            </button>
            {hasSavedQq && (
              <ContactCopyButton
                key={savedQq}
                kind="qq"
                value={savedQq}
                compactFeedback={isChips}
              />
            )}
          </span>
        )}
        <form
          id="qq-editor"
          ref={editor}
          popover="auto"
          noValidate
          className={styles.editor}
          aria-label={tr("QQ number")}
          onToggle={(event) => {
            if (event.newState === "open") {
              setDraftQq(savedQq);
              setQqError("");
              requestAnimationFrame(() => {
                input.current?.focus();
                if (savedQq) input.current?.select();
              });
            }
          }}
          onSubmit={handleQqSubmit}
        >
          <div className={styles.editorHeader}>
            <label className={styles.editorTitle} htmlFor="public-qq">
              <span className={styles.editorIcon} aria-hidden="true">
                <QqIcon />
              </span>
              <span>
                {hasSavedQq ? tr("Edit QQ number") : tr("Add QQ number")}
              </span>
            </label>
            <button
              type="button"
              className={styles.editorClose}
              aria-label={tr("Close")}
              onClick={closeEditor}
            >
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M4 4l8 8M12 4l-8 8" />
              </svg>
            </button>
          </div>
          <div
            className={styles.inputBox}
            data-invalid={Boolean(qqError) || undefined}
          >
            <input
              id="public-qq"
              ref={input}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              maxLength={12}
              placeholder="123456789"
              value={draftQq}
              aria-describedby={qqError ? "qq-error qq-help" : "qq-help"}
              aria-invalid={Boolean(qqError) || undefined}
              disabled={pending}
              onChange={(event) => {
                const digits = event.target.value
                  .replace(/\D+/g, "")
                  .slice(0, 12);
                setDraftQq(digits);
                if (qqError) setQqError("");
              }}
            />
            {draftQq.length > 0 && (
              <span className={styles.inputTrailing}>
                <span
                  className={styles.digitCount}
                  data-valid={qqValid || undefined}
                >
                  {draftQq.length}/12
                </span>
                <button
                  type="button"
                  className={styles.clearInput}
                  aria-label={tr("Clear QQ number")}
                  disabled={pending}
                  onClick={() => {
                    setDraftQq("");
                    setQqError("");
                    input.current?.focus();
                  }}
                >
                  <svg
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
                  </svg>
                </button>
              </span>
            )}
          </div>
          {qqError ? (
            <p id="qq-error" className={styles.editorError} role="alert">
              {qqError}
            </p>
          ) : null}
          <p id="qq-help" className={styles.editorHelp}>
            {tr("Shown on your public OCLR profile (5–12 digits).")}
          </p>
          <div className={styles.editorActions}>
            {hasSavedQq && (
              <button
                type="button"
                className={styles.editorRemove}
                disabled={pending}
                onClick={() => void submit("qq", "")}
              >
                {tr("Remove QQ")}
              </button>
            )}
            <div className={styles.editorPrimaryActions}>
              <button
                type="button"
                className={styles.editorCancel}
                disabled={pending}
                onClick={closeEditor}
              >
                {tr("Cancel")}
              </button>
              <button
                type="submit"
                className={styles.editorSubmit}
                disabled={!canSave}
              >
                {pending ? tr("Saving…") : tr("Save")}
              </button>
            </div>
          </div>
        </form>
        {contacts?.discordId ? (
          <>
            <DiscordProfileContact
              discordId={contacts.discordId}
              username={contacts.discordUsername}
              variant={variant}
            />
            <button
              type="button"
              className={isChips ? styles.unlinkChip : styles.unlink}
              disabled={pending}
              onClick={() => void submit("unlink")}
            >
              {tr("Unlink Discord")}
            </button>
          </>
        ) : (
          <button
            type="button"
            className={
              isChips ? `${styles.chip} ${styles.chipDashed}` : styles.control
            }
            disabled={pending || !discordReady}
            aria-label={discordLabel}
            title={discordLabel}
            onClick={() => void submit("link")}
          >
            <DiscordIcon />
            {isChips && <span>{tr("Link Discord")}</span>}
          </button>
        )}
      </div>
      <span role="status" className={styles.feedback}>
        {notice}
      </span>
    </>
  );
}
