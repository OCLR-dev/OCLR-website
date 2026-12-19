"use client";

import { ReadOnlyFields } from "./staff-read-only";
import { useEffect, useState, type FormEvent } from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  chatPromptLimit,
  syncChatIndexWrite,
  chatIndexStatusSchema,
  type ChatIndexStatus,
  maximumChatOutputTokens,
  updateChatPromptWrite,
} from "@/lib/chat-prompt-contract";
import styles from "./site-settings.module.css";

type ChatPrompt = { prompt: string; maxOutputTokens: number; revision: number };

const tokenPresets = [1024, 2048, 4096, 8192] as const;

async function requestIndex(
  method: "GET" | "POST",
  signal?: AbortSignal,
  retryArtwork = false,
) {
  const response = await fetch(syncChatIndexWrite.path, {
    method,
    signal,
    cache: "no-store",
    ...(method === "POST" && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(retryArtwork ? { retryArtwork: true } : {}),
    }),
  });
  if (!response.ok) throw new Error("Index request failed");
  return chatIndexStatusSchema.parse(await response.json());
}

function ChatIndexSync({ initial }: { initial: ChatIndexStatus }) {
  const tr = useAppTranslations();
  const [run, setRun] = useState(initial);
  const [starting, setStarting] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const running = run?.status === "running";
  const busy = starting || running;

  useEffect(() => {
    if (!running || unavailable) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const next = await requestIndex("GET", controller.signal);
        if (!controller.signal.aborted) setRun(next);
      } catch {
        if (!controller.signal.aborted) setUnavailable(true);
      }
    }, 3000);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [run, running, unavailable]);

  async function sync(retryArtwork = false) {
    if (starting || (running && !unavailable)) return;
    setStarting(true);
    try {
      setRun(
        await requestIndex(
          unavailable ? "GET" : "POST",
          undefined,
          retryArtwork,
        ),
      );
      setUnavailable(false);
    } catch {
      setUnavailable(true);
    } finally {
      setStarting(false);
    }
  }

  const timestamp = run?.finishedAt ?? run?.startedAt;
  const failed = run?.status === "failed" || run?.status === "partial";
  const statusTone =
    unavailable || failed ? "error" : running ? "running" : "ok";
  return (
    <div className={styles.indexSyncBar}>
      <div className={styles.indexSyncMain} role="status" aria-live="polite">
        <div
          className={styles.indexIcon}
          data-running={running || undefined}
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
            <path d="M3 3v5h5" />
            <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
            <path d="M16 16h5v5" />
          </svg>
        </div>
        <div className={styles.indexCopy}>
          <div className={styles.indexTitleRow}>
            <strong className={styles.fieldLabel}>
              {tr("Source")}
              {" · OCLR / Wiki / osu!"}
            </strong>
            {run?.artwork?.retryOnly && (
              <span className={styles.indexMetricChip}>
                {tr("Retry")} · {tr("Beatmap backgrounds")}
              </span>
            )}
            {!unavailable && run && (
              <span className={styles.indexStatusPill} data-tone={statusTone}>
                <span className={styles.indexStatusDot} aria-hidden="true" />
                {running
                  ? tr("In progress")
                  : run.status === "failed"
                    ? tr(
                        "This request could not be completed. Please try again.",
                      )
                    : failed
                      ? tr("Errors")
                      : tr("Completed")}
              </span>
            )}
            {!unavailable && run && timestamp && (
              <time className={styles.indexTime} dateTime={timestamp}>
                {new Intl.DateTimeFormat(tr.locale, {
                  dateStyle: "short",
                  timeStyle: "short",
                  timeZone: "Asia/Taipei",
                }).format(new Date(timestamp))}
              </time>
            )}
          </div>
          {unavailable ? (
            <p className={styles.noticeError}>
              {tr("This request could not be completed. Please try again.")}
            </p>
          ) : (
            run &&
            run.status !== "failed" && (
              <div className={styles.indexMetrics}>
                <span className={styles.indexMetricChip}>
                  {tr("Updated")} <b>{run.updated}</b>
                </span>
                <span
                  className={styles.indexMetricChip}
                  data-error={run.failed > 0 || undefined}
                >
                  {tr("Errors")} <b>{run.failed}</b>
                </span>
                {!!run.artwork?.skipped && (
                  <span className={styles.indexMetricChip}>
                    {tr("Unavailable")} <b>{run.artwork.skipped}</b>
                  </span>
                )}
                {run.pending > 0 && (
                  <span className={styles.indexMetricChip}>
                    {tr("Pending")} <b>{run.pending}</b>
                  </span>
                )}
              </div>
            )
          )}
        </div>
      </div>
      <button
        type="button"
        className={`secondary ${styles.syncBtn}`}
        data-running={busy || undefined}
        onClick={() => sync()}
        disabled={starting || (running && !unavailable)}
      >
        {unavailable
          ? tr("Retry")
          : busy
            ? tr("In progress")
            : tr("Sync the latest website information")}
      </button>
      {!unavailable && !!run?.artwork?.issues.length && (
        <details className={styles.artworkDetails}>
          <summary>
            {tr("Beatmap backgrounds")} · {tr("Details")}
          </summary>
          <div className={styles.artworkDetailsBody}>
            <ul>
              {run.artwork.issues.map((item) => (
                <li key={item.image}>
                  <span>
                    {item.edition} · <code>{item.image}</code>
                  </span>
                  <span
                    data-error={!item.skipped || undefined}
                    className={styles.indexMetricChip}
                  >
                    {item.skipped ? tr("Unavailable") : tr("Errors")}
                  </span>
                  <code>
                    {[item.stage, item.reason, item.upstreamStatus]
                      .filter(Boolean)
                      .join(" · ")}
                  </code>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className={`secondary ${styles.syncBtn}`}
              disabled={busy}
              onClick={() => sync(true)}
            >
              {tr("Retry")} · {tr("Beatmap backgrounds")}
            </button>
          </div>
        </details>
      )}
    </div>
  );
}

export function SiteChatPromptForm({
  initial,
  initialIndex = null,
}: {
  initial: ChatPrompt;
  initialIndex?: ChatIndexStatus;
}) {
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
        <ChatIndexSync initial={initialIndex} />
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
                ) : null}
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
