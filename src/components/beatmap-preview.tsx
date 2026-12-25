"use client";

import { useAppTranslations } from "@/i18n/shared";
import { baseDifficulty, effectiveDifficulty } from "@/lib/difficulty-display";
import { useEffect, useState } from "react";
import {
  formatBeatmapDuration,
  formatBeatmapNumber,
  type BeatmapSnapshot,
  type DifficultyConfiguration,
} from "@/lib/mappool-model";
import { BeatmapCover } from "./beatmap-cover";

function modAccentKey(configuration: DifficultyConfiguration): string {
  if (configuration.includes("DT")) return "DT";
  if (configuration === "HR") return "HR";
  if (configuration === "HD") return "HD";
  if (configuration === "EZ") return "EZ";
  if (configuration === "HT") return "HT";
  return "NM";
}

export function CompactBeatmapPreviewCard({
  snapshot,
  onRefresh,
}: {
  snapshot: BeatmapSnapshot;
  onRefresh?: () => void;
}) {
  const tr = useAppTranslations();
  const { beatmapId, metadata: m, fetchedAt } = snapshot;
  const attrs = m.attributes ?? null;
  const base = baseDifficulty(m);
  const values = attrs ? effectiveDifficulty(base, attrs) : base;
  const showOsuAttrs =
    (!attrs || attrs.ruleset === "osu") &&
    (values.ar !== undefined ||
      values.od !== undefined ||
      values.cs !== undefined ||
      values.hp !== undefined);
  const hasStarShift = Boolean(attrs && attrs.stars !== m.stars);
  const maxCombo =
    attrs?.maxCombo != null && attrs.maxCombo > 0 ? attrs.maxCombo : null;

  return (
    <div className="mappool-preview-card">
      <div className="mappool-preview-top">
        <div className="mappool-preview-cover">
          <BeatmapCover key={m.setId} setId={m.setId} variant="list" compact />
        </div>
        <div className="mappool-preview-info">
          <h3 className="mappool-preview-title">
            <a
              className="text-link"
              href={`https://osu.ppy.sh/beatmaps/${beatmapId}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="mappool-preview-artist">{m.artist} — </span>
              {m.title} ↗
            </a>
          </h3>
          <p className="mappool-preview-sub">
            <span className="mappool-preview-diff">{m.difficulty}</span>
            {tr(" · mapped by ")}
            {m.mapper}
          </p>
        </div>
        {onRefresh && (
          <button
            type="button"
            className="secondary mappool-preview-refresh"
            aria-label={tr("Refresh preview")}
            title={tr("Refresh preview")}
            onClick={onRefresh}
          >
            <svg
              viewBox="0 0 24 24"
              width="15"
              height="15"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <polyline points="21 3 21 9 15 9" />
            </svg>
          </button>
        )}
      </div>

      <div className="mappool-preview-stats">
        <div className="mappool-preview-stats-primary">
          {attrs ? (
            <>
              <span
                className="mappool-preview-mod-chip"
                data-mod={modAccentKey(attrs.configuration)}
              >
                {attrs.configuration}
              </span>
              <span
                className="mappool-preview-sr"
                data-boosted={hasStarShift ? "true" : undefined}
              >
                <strong>{formatBeatmapNumber(attrs.stars, 2)}</strong>
                {tr(" ★ official adjusted")}
              </span>
              {hasStarShift && (
                <span className="mappool-preview-sr-base">
                  ({formatBeatmapNumber(m.stars, 2)} ★)
                </span>
              )}
            </>
          ) : (
            <span className="mappool-preview-sr">
              <strong>{formatBeatmapNumber(m.stars, 2)}</strong>
              {tr(" ★ base")}
            </span>
          )}
          <span
            className="mappool-preview-stat-chip"
            data-boosted={attrs && values.bpm !== base.bpm ? "true" : undefined}
          >
            {formatBeatmapNumber(values.bpm)}
            {tr(" BPM")}
          </span>{" "}
          <span
            className="mappool-preview-stat-chip"
            data-boosted={
              attrs && values.duration !== base.duration ? "true" : undefined
            }
          >
            {formatBeatmapDuration(values.duration)}
          </span>
          {maxCombo !== null && (
            <span className="mappool-preview-stat-chip">{maxCombo}x</span>
          )}
        </div>

        {showOsuAttrs && (
          <div className="mappool-preview-stats-attrs">
            {values.ar !== undefined && (
              <span
                className="mappool-preview-attr-chip"
                data-boosted={
                  attrs && values.ar !== base.ar ? "true" : undefined
                }
              >
                <span className="mappool-preview-attr-key">{tr("AR")}</span>
                <span className="mappool-preview-attr-val">
                  {formatBeatmapNumber(values.ar)}
                </span>
              </span>
            )}
            {values.od !== undefined && (
              <span
                className="mappool-preview-attr-chip"
                data-boosted={
                  attrs && values.od !== base.od ? "true" : undefined
                }
              >
                <span className="mappool-preview-attr-key">{tr("OD")}</span>
                <span className="mappool-preview-attr-val">
                  {formatBeatmapNumber(values.od)}
                </span>
              </span>
            )}
            {values.cs !== undefined && (
              <span
                className="mappool-preview-attr-chip"
                data-boosted={
                  attrs && values.cs !== base.cs ? "true" : undefined
                }
              >
                <span className="mappool-preview-attr-key">{tr("CS")}</span>
                <span className="mappool-preview-attr-val">
                  {formatBeatmapNumber(values.cs)}
                </span>
              </span>
            )}
            {values.hp !== undefined && (
              <span
                className="mappool-preview-attr-chip"
                data-boosted={
                  attrs && values.hp !== base.hp ? "true" : undefined
                }
              >
                <span className="mappool-preview-attr-key">{tr("HP")}</span>
                <span className="mappool-preview-attr-val">
                  {formatBeatmapNumber(values.hp)}
                </span>
              </span>
            )}
          </div>
        )}
      </div>

      {fetchedAt && (
        <div className="mappool-preview-meta">
          <span>
            {tr("Official osu! API · Beatmap ")}
            {beatmapId}
            {tr(" / Set ")}
            {m.setId}
            {tr(" · Fetched")}{" "}
            <time dateTime={fetchedAt}>
              {new Date(fetchedAt)
                .toISOString()
                .replace("T", " ")
                .slice(0, 19)}{" "}
              UTC
            </time>
          </span>
        </div>
      )}
    </div>
  );
}

export function BeatmapPreview({
  id,
  url,
  onReady,
  onErrorChange,
  difficultyConfiguration = null,
  showDetails = true,
}: {
  id: number;
  difficultyConfiguration?: DifficultyConfiguration | null;
  showDetails?: boolean;
  url: string;
  onReady: (snapshot: BeatmapSnapshot | null) => void;
  onErrorChange?: (hasError: boolean) => void;
}) {
  const tr = useAppTranslations();

  const [result, setResult] = useState<{
    snapshot?: BeatmapSnapshot;
    error?: string;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(async () => {
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            beatmap: String(id),
            difficultyConfiguration,
          }),
          signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "Beatmap lookup failed. Please retry.");
        if (data.beatmapId !== id)
          throw new Error(
            "The beatmap response did not match your input. Please retry.",
          );
        if (active) {
          setResult({ snapshot: data });
          onErrorChange?.(false);
          onReady(data);
        }
      } catch (error) {
        if (active) {
          setResult({
            error:
              error instanceof Error
                ? error.message
                : "Beatmap lookup is unavailable. Please retry.",
          });
          onErrorChange?.(true);
          onReady(null);
        }
      }
    }, 400);
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [id, url, attempt, onReady, onErrorChange, difficultyConfiguration]);
  if (!showDetails && !result?.error) return null;

  function triggerRefresh() {
    onErrorChange?.(false);
    onReady(null);
    setResult(null);
    setAttempt((a) => a + 1);
  }

  return (
    <div
      aria-label={tr("Beatmap preview")}
      aria-busy={!result}
      className="mappool-preview-shell"
      aria-live="polite"
    >
      {!result && (
        <div role="status" className="mappool-preview-skeleton-card">
          <span className="mappool-preview-skeleton-cover" aria-hidden="true" />
          <div className="mappool-preview-skeleton-body" aria-hidden="true">
            <span className="mappool-preview-skeleton-line is-title" />
            <span className="mappool-preview-skeleton-line is-sub" />
            <div className="mappool-preview-skeleton-chips">
              <span className="mappool-preview-skeleton-chip" />
              <span className="mappool-preview-skeleton-chip" />
              <span className="mappool-preview-skeleton-chip" />
            </div>
          </div>
          <span className="sr-only">
            {tr("Looking up beatmap ")}
            {id}…
          </span>
        </div>
      )}
      {result?.error && (
        <div className="mappool-preview-error">
          <p role="alert" className="notice error-text">
            {tr(result.error)}
          </p>
          <button
            type="button"
            className="secondary mappool-form-btn"
            onClick={triggerRefresh}
          >
            {tr("Retry beatmap lookup")}
          </button>
        </div>
      )}
      {result?.snapshot && (
        <CompactBeatmapPreviewCard
          snapshot={result.snapshot}
          onRefresh={triggerRefresh}
        />
      )}
    </div>
  );
}
