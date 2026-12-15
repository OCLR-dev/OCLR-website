"use client";

import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { httpsLinkUrl } from "@/lib/https-link";
import { ConfirmMutation } from "./confirm-mutation";
import styles from "./recording-settings.module.css";

type SettingsProps = {
  label: string;
  savedUrl: string | null;
  endpoint: string;
  command: (url: string | null) => Record<string, unknown>;
  disabled?: boolean;
};

export function RecordingSettings(props: SettingsProps) {
  const tr = useAppTranslations();
  return (
    <PublicLinkSettings
      {...props}
      fieldLabel={tr("Recording URL")}
      invalidMessage={tr("Enter a valid HTTPS recording URL.")}
    />
  );
}

export function PublicLinkSettings({
  label,
  fieldLabel,
  description,
  invalidMessage,
  savedUrl,
  endpoint,
  command,
  disabled,
}: SettingsProps & {
  fieldLabel: string;
  description?: string;
  invalidMessage: string;
}) {
  const tr = useAppTranslations();
  const [input, setInput] = useState(savedUrl ?? "");
  const parsed = httpsLinkUrl.nullable().safeParse(input.trim() || null);
  return (
    <ConfirmMutation
      className={
        savedUrl
          ? `secondary mappool-resource-btn is-configured ${styles.trigger} ${styles.configured}`
          : `secondary mappool-resource-btn ${styles.trigger}`
      }
      label={label}
      title={label}
      description={
        description ??
        tr("This link appears on the public page. Clear the URL to remove it.")
      }
      confirmLabel={tr("Save")}
      url={endpoint}
      payload={command(parsed.success ? parsed.data : null)}
      canConfirm={parsed.success && parsed.data !== savedUrl}
      disabled={disabled}
      loadingFeedback="button"
    >
      <label className="field">
        <span>{fieldLabel}</span>
        <input
          type="url"
          value={input}
          maxLength={2048}
          placeholder="https://"
          onChange={(event) => setInput(event.target.value)}
        />
      </label>
      {!parsed.success && <p className="muted small">{invalidMessage}</p>}
    </ConfirmMutation>
  );
}
