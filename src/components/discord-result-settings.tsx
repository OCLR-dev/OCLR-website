"use client";
import controls from "./compact-controls.module.css";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { Locale } from "@/i18n/config";
import {
  testDiscordResultWebhookWrite,
  updateDiscordResultSettingsWrite,
  type DiscordResultSettings,
} from "@/lib/discord-result-contract";
import styles from "./tournament-editor.module.css";

type ChannelKind = "result" | "proposal";
type ChannelInput = { url: string; enabled: boolean; remove: boolean };

function ChannelFields({
  kind,
  value,
  onChange,
  configured,
  available,
  canTest,
  testing,
  onTest,
}: {
  kind: ChannelKind;
  value: ChannelInput;
  onChange: (next: ChannelInput) => void;
  configured: boolean;
  available: boolean;
  canTest: boolean;
  testing: boolean;
  onTest: () => void;
}) {
  const tr = useAppTranslations();
  const help = useId();
  const proposal = kind === "proposal";
  const title = proposal ? tr("Captains’ channel") : tr("Match result channel");
  return (
    <fieldset className={styles.itemCard}>
      <legend className={styles.visuallyHiddenLegend}>{title}</legend>
      <div className={styles.itemCardHead}>
        <span className={styles.itemCardTitle}>{title}</span>
        <span
          className={styles.metaPill}
          data-tone={configured && value.enabled ? "ok" : undefined}
        >
          {configured
            ? value.enabled
              ? tr("Enabled")
              : tr("Configured")
            : tr("Not configured")}
        </span>
      </div>
      <div className={styles.itemCardBody}>
        <label className={`field ${controls.fields}`}>
          <span>
            {proposal
              ? tr("Captain notification webhook")
              : tr("Match result webhook URL")}
          </span>
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            maxLength={512}
            disabled={!available || value.remove}
            value={value.url}
            onChange={(event) =>
              onChange({ ...value, url: event.target.value })
            }
            aria-describedby={help}
          />
        </label>
        <small className="muted" id={help}>
          {configured
            ? tr("A webhook is configured. Leave the field blank to keep it.")
            : tr("Paste the webhook URL from the Discord channel settings.")}
        </small>
        <div className={styles.toggleBox}>
          <label className={styles.channelToggle}>
            <input
              type="checkbox"
              checked={value.enabled}
              disabled={value.remove || (!available && !value.enabled)}
              onChange={(event) =>
                onChange({ ...value, enabled: event.target.checked })
              }
            />
            {proposal
              ? tr(
                  "Notify captains about schedules, reschedule requests and mappools",
                )
              : tr("Enable Discord result notifications")}
          </label>
        </div>
        {configured && (
          <label className={styles.channelToggle}>
            <input
              type="checkbox"
              checked={value.remove}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? { url: "", enabled: false, remove: true }
                    : { ...value, remove: false },
                )
              }
            />
            {tr("Remove the saved webhook")}
          </label>
        )}
        <div className="actions">
          <button
            type="button"
            className={controls.secondary}
            disabled={!canTest || !configured}
            onClick={onTest}
          >
            {testing
              ? tr("Sending test notification…")
              : proposal
                ? tr("Test captains’ channel")
                : tr("Test result channel")}
          </button>
        </div>
      </div>
    </fieldset>
  );
}

