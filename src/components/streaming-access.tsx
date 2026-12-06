"use client";

import { ApiAccessHistory } from "./api-access-history";

import { ApiAccessForm } from "./api-access-form";
import styles from "./api-access-form.module.css";
import authStyles from "./api-auth-pages.module.css";
import { CopyTokenButton } from "./copy-token-button";
import { LoadingRegion } from "./loading-region";

import { useState, type FormEvent } from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  streamingOriginAllowed,
  type StreamingOrigins,
} from "@/lib/streaming-origin-model";
import {
  type StreamingApiScope,
  type StreamingTokenMetadata,
} from "@/lib/streaming-api-model";
import {
  createStreamingAccessWrite,
  revokeStreamingAccessWrite,
  type CreateStreamingAccessInput,
} from "@/lib/streaming-write-contract";

import { useApiAccessHistory } from "./use-api-access-history";

const tokenList = revokeStreamingAccessWrite.response.array();

export function StreamingAccess({
  editionSlug,
  backend,
  origins,
  initialOrigin,
  initialTokens,
}: {
  editionSlug: string;
  backend: string;
  origins: StreamingOrigins;
  initialOrigin?: string;
  initialTokens: StreamingTokenMetadata[];
}) {
  const tr = useAppTranslations();
  const [origin, setOrigin] = useState(
    initialOrigin ?? origins?.[0] ?? "http://127.0.0.1:3001",
  );
  const {
    tokens,
    setTokens,
    issued,
    setIssued,
    pending,
    beginMutation,
    handleMutationDenial,
    finishMutation,
    now,
    confirmedAt,
    state,
    blocked,
    historyLoaded,
    setHistoryOpen,
  } = useApiAccessHistory(
    initialTokens,
    `/api/streaming/tokens?edition=${encodeURIComponent(editionSlug)}`,
    30000,
    tokenList,
  );
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [error, setError] = useState("");
  const labels: Record<StreamingApiScope, string> = {
    "streaming:read": tr("Streaming API access"),
  };
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!streamingOriginAllowed(origin, origins)) return;
    if (!beginMutation()) return;
    setActiveAction("create");
    setError("");
    setIssued(null);
    try {
      const input: CreateStreamingAccessInput = { origin, editionSlug };
      const response = await fetch(createStreamingAccessWrite.path, {
        method: createStreamingAccessWrite.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        cache: "no-store",
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        const message = createStreamingAccessWrite.error.parse(body).error;
        if (!handleMutationDenial(response.status, message)) setError(message);
        return;
      }
      const result = createStreamingAccessWrite.response.parse(body);
      setTokens((previous) => [result.access, ...previous]);
      setIssued({ id: result.access.id, token: result.token });
    } catch {
      setError(
        "Connection interrupted. Refresh to check the saved state before retrying.",
      );
    } finally {
      finishMutation();
    }
  }
  async function revoke(id: string) {
    if (!beginMutation()) return;
    setActiveAction(id);
    setError("");
    try {
      const response = await fetch(
        revokeStreamingAccessWrite.path.replace("{tokenId}", id),
        {
          method: revokeStreamingAccessWrite.method,
          cache: "no-store",
        },
      );
      const body: unknown = await response.json();
      if (!response.ok) {
        const message = revokeStreamingAccessWrite.error.parse(body).error;
        if (!handleMutationDenial(response.status, message)) setError(message);
        return;
      }
      const result = revokeStreamingAccessWrite.response.parse(body);
      setTokens((previous) =>
        previous.map((entry) => (entry.id === id ? result : entry)),
      );
      if (issued?.id === id) setIssued(null);
    } catch {
      setError(
        "Connection interrupted. Refresh to check the saved state before retrying.",
      );
    } finally {
      finishMutation();
    }
  }
  return (
    <div className="stack developer-access">
      {pending && <LoadingRegion />}
      <ApiAccessForm
        backend={backend}
        editionSlug={editionSlug}
        onSubmit={create}
        description={
          <>
            <p>
              {tr(
                "Only your next assigned fixture, its published mappool and stage are available.",
              )}
            </p>
            <p>
              {tr(
                "Access stays active while used. It ends after one hour without a successful streaming read, or when this login session ends.",
              )}
            </p>
          </>
        }
      >
        <div className={styles.controls}>
          <label className="field">
            {tr("Local origin")}
            {origins === null ? (
              <input
                type="url"
                value={origin}
                onChange={(event) => {
                  setOrigin(event.target.value);
                  setIssued(null);
                }}
                disabled={blocked || pending}
                required
                maxLength={200}
                autoComplete="off"
                spellCheck={false}
                aria-describedby="streaming-origin-help"
              />
            ) : (
              <select
                aria-describedby="streaming-origin-help"
                value={origin}
                onChange={(event) => {
                  setOrigin(event.target.value);
                  setIssued(null);
                }}
                disabled={blocked || pending}
                required
              >
                {[
                  ...new Set([
                    ...(streamingOriginAllowed(origin, origins)
                      ? [origin]
                      : []),
                    ...origins,
                  ]),
                ].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            )}
          </label>
          <button
            disabled={
              blocked || pending || !streamingOriginAllowed(origin, origins)
            }
            aria-busy={pending && activeAction === "create"}
          >
            {tr("Create token")}
          </button>
        </div>
        <p className="muted" id="streaming-origin-help">
          {tr(
            "Enter the console address including its port, without a path or trailing slash. If the protocol or port changes, create new access. localhost and 127.0.0.1 share access on the same protocol and port.",
          )}
        </p>
        {origin && !streamingOriginAllowed(origin, origins) && (
          <p role="alert" className="notice error-text">
            {tr("Choose a valid local origin and read scopes.")}
          </p>
        )}
      </ApiAccessForm>
      {error && (
        <p className="notice error-text" role="alert">
          {tr(error)}
        </p>
      )}
      {issued && (
        <section
          className={authStyles.tokenIssued}
          role="status"
          aria-labelledby="developer-issued"
        >
          <div className={authStyles.tokenIssuedHead}>
            <h2 id="developer-issued">{tr("Copy your token now")}</h2>
          </div>
          <p className={authStyles.tokenIssuedDesc}>
            {tr(
              "It is shown only once. Keep it private and out of source code, URLs and screenshots.",
            )}
          </p>
          <label className="field">
            {tr("New API token")}
            <textarea
              readOnly
              value={issued.token}
              rows={2}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <div className={authStyles.tokenActions}>
            <CopyTokenButton value={issued.token} />
            <button
              type="button"
              className="secondary"
              onClick={() => setIssued(null)}
            >
              {tr("Hide token")}
            </button>
          </div>
        </section>
      )}
      <ApiAccessHistory
        entries={tokens.map((entry) => ({
          id: entry.id,
          title: entry.origin,
          scopeText: entry.scopes.map((scope) => labels[scope]).join(" · "),
          expiresAt: entry.expiresAt,
          revokedAt: entry.revokedAt,
        }))}
        historyLoaded={historyLoaded}
        expiryText={(date) => tr("Idle access ends {date}", { date })}
        now={now}
        confirmedAt={confirmedAt}
        state={state}
        permissionNotice={tr("Streamer access is required for this edition.")}
        pending={pending}
        activeAction={activeAction}
        onRevoke={revoke}
        onHistoryToggle={setHistoryOpen}
      />
    </div>
  );
}
