"use client";

import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { matchVodUrl } from "@/lib/match-vod";
import { ConfirmMutation } from "./confirm-mutation";

export function RecordingSettings({
  label,
  savedUrl,
  endpoint,
  command,
  disabled,
}: {
  label: string;
  savedUrl: string | null;
  endpoint: string;
  command: (vodUrl: string | null) => Record<string, unknown>;
  disabled?: boolean;
}) {
  const tr = useAppTranslations();
  const [input, setInput] = useState(savedUrl ?? "");
  const parsed = matchVodUrl.nullable().safeParse(input.trim() || null);
  return (
    <ConfirmMutation
      label={label}
      title={label}
      description={tr(
        "This link appears on the public page. Clear the URL to remove it.",
      )}
      confirmLabel={tr("Save")}
      url={endpoint}
      payload={command(parsed.success ? parsed.data : null)}
      canConfirm={parsed.success && parsed.data !== savedUrl}
      disabled={disabled}
      loadingFeedback="button"
    >
      <label className="field">
        <span>{tr("Recording URL")}</span>
        <input
          type="url"
          value={input}
          maxLength={2048}
          placeholder="https://"
          onChange={(event) => setInput(event.target.value)}
        />
      </label>
      {!parsed.success && (
        <p className="muted small">
          {tr("Enter a valid HTTPS recording URL.")}
        </p>
      )}
    </ConfirmMutation>
  );
}
