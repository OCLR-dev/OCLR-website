"use client";
import { cachedImageUrl } from "@/lib/osu-image-urls";

import type { CSSProperties, ReactNode } from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  beatmapCoverSources,
  isArchiveBeatmapCover,
} from "@/lib/beatmap-artwork";
import { beatmapActionLinks } from "@/lib/beatmap-links";
import { useCopyFeedback } from "./use-copy-feedback";
import { starColor, starInk } from "@/lib/beatmap-star-color";
import { modColors, slotModInfo } from "@/lib/mod-colors";
import {
  beatmapModeNames,
  formatBeatmapDuration,
  formatBeatmapNumber,
} from "@/lib/mappool-model";
import { BeatmapActions } from "./beatmap-actions";
import { ArchiveBeatmapCoverImage, BeatmapCover } from "./beatmap-cover";
import styles from "./map-card-band.module.css";

/**
 * Wide beatmap card: mod-coloured rail, flush cover, then title, credits and
 * a compact stats row. Shared by live pools, the historical archive and the
 * private selection workbench to keep their beatmap hierarchy consistent.
 */
export function MapCardBand({
  as: Tag = "article",
  className,
  id,
  dataCategory,
  slot,
  title,
  searchTitle = title,
  artist,
  difficulty,
  mapper,
  beatmapId,
  setId,
  coverPath,
  backgroundSetId,
  downloadMirror,
  originalBeatmapId,
  originalSetId,
  beatmapMissing,
  preferOriginal,
  stars,
  starChange,
  bpm,
  durationSeconds,
  cs,
  ar,
  od,
  mode,
  headingLevel = 3,
  openLabel,
  onOpen,
  openHref,
  showMode = true,
  showStats = true,
  variant = "band",
  chips,
  note,
  footer,
  side,
  sidePlacement = "panel",
  slotControl,
  actions,
  bottomAction,
  actionContext,
}: {
  as?: "article" | "li";
  className?: string;
  id: string;
  dataCategory: string;
  slot: string;
  title: string;
  searchTitle?: string | null;
  artist?: string | null;
  difficulty?: string | null;
  mapper?: string | null;
  beatmapId?: number | null;
  setId?: number | null;
  coverPath?: string;
  backgroundSetId?: number | null;
  downloadMirror?: string | null;
  originalBeatmapId?: number | null;
  originalSetId?: number | null;
  beatmapMissing?: boolean;
  preferOriginal?: boolean;
  stars?: number | null;
  starChange?: "increased" | "decreased";
  bpm?: number | null;
  durationSeconds?: number | null;
  cs?: number | null;
  ar?: number | null;
  od?: number | null;
  hp?: number | null;
  mode?: keyof typeof beatmapModeNames;
  headingLevel?: 2 | 3 | 4 | 5;
  openLabel: string;
  showMode?: boolean;
  /** Saved match records may contain identity without difficulty statistics. */
  showStats?: boolean;
  variant?: "band" | "workbench";
  chips?: ReactNode;
  note?: ReactNode;
  footer?: ReactNode;
  side?: ReactNode;
  sidePlacement?: "panel" | "values" | "artist";
  slotControl?: ReactNode;
  actions?: ReactNode;
  bottomAction?: ReactNode;
  actionContext?: ReactNode;
} & (
  | { onOpen: () => void; openHref?: never }
  | { onOpen?: never; openHref: string }
  | { onOpen?: never; openHref?: never }
)) {
  const tr = useAppTranslations();
  const Heading = `h${headingLevel}` as "h3";
  const titleLinks = beatmapActionLinks({
    beatmapId,
    setId,
    originalBeatmapId,
    originalSetId,
    beatmapMissing,
    preferOriginal,
  });
  const titleHref = openHref ?? (!onOpen ? titleLinks.web : null);
  const art = beatmapCoverSources({
    setId,
    coverPath,
    backgroundSetId,
    fallbackSetId: originalSetId,
  })[0];
  const archiveArt = art && isArchiveBeatmapCover(art) ? art : null;
  const rawSlotMod = slotModInfo(slot);
  const slotMod =
    rawSlotMod.bg === modColors.DEFAULT.bg && dataCategory
      ? slotModInfo(dataCategory)
      : rawSlotMod;
  const { copyState, copyText } = useCopyFeedback({ keepFailure: true });

  const identity = (
    <div className="map-card-cover">
      {variant === "band" && (
        <BeatmapCover
          setId={setId}
          coverPath={coverPath}
          backgroundSetId={backgroundSetId}
          fallbackSetId={originalSetId}
          variant="card"
          preview
        />
      )}
      <span
        className="map-slot-badge"
        style={{
          background: slotMod.bg,
          color: "#ffffff",
          padding: slotControl ? 0 : undefined,
        }}
      >
        {slotControl ?? slot}
      </span>
      {beatmapId ? (
        <button
          type="button"
          className={[
            "map-card-id",
            copyState === "copied" ? "map-card-id--copied" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          title={
            copyState === "failed"
              ? tr("Could not copy the beatmap ID.")
              : tr("Copy beatmap ID")
          }
          aria-label={`${tr("Copy beatmap ID")}: ${beatmapId}`}
          onClick={(event) => {
            event.stopPropagation();
            if (beatmapId) void copyText(String(beatmapId));
          }}
        >
          <span className="map-card-id-value">{beatmapId}</span>
          {copyState === "copied" ? (
            <svg
              className="map-card-id-icon"
              viewBox="0 0 24 24"
              width="12"
              height="12"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              focusable="false"
            >
              <path d="M4 12.5 9.5 18 20 6.5" />
            </svg>
          ) : copyState === "failed" ? (
            <span className="map-card-id-error">
              {tr("Could not copy the beatmap ID.")}
            </span>
          ) : (
            <svg
              className="map-card-id-icon"
              viewBox="0 0 24 24"
              width="12"
              height="12"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              focusable="false"
            >
              <rect x="9" y="9" width="12" height="12" rx="2.5" />
              <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
            </svg>
          )}
        </button>
      ) : null}
      <span className="sr-only" role="status">
        {copyState === "copied"
          ? tr("Beatmap ID copied.")
          : copyState === "failed"
            ? tr("Could not copy the beatmap ID.")
            : ""}
      </span>
    </div>
  );
  const parameters = (
    <>
      <span>
        {formatBeatmapNumber(bpm)} {tr("BPM")}
      </span>
      <span>{formatBeatmapDuration(durationSeconds)}</span>
      <span>
        {tr("CS")} {formatBeatmapNumber(cs, 1)}
      </span>
      <span>
        {tr("AR")} {formatBeatmapNumber(ar, 1)}
      </span>
      <span>
        {tr("OD")} {formatBeatmapNumber(od, 1)}
      </span>
      {chips}
    </>
  );
  const beatmapActions = (
    <BeatmapActions
      extra={actions}
      compact
      showWeb={false}
      beatmapId={beatmapId}
      setId={setId}
      searchTitle={searchTitle}
      downloadMirror={downloadMirror}
      originalBeatmapId={originalBeatmapId}
      originalSetId={originalSetId}
      beatmapMissing={beatmapMissing}
      preferOriginal={preferOriginal}
      name={slot}
    />
  );
  return (
    <Tag
      className={[
        "map-browse-card",
        "map-browse-card--band",
        styles.bandCard,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      id={id}
      data-category={dataCategory}
      style={
        {
          "--map-star": slotMod.bg,
          "--map-star-ink": "#ffffff",
        } as CSSProperties
      }
    >
      <div
        className="map-card-art"
        aria-hidden="true"
        style={
          art && !archiveArt
            ? { backgroundImage: `url("${cachedImageUrl(art)}")` }
            : undefined
        }
      >
        {archiveArt && (
          <ArchiveBeatmapCoverImage
            src={archiveArt}
            style={{
              display: "block",
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
        )}
      </div>
      {variant === "band" ? identity : null}
      <div className="map-card-copy">
        <div className={`map-card-title-row ${styles.titleRow}`}>
          {variant === "workbench" ? identity : null}
          <Heading>
            {titleHref ? (
              <a
                className="map-open-button"
                href={titleHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={
                  openHref
                    ? openLabel
                    : `${tr(titleLinks.useOriginal ? "Open original map on osu!" : "Open on osu!")} · ${slot}: ${title}`
                }
              >
                <span className="map-card-title">{title}</span>
              </a>
            ) : onOpen ? (
              <button
                className="map-open-button"
                type="button"
                aria-label={openLabel}
                onClick={onOpen}
              >
                <span className="map-card-title">{title}</span>
              </button>
            ) : (
              <span className="map-card-title">{title}</span>
            )}
          </Heading>
        </div>
        <p className="map-card-meta map-card-meta--artist">
          <span className="map-card-artist">{artist ?? "—"}</span>
          {side && sidePlacement === "artist" ? (
            <span className="map-card-side">{side}</span>
          ) : null}
        </p>
        <div className="map-card-footer">
          <div className="map-card-stats-row">
            <p className="map-card-meta map-card-meta--stats">
              {showStats && (
                <span
                  className="map-card-star"
                  style={
                    {
                      "--map-star":
                        starChange === "increased"
                          ? "#9e1f44"
                          : starChange === "decreased"
                            ? "#145e46"
                            : starColor(stars),
                      "--map-star-ink": starChange ? "#ffffff" : starInk(stars),
                    } as CSSProperties
                  }
                >
                  {formatBeatmapNumber(stars)} ★
                </span>
              )}
              <span className="map-card-difficulty">[{difficulty ?? "—"}]</span>
              {mapper ? (
                <span className="map-card-mapper">({mapper})</span>
              ) : null}
            </p>
            {note ? (
              <div className="map-card-note">
                <button
                  type="button"
                  className="map-card-note-trigger"
                  aria-label={tr("Explanation")}
                  aria-describedby={`${id}-note`}
                >
                  <svg
                    className="map-card-note-icon"
                    viewBox="0 0 16 16"
                    width="18"
                    height="18"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <circle
                      cx="8"
                      cy="8"
                      r="6.4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.2"
                    />
                    <circle cx="8" cy="4.9" r="0.95" fill="currentColor" />
                    <path
                      d="M8 7.1v4.2"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.2"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
                <div
                  className="map-card-note-panel"
                  id={`${id}-note`}
                  role="note"
                >
                  {note}
                </div>
              </div>
            ) : null}
          </div>
          {showStats && (
            <div className="map-card-values">
              {variant === "workbench" ? (
                <div className="map-card-parameters">{parameters}</div>
              ) : (
                parameters
              )}
              {side && sidePlacement === "values" ? (
                <div className="map-card-side">{side}</div>
              ) : null}
            </div>
          )}
        </div>
        {showMode && !bottomAction && (
          <span className="map-card-mode">
            {beatmapModeNames[mode ?? "osu"]}
          </span>
        )}
        {variant === "band" ? beatmapActions : null}
        {bottomAction && (
          <div className="map-card-end">
            {showMode && (
              <span className="map-card-mode">
                {beatmapModeNames[mode ?? "osu"]}
              </span>
            )}
            {bottomAction}
          </div>
        )}
      </div>
      {side && sidePlacement === "panel" ? (
        <div className="map-card-side">{side}</div>
      ) : null}
      {footer || variant === "workbench" ? (
        <div className="map-card-extension">
          {variant === "workbench" && (
            <div className="map-card-action-row">
              {actionContext}
              {beatmapActions}
            </div>
          )}
          {footer}
        </div>
      ) : null}
    </Tag>
  );
}
