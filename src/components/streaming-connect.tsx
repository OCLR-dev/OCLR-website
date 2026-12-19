"use client";
import { useEffect, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  createStreamingAccessWrite,
  type CreateStreamingAccessInput,
} from "@/lib/streaming-write-contract";
import { CopyTokenButton } from "./copy-token-button";
import styles from "./api-auth-pages.module.css";

export function StreamingConnect({
  edition,
  origin,
  state,
}: {
  edition: string;
  origin: string;
  state: string;
}) {
  const tr = useAppTranslations();
  const [available, setAvailable] = useState(false);
  const [pending, setPending] = useState(false);
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const opener = window.opener;
    if (!opener) return;
    const receive = (event: MessageEvent) => {
      if (
        event.origin !== origin ||
        event.source !== opener ||
        event.data?.state !== state
      )
        return;
      if (event.data.type === "oclr-streaming-hello") setAvailable(true);
      if (event.data.type === "oclr-streaming-connected") {
        clearTimeout(timer.current);
        setToken("");
        setPending(false);
        setDone(true);
        window.close();
      }
    };
    window.addEventListener("message", receive);
    opener.postMessage(
      { type: "oclr-streaming-ready", state, edition },
      origin,
    );
    return () => {
      window.removeEventListener("message", receive);
      clearTimeout(timer.current);
    };
  }, [edition, origin, state]);
  async function authorize() {
    if (pending || !available) return;
    setPending(true);
    setError("");
    try {
      const input: CreateStreamingAccessInput = {
        editionSlug: edition,
        origin,
      };
      const response = await fetch(createStreamingAccessWrite.path, {
        method: createStreamingAccessWrite.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error();
      const result = createStreamingAccessWrite.response.parse(
        await response.json(),
      );
      setToken(result.token);
      window.opener?.postMessage(
        { type: "oclr-streaming-token", state, edition, token: result.token },
        origin,
      );
      timer.current = setTimeout(() => {
        setPending(false);
        setError(
          tr(
            "The console did not confirm the connection. Copy the token or start again from the console.",
          ),
        );
      }, 20000);
    } catch {
      setPending(false);
      setError(tr("Connection failed. Please try again."));
    }
  }
  const dotClass = done
    ? `${styles.bridgeDot} ${styles.bridgeDotOk}`
    : error
      ? `${styles.bridgeDot} ${styles.bridgeDotErr}`
      : styles.bridgeDot;
  return (
    <section className={styles.consentShell}>
      <header className={styles.consentTop}>
        <div className={styles.appBridge} aria-hidden="true">
          <div className={styles.appNode}>{"OCLR"}</div>
          <div className={styles.bridgeDots}>
            <span className={dotClass} />
            <span className={dotClass} />
            <span className={dotClass} />
          </div>
          <div className={`${styles.appNode} ${styles.appNodeClient}`}>
            <svg
              className={styles.appNodeSvg}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polygon points="23 7 16 12 23 17 23 7" />
              <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
            </svg>
          </div>
        </div>
        <h1 className={styles.consentTitle}>{tr("Connect OCLR Overlay")}</h1>
      </header>

      <div className={styles.consentBody}>
        <div className={styles.kvBox}>
          <div className={styles.kvRow}>
            <span className={styles.kvLabel}>{tr("Tournament")}</span>
            <strong className={styles.kvValue}>{edition}</strong>
          </div>
          <div className={styles.kvRow}>
            <span className={styles.kvLabel}>{tr("Local origin")}</span>
            <code className={styles.monoPill}>{origin}</code>
          </div>
        </div>

        <div className={styles.callout}>
          <svg
            className={styles.calloutIcon}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </svg>
          <p>
            {tr(
              "Authorize this streaming console to read your assigned matches. Your match records will not be changed.",
            )}
          </p>
        </div>

        {!available && !done && (
          <div className={`${styles.callout} ${styles.calloutWarn}`}>
            <p role="status">
              {tr(
                "Start the connection from the streaming console. Manual token copying remains available.",
              )}
            </p>
          </div>
        )}
        {pending && (
          <div className={styles.callout}>
            <p role="status">{tr("Connecting to your streaming console…")}</p>
          </div>
        )}
        {done && (
          <div className={`${styles.callout} ${styles.calloutOk}`}>
            <p role="status">
              {tr("Connected. Return to your streaming console.")}
            </p>
          </div>
        )}
        {error && (
          <div className={`${styles.callout} ${styles.calloutErr}`}>
            <p role="alert">{error}</p>
          </div>
        )}

        <div className={styles.btnRow}>
          <button
            type="button"
            className={styles.btnFull}
            disabled={!available || pending || done || !!token}
            onClick={() => void authorize()}
          >
            {tr("Authorize and connect Overlay")}
          </button>
        </div>

        {token && !done && (
          <details className={styles.manualDetails}>
            <summary>{tr("Copy token manually")}</summary>
            <div className={styles.manualDetailsBody}>
              <label className="field">
                {tr("New API token")}
                <textarea
                  readOnly
                  value={token}
                  rows={3}
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <div className={styles.tokenActions}>
                <CopyTokenButton value={token} />
              </div>
            </div>
          </details>
        )}
      </div>

      <footer className={styles.consentFoot}>
        <a
          className={styles.footLink}
          href={`/streaming/${edition}?${new URLSearchParams({ origin })}`}
        >
          {tr("Streaming API access")}
        </a>
      </footer>
    </section>
  );
}
