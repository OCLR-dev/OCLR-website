"use client";

import { ReadOnlyFields } from "./staff-read-only";
import { useState, type FormEvent } from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  chatPromptLimit,
  maximumChatOutputTokens,
  updateChatPromptWrite,
} from "@/lib/chat-prompt-contract";
import styles from "./site-settings.module.css";

type ChatPrompt = { prompt: string; maxOutputTokens: number; revision: number };

const tokenPresets = [1024, 2048, 4096, 8192] as const;

export function SiteChatPromptForm({ initial }: { initial: ChatPrompt }) {
  const tr = useAppTranslations();
  const [saved, setSaved] = useState(initial);
  const [prompt, setPrompt] = useState(initial.prompt);
  const [tokens, setTokens] = useState(String(initial.maxOutputTokens));
  const maxOutputTokens = Number(tokens);
  const changed =
    prompt.trim() !== saved.prompt || maxOutputTokens !== saved.maxOutputTokens;
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || stale || !changed) return;
    setBusy(true);
    setFeedback("");
    setError("");
    try {
      const response = await fetch(updateChatPromptWrite.path, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          maxOutputTokens,
          expectedRevision: saved.revision,
        }),
      });
      const body = await response.json();
      if (!response.ok) {
        setStale(response.status === 409);
        setError(tr(body.error));
        return;
      }
      const next = updateChatPromptWrite.response
        .required({ maxOutputTokens: true })
        .parse(body);
      setSaved(next);
      setPrompt(next.prompt);
      setTokens(String(next.maxOutputTokens));
      setFeedback(tr("Liru chat settings saved."));
    } catch {
      setError(tr("This request could not be completed. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="section-chat"
      className={styles.panel}
      aria-labelledby="heading-liru-chat"
    >
      <div className={styles.panelHeader}>
        <div className={styles.panelHeadingGroup}>
          <div className={styles.panelIcon} aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              <path d="M8 10h.01" />
              <path d="M12 10h.01" />
              <path d="M16 10h.01" />
            </svg>
          </div>
          <div className={styles.panelHeadingText}>
            <h2 id="heading-liru-chat" className={styles.panelTitle}>
              {tr("Liru chat settings")}
            </h2>
            <p className={styles.panelSubtitle}>
              {tr(
                "Configure additional system prompt instructions and the per-reply output token limit.",
              )}
            </p>
          </div>
        </div>
        <div className={styles.panelHeaderMeta}>
          <span className={styles.statusChip} data-dirty={changed}>
            {changed ? (
              <>
                <span className={styles.statusDot} aria-hidden="true" />
                {tr("Unsaved changes")}
              </>
            ) : saved.prompt.trim() ? (
              tr("Custom prompt")
            ) : (
              tr("Built-in default")
            )}
          </span>
        </div>
      </div>

      <ReadOnlyFields>
        <form onSubmit={save} aria-busy={busy}>
          <fieldset className={styles.bareFieldset} disabled={busy}>
            <legend className="sr-only">{tr("Liru chat settings")}</legend>

            <div className={styles.panelBody}>
              <div className={styles.field}>
                <div className={styles.fieldHeader}>
                  <label
                    htmlFor="liru-custom-prompt"
                    className={styles.fieldLabel}
                  >
                    {tr("Custom prompt")}
                  </label>
                  <div className={styles.fieldMeta}>
                    <span>
                      {prompt.length.toLocaleString()}
                      {" / "}
                      {chatPromptLimit.toLocaleString()}
                    </span>
                    {prompt.length > 0 && (
                      <button
                        type="button"
                        className={styles.textAction}
                        onClick={() => setPrompt("")}
                      >
                        {tr("Reset to blank")}
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  id="liru-custom-prompt"
                  className={styles.textareaInput}
                  rows={6}
                  maxLength={chatPromptLimit}
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  aria-describedby="liru-prompt-help"
                />
                <p id="liru-prompt-help" className={styles.helpText}>
                  {tr(
                    "Adjust the tone and format of Liru’s replies. Leave blank to use the built-in settings. Keep passwords, API keys and private information out of this field.",
                  )}
                </p>
              </div>

              <div className={styles.tokenRow}>
                <label className={`${styles.field} ${styles.tokenInputCol}`}>
                  <span className={styles.fieldLabel}>
                    {tr("Output limit per reply (tokens)")}
                  </span>
                  <span className={styles.inputUnitWrap}>
                    <input
                      type="number"
                      min={1}
                      max={maximumChatOutputTokens}
                      step={1}
                      required
                      value={tokens}
                      aria-describedby="liru-output-help"
                      onChange={(event) => setTokens(event.target.value)}
                    />
                    <span className={styles.inputUnit} aria-hidden="true">
                      {"tokens"}
                    </span>
                  </span>
                </label>

                <div className={styles.presetGroup}>
                  <span className={styles.presetLabel}>
                    {tr("Quick token presets")}
                  </span>
                  <div
                    className={styles.presetChips}
                    role="group"
                    aria-label={tr("Quick token presets")}
                  >
                    {tokenPresets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={styles.presetChip}
                        aria-pressed={tokens.trim() === String(preset)}
                        onClick={() => setTokens(String(preset))}
                      >
                        {preset === 2048
                          ? tr("{count} (default)", { count: preset })
                          : String(preset)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <p id="liru-output-help" className={styles.helpText}>
                {tr(
                  "Choose 1 to 16,384. The default is 2,048. Changes apply to the next question. Choose a limit supported by your model.",
                )}
              </p>
            </div>

            <div className={styles.panelFooter}>
              <div className={styles.feedbackSlot}>
                {feedback ? (
                  <p role="status" className={styles.noticeSuccess}>
                    {feedback}
                  </p>
                ) : error ? (
                  <div role="alert" className={styles.noticeError}>
                    <p>{error}</p>
                    {stale && (
                      <button
                        className="secondary"
                        type="button"
                        onClick={() => window.location.reload()}
                      >
                        {tr("Refresh")}
                      </button>
                    )}
                  </div>
                ) : (
                  <p className={styles.footerHint}>
                    {tr("Range 1–16,384 tokens.")}
                  </p>
                )}
              </div>

              <button
                type="submit"
                className={styles.primaryBtn}
                disabled={stale || !changed}
              >
                {busy ? tr("Saving…") : tr("Save")}
              </button>
            </div>
          </fieldset>
        </form>
      </ReadOnlyFields>
    </section>
  );
}
