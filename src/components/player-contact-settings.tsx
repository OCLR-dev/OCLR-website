"use client";

import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { OclrProfile } from "@/lib/read-api-contract";
import { playerContactWrite } from "@/lib/player-contact-contract";
import { jsonMutationRequest } from "./json-mutation-request";
import { usePendingRefresh } from "./use-pending-refresh";
import { DiscordIcon } from "./discord-icon";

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
  const { refreshing, refresh } = usePendingRefresh();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const pending = busy || refreshing;
  const callbackMessages: Record<string, string> = {
    linked: tr("Discord account linked."),
    cancelled: tr("Discord linking cancelled."),
    failed: tr("Discord linking failed. Please try again."),
    taken: tr("This Discord account is already linked to another player."),
  };
  const status =
    notice ??
    (discordStatus && Object.hasOwn(callbackMessages, discordStatus)
      ? callbackMessages[discordStatus]
      : "");
  async function submit(action: "link" | "unlink" | "qq", qq?: string) {
    setBusy(true);
    setNotice("");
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
      setNotice(
        action === "qq"
          ? tr("QQ contact updated.")
          : tr("Discord account unlinked."),
      );
      refresh();
    } catch {
      setNotice(tr("Could not update your contact details. Please try again."));
    }
    setBusy(false);
  }
  return (
    <section
      id="contacts"
      className="panel stack"
      aria-labelledby="contact-title"
    >
      <div>
        <h2 id="contact-title">{tr("Public contact details")}</h2>
        <p className="small muted">
          {tr(
            "Your saved QQ number and linked Discord account appear beside the country flag on your OCLR profile.",
          )}
        </p>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit(
            "qq",
            String(new FormData(event.currentTarget).get("qq") ?? ""),
          );
        }}
      >
        <label htmlFor="public-qq">{tr("QQ number")}</label>
        <div className="actions">
          <input
            id="public-qq"
            name="qq"
            type="text"
            inputMode="numeric"
            pattern="[1-9][0-9]{4,11}"
            maxLength={12}
            defaultValue={contacts?.qq ?? ""}
            aria-describedby="qq-help"
            disabled={pending}
          />
          <button className="secondary" disabled={pending}>
            {tr("Save QQ")}
          </button>
        </div>
        <p id="qq-help" className="small muted">
          {tr("Enter 5–12 digits, or clear the field and save to remove QQ.")}
        </p>
      </form>
      <div className="actions">
        {contacts?.discordId && (
          <span>
            <DiscordIcon /> @{contacts.discordUsername}
          </span>
        )}
        {contacts?.discordId ? (
          <button
            className="secondary"
            disabled={pending}
            onClick={() => void submit("unlink")}
          >
            {tr("Unlink Discord")}
          </button>
        ) : discordReady ? (
          <button
            className="secondary"
            disabled={pending}
            onClick={() => void submit("link")}
          >
            <DiscordIcon /> {tr("Link Discord")}
          </button>
        ) : (
          <span className="small muted">
            {tr("Discord linking is unavailable.")}
          </span>
        )}
      </div>
      <div role="status" aria-live="polite" hidden={!status}>
        {status}
      </div>
    </section>
  );
}
