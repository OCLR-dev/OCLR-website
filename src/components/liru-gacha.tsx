"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  liruDrawSize,
  liruGachaPath,
  liruGachaStatusSchema,
  liruRarityRates,
  type LiruGachaAction,
  type LiruGachaStatus,
} from "@/lib/liru-gacha-model";
import type { WikiGalleryFigure } from "@/lib/wiki-articles";
import { WikiGalleryCard } from "./wiki-gallery-card";
import { WikiGalleryPreview } from "./wiki-gallery-preview";
import { countLiruCards, LiruCardDisplay } from "./liru-card-display";
import styles from "./liru-card-display.module.css";

async function loadStatus(signal?: AbortSignal) {
  const response = await fetch(liruGachaPath, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Could not load draw status");
  return liruGachaStatusSchema.parse(await response.json());
}

function utc8Countdown(nowMs: number) {
  const offsetMs = 8 * 60 * 60 * 1000;
  const dayMs = 24 * 60 * 60 * 1000;
  const elapsed = (nowMs + offsetMs) % dayMs;
  const remainingSec = Math.max(0, Math.floor((dayMs - elapsed) / 1000));
  const hours = String(Math.floor(remainingSec / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((remainingSec % 3600) / 60)).padStart(
    2,
    "0",
  );
  const seconds = String(remainingSec % 60).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}

export function LiruGacha({
  profileHref,
  figures,
  id = "liru-daily-draw",
}: {
  profileHref?: string;
  figures: WikiGalleryFigure[];
  id?: string;
}) {
  const tr = useAppTranslations();
  const [status, setStatus] = useState<LiruGachaStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [countdown, setCountdown] = useState<string>("");
  const showcase = figures.find((figure) =>
    figure.src.endsWith("/galaxy-dream.webp"),
  );

  useEffect(() => {
    const update = () => setCountdown(utc8Countdown(Date.now()));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!profileHref) return;
    const abort = new AbortController();
    void loadStatus(abort.signal).then(
      (result) => {
        if (!abort.signal.aborted) setStatus(result);
      },
      () => {
        if (!abort.signal.aborted) setError(true);
      },
    );
    return () => abort.abort();
  }, [profileHref]);

  async function act(action?: LiruGachaAction["action"]) {
    if (busy) return;
    setBusy(true);
    setError(false);
    setPreviewIndex(null);
    try {
      if (!action || !status) {
        setStatus(await loadStatus());
        return;
      }
      const response = await fetch(liruGachaPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, day: status.day }),
      });
      if (response.status === 409) {
        // A midnight rollover or a check-in in another tab changes the action.
        setStatus(await loadStatus());
        return;
      }
      if (!response.ok) throw new Error("Could not update draw status");
      setStatus(liruGachaStatusSchema.parse(await response.json()));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const checkInState =
    status?.cards || status?.checkedIn
      ? "done"
      : profileHref && status
        ? "active"
        : "idle";
  const drawState = status?.cards
    ? "done"
    : status?.checkedIn
      ? "active"
      : "idle";
  const savedState = status?.cards ? "done" : "idle";

  return (
    <section id={id} className="liru-gacha" aria-labelledby="liru-gacha-title">
      <div className="liru-gacha-stage">
        <div className="liru-gacha-copy">
          <div className="liru-gacha-meta">
            <span className="liru-gacha-badge" aria-hidden="true">
              ✦ {tr("Daily ten-pull")}
            </span>
            {countdown && (
              <span className="liru-gacha-countdown">
                {tr("Resets in {time} (UTC+8)", { time: countdown })}
              </span>
            )}
          </div>
          <h2 id="liru-gacha-title">{tr("Liru daily draw")}</h2>
          <p>
            {tr(
              "Check in for one ten-pull to use that day. Resets daily at 00:00 (UTC+8).",
            )}
          </p>
          <ol
            className="liru-gacha-steps"
            aria-label={tr("Daily draw progress")}
          >
            <li className="liru-gacha-step" data-state={checkInState}>
              <span aria-hidden="true">
                {checkInState === "done" ? "✓" : "1"}
              </span>
              <span>{tr("Daily check-in")}</span>
            </li>
            <li className="liru-gacha-step" data-state={drawState}>
              <span aria-hidden="true">{drawState === "done" ? "✓" : "2"}</span>
              <span>{tr("Draw 10 cards")}</span>
            </li>
            <li className="liru-gacha-step" data-state={savedState}>
              <span aria-hidden="true">
                {savedState === "done" ? "✓" : "3"}
              </span>
              <span>{tr("Saved to gallery")}</span>
            </li>
          </ol>
          <ul className="liru-gacha-odds">
            {Object.entries(liruRarityRates).map(([rarity, rate]) => (
              <li key={rarity} data-rarity={rarity}>
                {rarity} <strong>{rate}%</strong>
              </li>
            ))}
          </ul>
          <p className="liru-gacha-pity">
            {tr("The tenth card is SR or higher: UR 4%, SSR 6%, SR 90%.")}
          </p>
          <div className="liru-gacha-action" aria-busy={busy}>
            {!profileHref ? (
              <Link className="liru-gacha-primary" href="/login">
                {tr("Sign in with osu!")}
              </Link>
            ) : status?.cards ? (
              <button
                className="liru-gacha-primary"
                type="button"
                onClick={() => void act()}
                disabled={busy}
              >
                {tr("Refresh")}
              </button>
            ) : status ? (
              <button
                className="liru-gacha-primary"
                type="button"
                onClick={() => void act(status.checkedIn ? "draw" : "check-in")}
                disabled={busy}
              >
                {status.checkedIn ? tr("Draw 10 cards") : tr("Daily check-in")}
              </button>
            ) : error ? (
              <button
                className="liru-gacha-primary"
                type="button"
                onClick={() => void act()}
                disabled={busy}
              >
                {tr("Try again")}
              </button>
            ) : (
              <span
                className="liru-gacha-primary-skeleton"
                role="status"
                aria-label={tr("Loading…")}
              >
                <span className="sr-only">{tr("Loading…")}</span>
              </span>
            )}
            <span className="liru-gacha-status" role="status">
              {status?.cards
                ? tr("Today's ten-pull is complete.")
                : status?.checkedIn
                  ? tr("One ten-pull available.")
                  : ""}
            </span>
            {profileHref && (
              <Link className="text-link" href={profileHref} prefetch={false}>
                {tr("View my Liru gallery")}
              </Link>
            )}
            {error && (
              <span role="alert">
                {tr("This request could not be completed. Please try again.")}
              </span>
            )}
          </div>
        </div>
        {showcase && (
          <div className="liru-gacha-art" aria-hidden="true">
            <div className="liru-gacha-orbit" />
            <div className="liru-gacha-card-back liru-gacha-card-back-left" />
            <div className="liru-gacha-card-back liru-gacha-card-back-right" />
            <div className="liru-gacha-featured-card">
              <WikiGalleryCard figure={showcase} cardRef={null} />
            </div>
          </div>
        )}
      </div>
      {status?.cards && (
        <LiruCardDisplay
          title={tr("Results")}
          headingId="liru-gacha-results-title"
          counts={countLiruCards(status.cards)}
          action={
            <span className={styles.resultsHint}>
              {tr("Click any card to enlarge or download.")}
            </span>
          }
        >
          <ol
            className={`liru-gacha-results ${styles.cards} ${styles.results}`}
            role="list"
          >
            {status.cards.map(({ src, rarity }, index) => {
              const figure = figures.find((item) => item.src === src);
              const guaranteed = index === liruDrawSize - 1;
              return (
                <li
                  className={styles.card}
                  key={`${status.day}:${index}`}
                  data-rarity={rarity}
                  data-guaranteed={guaranteed ? "" : undefined}
                  style={{ animationDelay: `${index * 40}ms` }}
                >
                  {guaranteed && (
                    <span className={styles.guaranteedBadge}>
                      {tr("SR+ guaranteed")}
                    </span>
                  )}
                  <div className={styles.surface}>
                    {figure ? (
                      <WikiGalleryPreview
                        figure={{ ...figure, rarity }}
                        open={previewIndex === index}
                        onOpenChange={(open) =>
                          setPreviewIndex(open ? index : null)
                        }
                      />
                    ) : (
                      <span>{rarity}</span>
                    )}
                  </div>
                  <div className={styles.caption}>
                    <span className={styles.ordinal} aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className={styles.name}>
                      {figure?.caption ?? rarity}
                    </span>
                    {figure && <span className="sr-only"> ({rarity})</span>}
                  </div>
                </li>
              );
            })}
          </ol>
        </LiruCardDisplay>
      )}
    </section>
  );
}
