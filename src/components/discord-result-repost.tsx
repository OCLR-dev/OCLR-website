"use client";

import { useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { DiscordIcon } from "./discord-icon";
import { useSnapshotUpdates } from "./use-poll";
import type { discordResultRepostStatus } from "@/lib/discord-result-settings";
import { jsonMutationRequest } from "./json-mutation-request";

export function DiscordResultRepost({
  url,
  fixtureVersion,
  resultVersion,
  iconOnly = false,
}: {
  url: string;
  fixtureVersion: number;
  resultVersion: number;
  iconOnly?: boolean;
}) {
  const tr = useAppTranslations();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [watchKey, setWatchKey] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const inFlight = useRef(false);
  const key = useRef<string | null>(null);
  useSnapshotUpdates<Awaited<ReturnType<typeof discordResultRepostStatus>>>(
    watchKey ? `${url}?discordRepost=${watchKey}` : null,
    (update) => {
      if (update.type === "snapshot" && update.value) {
        const { status, failure } = update.value;
        if (status === "sending" || status === "pending") return;
        setSent(status === "sent");
        if (status !== "sent")
          setNotice(
            tr(
              failure
                ? `discord_failure_${failure}`
                : "The action could not be completed.",
            ),
          );
        key.current = null;
      } else {
        setNotice(
          tr(
            "Connection interrupted. Refresh to check the saved state before retrying.",
          ),
        );
        if (update.type === "access-lost") key.current = null;
      }
      setWatchKey(null);
    },
    { pollMs: 3000, clearOnNotFound: true },
  );
  async function repost() {
    if (inFlight.current || watchKey) return;
    inFlight.current = true;
    setBusy(true);
    setNotice("");
    setSent(false);
    key.current ??= crypto.randomUUID();
    try {
      const response = await jsonMutationRequest(url, {
        action: "repost_discord",
        confirmed: true,
        requestKey: key.current,
        expectedVersion: resultVersion,
        expectedFixtureVersion: fixtureVersion,
      });
      if (response.ok) setWatchKey(key.current);
      else {
        key.current = null;
        setNotice(
          tr(
            (await response.json()).error ??
              "The action could not be completed.",
          ),
        );
      }
    } catch {
      setNotice(
        tr(
          "Connection interrupted. Refresh to check the saved state before retrying.",
        ),
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  const label = sent
    ? tr("Sent successfully")
    : busy || watchKey
      ? tr("Sending result…")
      : tr("Update result");
  return (
    <div className={iconOnly ? "fixture-repost-slot" : undefined}>
      <button
        type="button"
        className={`secondary fixture-btn-repost${iconOnly ? " fixture-icon-btn" : ""}`}
        data-sent={sent || undefined}
        disabled={busy || Boolean(watchKey)}
        aria-busy={busy || Boolean(watchKey)}
        aria-live="polite"
        title={iconOnly ? label : undefined}
        onClick={repost}
      >
        <DiscordIcon />
        {iconOnly ? <span className="sr-only">{label}</span> : label}
      </button>
      {notice && (
        <p role="status" className="small fixture-repost-notice">
          {notice}
        </p>
      )}
    </div>
  );
}