export function DiscordResultSettingsForm({
  initial,
  edition,
}: {
  initial: DiscordResultSettings;
  edition: string;
}) {
  const tr = useAppTranslations();
  const [saved, setSaved] = useState(initial);
  const [result, setResult] = useState<ChannelInput>({
    url: "",
    enabled: initial.enabled,
    remove: false,
  });
  const [proposal, setProposal] = useState<ChannelInput>({
    url: "",
    enabled: initial.proposalsEnabled,
    remove: false,
  });
  const [locale, setLocale] = useState(initial.locale);
  const [busy, setBusy] = useState<"save" | ChannelKind | null>(null);
  const [stale, setStale] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const changed = Boolean(
    result.url.trim() ||
    proposal.url.trim() ||
    result.remove ||
    proposal.remove ||
    saved.enabled !== result.enabled ||
    saved.proposalsEnabled !== proposal.enabled ||
    saved.locale !== locale,
  );
  const valid = (field: ChannelInput, configured: boolean) =>
    !field.enabled ||
    (saved.available && (configured || Boolean(field.url.trim())));
  const canSave =
    changed &&
    !stale &&
    valid(result, saved.configured) &&
    valid(proposal, saved.proposalConfigured);
  const canTest = saved.available && !changed && !stale;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !canSave) return;
    setBusy("save");
    setFeedback("");
    setError("");
    try {
      const response = await fetch(
        updateDiscordResultSettingsWrite.path.replace(
          "{edition}",
          encodeURIComponent(edition),
        ),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expectedRevision: saved.revision,
            enabled: result.enabled,
            proposalsEnabled: proposal.enabled,
            locale,
            webhookUrl: result.url,
            remove: result.remove,
            proposalWebhookUrl: proposal.url,
            removeProposal: proposal.remove,
          }),
        },
      );
      const body = await response.json();
      if (!response.ok) {
        setStale(response.status === 409);
        setError(tr(body.error));
        return;
      }
      const next = updateDiscordResultSettingsWrite.response.parse(body);
      setSaved(next);
      setResult({ url: "", remove: false, enabled: next.enabled });
      setProposal({ url: "", remove: false, enabled: next.proposalsEnabled });
      setLocale(next.locale);
      setFeedback(tr("Discord notification settings saved."));
    } catch {
      setError(tr("This request could not be completed. Please try again."));
    } finally {
      setBusy(null);
    }
  }

  async function sendTest(kind: ChannelKind) {
    if (busy || !canTest) return;
    setBusy(kind);
    setFeedback("");
    setError("");
    try {
      const response = await fetch(
        testDiscordResultWebhookWrite.path.replace(
          "{edition}",
          encodeURIComponent(edition),
        ),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ expectedRevision: saved.revision, kind }),
        },
      );
      const body = await response.json();
      if (!response.ok) {
        setStale(response.status === 409);
        setError(tr(body.error));
        return;
      }
      testDiscordResultWebhookWrite.response.parse(body);
      setFeedback(
        tr("Discord received the test notification. Check the channel."),
      );
    } catch {
      setError(
        tr(
          "Could not confirm the test notification. Check the Discord channel before trying again.",
        ),
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <form
      className={`form-stack ${styles.sectionStack}`}
      onSubmit={save}
      aria-busy={busy !== null}
    >
      <fieldset
        className={`settings-card form-stack ${styles.discordControls}`}
        disabled={busy !== null || stale}
      >
        <legend className={styles.visuallyHiddenLegend}>
          {tr("Discord notifications")}
        </legend>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>{tr("Discord notifications")}</h2>
          <span
            className={styles.metaPill}
            data-tone={saved.available ? "ok" : "warn"}
          >
            {saved.available ? tr("Available") : tr("Unavailable")}
          </span>
        </div>
        {!saved.available && (
          <p className="notice">
            {tr(
              "Ask a site operator to configure Discord result notification storage.",
            )}
          </p>
        )}
        <label className={`field ${styles.localeField} ${controls.fields}`}>
          <span>{tr("Discord message language")}</span>
          <select
            value={locale}
            onChange={(event) => setLocale(event.target.value as Locale)}
          >
            <option value="zh-Hans">简体中文</option>
            <option value="zh-Hant">繁體中文</option>
            <option value="en">{tr("English")}</option>
          </select>
        </label>
        <div className={styles.grid2}>
          <ChannelFields
            kind="result"
            value={result}
            onChange={setResult}
            configured={saved.configured}
            available={saved.available}
            canTest={canTest}
            testing={busy === "result"}
            onTest={() => sendTest("result")}
          />
          <ChannelFields
            kind="proposal"
            value={proposal}
            onChange={setProposal}
            configured={saved.proposalConfigured}
            available={saved.available}
            canTest={canTest}
            testing={busy === "proposal"}
            onTest={() => sendTest("proposal")}
          />
        </div>
        <div className="settings-save">
          <p
            className={`small muted ${styles.saveStatus}`}
            data-dirty={changed || undefined}
            aria-live="polite"
          >
            {changed ? tr("Unsaved changes") : tr("Saved settings")}
          </p>
          <button type="submit" className={controls.primary} disabled={!canSave}>
            {busy === "save" ? tr("Saving…") : tr("Save")}
          </button>
        </div>
        {saved.available &&
          changed &&
          (saved.configured ||
            saved.proposalConfigured ||
            result.url.trim() ||
            proposal.url.trim()) && (
            <p className="muted small">
              {tr("Save changes before sending a test notification.")}
            </p>
          )}
      </fieldset>
      {feedback && (
        <p role="status" className="notice">
          {feedback}
        </p>
      )}
      {error && (
        <div role="alert" className={styles.deliveryError}>
          <p>{error}</p>
          {stale && (
            <button
              className={controls.secondary}
              type="button"
              onClick={() => window.location.reload()}
            >
              {tr("Refresh")}
            </button>
          )}
        </div>
      )}
      {saved.recent.length > 0 && (
        <details className={`settings-card ${styles.deliveryDrawer}`}>
          <summary className={styles.deliverySummary}>
            <span className={styles.deliverySummaryLead}>
              <span className={styles.cardTitle}>
                {tr("Recent Discord deliveries")}
              </span>
              {saved.attentionCount > 0 && (
                <span className={styles.metaPill} data-tone="warn">
                  {tr("{count} Discord deliveries need review", {
                    count: saved.attentionCount,
                  })}
                </span>
              )}
            </span>
          </summary>
          <ul className={styles.deliveryList}>
            {saved.recent.map((delivery, index) => (
              <li
                className={styles.deliveryItem}
                key={`${delivery.kind === "mappool" ? delivery.poolId : delivery.fixtureId}-${index}`}
              >
                <Link
                  href={
                    delivery.kind === "mappool"
                      ? `/tournaments/${edition}/mappools?pool=${encodeURIComponent(delivery.poolId)}`
                      : delivery.kind === "proposal" ||
                          delivery.kind === "pending_reminder"
                        ? `/admin/tournaments/${edition}/matches/schedule-requests`
                        : `/admin/tournaments/${edition}/matches/${delivery.fixtureId}`
                  }
                >
                  {delivery.kind === "mappool"
                    ? delivery.poolName
                    : delivery.fixtureLabel}
                  {delivery.kind === "fixture_change" &&
                    ` · ${tr("Schedule change")}`}
                  {delivery.kind === "reminder" &&
                    ` · ${tr("Match starting soon")}`}
                  {delivery.kind === "next_match" &&
                    ` · ${tr("Next knockout match")}`}
                  {delivery.kind === "pending_reminder" &&
                    ` · ${tr("Reschedule response reminder")}`}
                  {delivery.kind === "proposal" &&
                    ` · ${tr("Schedule requests")}`}
                </Link>
                <span
                  className={styles.metaPill}
                  data-tone={
                    delivery.status === "sent"
                      ? "ok"
                      : delivery.failure
                        ? "warn"
                        : undefined
                  }
                >
                  {tr(`discord_delivery_${delivery.status}`)}
                </span>
                {delivery.failure && (
                  <p className={styles.deliveryFailure}>
                    {tr(`discord_failure_${delivery.failure}`)}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </form>
  );
}
