"use client";

import { useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { jsonMutationRequest } from "./json-mutation-request";

export function DiscordResultRepost({
  url,
  fixtureVersion,
  resultVersion,
}: {
  url: string;
  fixtureVersion: number;
  resultVersion: number;
}) {
  const tr = useAppTranslations();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const inFlight = useRef(false);
  const key = useRef<string | null>(null);
  async function repost() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setNotice("");
    key.current ??= crypto.randomUUID();
    try {
      const response = await jsonMutationRequest(url, {
        action: "repost_discord",
        confirmed: true,
        requestKey: key.current,
        expectedVersion: resultVersion,
        expectedFixtureVersion: fixtureVersion,
      });
      if (response.ok) setNotice(tr("Discord result queued."));
      else
        setNotice(
          tr(
            (await response.json()).error ??
              "The action could not be completed.",
          ),
        );
      key.current = null;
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
  return (
    <div>
      <button
        type="button"
        className="secondary fixture-btn-repost"
        disabled={busy}
        aria-busy={busy}
        onClick={repost}
      >
        {tr("Update Discord result")}
      </button>
      {notice && (
        <p role="status" className="small">
          {notice}
        </p>
      )}
    </div>
  );
}
