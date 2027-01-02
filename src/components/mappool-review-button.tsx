"use client";

import {
  type CSSProperties,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useAppTranslations } from "@/i18n/shared";
import {
  formatBeatmapDuration,
  formatBeatmapNumber,
} from "@/lib/mappool-model";
import { slotModInfo } from "@/lib/mod-colors";
import { reviewRatingVars } from "@/lib/beatmap-star-color";
import { mappoolReviewShareHref } from "@/lib/mappool-deep-link";
import { BeatmapCover } from "./beatmap-cover";
import { useBeatmapActionMenu } from "./beatmap-actions";
import { MappoolActionIcon } from "./mappool-action-icon";
import { SignedMessageBoard, type SignedMessage } from "./player-message-board";
import { useSlideOverMotion } from "./use-slide-over-motion";
import styles from "./mappool-review.module.css";

export type MappoolReviewViewer = { id?: number };

export type MappoolReviewMapItem = {
  endpoint: string;
  slot: string;
  title: string;
  difficulty: string;
  artist?: string | null;
  mapper?: string | null;
  beatmapId?: number | null;
  setId?: number | null;
  stars?: number | null;
  bpm?: number | null;
  durationSeconds?: number | null;
  maxCombo?: number | null;
  summary?: { average: number; count: number };
};

function reviewRatingSummary(
  summary: { average: number; count: number } | undefined,
  rows: SignedMessage[] | null,
) {
  const ratedRows =
    rows?.filter(
      (row): row is SignedMessage & { rating: number } =>
        typeof row.rating === "number" && row.rating >= 1 && row.rating <= 5,
    ) ?? [];
  const effective =
    ratedRows.length > 0
      ? {
          average:
            ratedRows.reduce((sum, row) => sum + row.rating, 0) /
            ratedRows.length,
          count: ratedRows.length,
        }
      : summary;
  return { ratedRows, effective };
}

/** Star fill opacity for a 0–5 review score; 20% opacity is the empty step. */
function reviewStarOpacity(value: number, index: number) {
  const clamped = Math.min(5, Math.max(0, value));
  const full = Math.floor(clamped);
  const fraction = clamped - full;
  if (index <= full) return 1;
  if (index === full + 1 && fraction > 0) return 0.2 + fraction * 0.8;
  return 0.2;
}

function formatReviewCount(count: number | undefined) {
  if (!count || count <= 0) return null;
  return count > 99 ? "99+" : String(count);
}

function ReviewSummaryCard({
  summary,
  rows,
}: {
  summary?: { average: number; count: number };
  rows: SignedMessage[] | null;
}) {
  const tr = useAppTranslations();
  const loading = rows === null;
  const { ratedRows, effective } = reviewRatingSummary(summary, rows);
  const average = effective?.average.toLocaleString(tr.locale, {
    maximumFractionDigits: 2,
  });
  const averageLabel =
    average === undefined
      ? tr("No ratings yet")
      : tr("Average rating: {score} out of 5", { score: average });
  const hasAverage = effective !== undefined && average !== undefined;
  const showAverageSkeleton = loading && !hasAverage;
  return (
    <div className="map-review-summary">
      <div className="map-review-summary-main">
        {showAverageSkeleton ? (
          <span
            className="map-review-skeleton-block map-review-average-skeleton"
            aria-hidden="true"
          />
        ) : (
          <strong
            className={`map-review-average${hasAverage ? "" : " map-review-average-empty"}`}
            style={
              hasAverage
                ? (reviewRatingVars(effective.average) as CSSProperties)
                : undefined
            }
          >
            <span className="sr-only">{averageLabel}</span>
            <span className="map-review-average-star" aria-hidden="true">
              {"★"}
            </span>
            <span aria-hidden="true">
              {hasAverage ? average : "0"} <small>{"/ 5"}</small>
            </span>
          </strong>
        )}
        <div className="map-review-summary-copy">
          <span aria-hidden={showAverageSkeleton ? true : undefined}>
            {tr("Average rating")}
          </span>
          {hasAverage ? (
            <span className="muted">
              {tr("{count, plural, one {# rating} other {# ratings}}", {
                count: effective.count,
              })}
            </span>
          ) : loading ? (
            <span
              className="map-review-skeleton-block map-review-count-skeleton"
              aria-hidden="true"
            />
          ) : (
            <span className="muted">{tr("No ratings yet")}</span>
          )}
        </div>
      </div>
      <div className="map-review-bars" aria-hidden="true">
        {[5, 4, 3, 2, 1].map((star, index) => {
          if (loading) {
            const skeletonWidth = [82, 64, 44, 27, 15][index];
            return (
              <div
                key={star}
                className="map-review-bar-row"
                style={reviewRatingVars(star) as CSSProperties}
              >
                <span>
                  {star}
                  {"★"}
                </span>
                <div className="map-review-bar-track">
                  <span
                    className="map-review-skeleton-block map-review-bar-fill-skeleton"
                    style={{ width: `${skeletonWidth}%` }}
                  />
                </div>
                <span className="map-review-skeleton-block map-review-bar-count-skeleton" />
              </div>
            );
          }
          const count = ratedRows.filter(
            (row) => Math.round(row.rating) === star,
          ).length;
          const pct =
            ratedRows.length > 0
              ? Math.round((count / ratedRows.length) * 100)
              : 0;
          return (
            <div
              key={star}
              className="map-review-bar-row"
              style={reviewRatingVars(star) as CSSProperties}
            >
              <span>
                {star}
                {"★"}
              </span>
              <div className="map-review-bar-track">
                <div
                  className="map-review-bar-fill"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span data-zero={count === 0 ? "true" : undefined}>{count}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Review content expanded beneath a beatmap card. */
export function MappoolReviewPanel({
  endpoint,
  title,
  slot,
  viewer,
  summary,
  shareHref,
  autoFocusComposer = false,
  onChange,
}: {
  endpoint: string;
  title: string;
  slot: string;
  viewer: MappoolReviewViewer;
  summary?: { average: number; count: number };
  shareHref?: string;
  autoFocusComposer?: boolean;
  onChange?: () => void;
}) {
  const [rows, setRows] = useState<SignedMessage[] | null>(null);
  const mod = slotModInfo(slot);
  return (
    <div
      className={`map-review-body map-review-inline ${styles.reviewBody} ${styles.reviewInline}`}
      style={
        {
          "--review-mod-bg": mod.bg,
          "--review-mod-ink": mod.color,
        } as CSSProperties
      }
    >
      <SignedMessageBoard
        key={endpoint}
        endpoint={endpoint}
        name={title}
        signedIn={viewer.id !== undefined}
        viewerId={viewer.id}
        showAll
        pinnedComposer
        splitLayout
        review
        autoFocusComposer={autoFocusComposer}
        shareHref={shareHref}
        headerSlot={<ReviewSummaryCard summary={summary} rows={rows} />}
        onMessagesChange={setRows}
        onChange={onChange}
      />
    </div>
  );
}

/** Trigger that opens the inline review panel beneath a beatmap card. */
export function MappoolReviewTrigger({
  slot,
  summary,
  expanded,
  controls,
  triggerId,
  onToggle,
}: {
  slot: string;
  summary?: { average: number; count: number };
  expanded: boolean;
  controls: string;
  triggerId: string;
  onToggle: () => void;
}) {
  const tr = useAppTranslations();
  const rating = summary?.average;
  const average = rating?.toLocaleString(tr.locale, {
    maximumFractionDigits: 2,
  });
  const averageLabel =
    average === undefined
      ? tr("No ratings yet")
      : tr("Average rating: {score} out of 5", { score: average });
  const countBadge = formatReviewCount(summary?.count);
  return (
    <>
      {rating !== undefined && (
        <span
          className={`map-card-review-rating ${styles.cardRating}`}
          title={averageLabel}
          style={reviewRatingVars(rating) as CSSProperties}
        >
          <span className="sr-only">{averageLabel}</span>
          <span className="map-card-review-rating-value" aria-hidden="true">
            {"★ "}
            {average}
            {" / 5"}
          </span>
          <span className="map-card-review-stars" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((star) => (
              <span
                key={star}
                style={{ opacity: reviewStarOpacity(rating, star) }}
              >
                {"★"}
              </span>
            ))}
          </span>
        </span>
      )}
      <button
        id={triggerId}
        className={`${expanded ? "primary" : "secondary"} mappool-icon-action mappool-review-trigger ${styles.reviewTrigger}`}
        type="button"
        aria-expanded={expanded}
        aria-controls={controls}
        aria-label={tr("Review map {value0}", { value0: slot })}
        title={tr("Map reviews")}
        onClick={onToggle}
      >
        <MappoolActionIcon kind="review" />
        {countBadge && (
          <span className="mappool-review-count-badge" aria-hidden="true">
            {countBadge}
          </span>
        )}
      </button>
    </>
  );
}

export function MappoolReviewButton({
  endpoint,
  slot,
  title,
  difficulty,
  artist,
  mapper,
  beatmapId,
  setId,
  stars,
  bpm,
  durationSeconds,
  maxCombo,
  viewer,
  summary,
  maps,
  portalHost,
  showAverage = false,
  autoOpen = false,
  slug,
}: {
  endpoint: string;
  slot: string;
  title: string;
  difficulty: string;
  artist?: string | null;
  mapper?: string | null;
  beatmapId?: number | null;
  setId?: number | null;
  stars?: number | null;
  bpm?: number | null;
  durationSeconds?: number | null;
  maxCombo?: number | null;
  viewer: MappoolReviewViewer;
  summary?: { average: number; count: number };
  maps?: MappoolReviewMapItem[];
  portalHost: RefObject<HTMLDivElement | null>;
  showAverage?: boolean;
  autoOpen?: boolean;
  slug: string;
}) {
  const tr = useAppTranslations();
  const menu = useBeatmapActionMenu();
  const router = useRouter();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [autoFocusComposer, setAutoFocusComposer] = useState(false);
  const [activeEndpoint, setActiveEndpoint] = useState(endpoint);
  const [loadedReviews, setLoadedReviews] = useState<{
    endpoint: string;
    rows: SignedMessage[];
  } | null>(null);
  const open = host !== null;
  const autoOpened = useRef(false);
  useEffect(() => {
    if (!autoOpen || autoOpened.current) return;
    autoOpened.current = true;
    setAutoFocusComposer(false);
    setActiveEndpoint(endpoint);
    setLoadedReviews(null);
    setHost(portalHost.current);
  }, [autoOpen, endpoint, portalHost]);

  const fallbackItem: MappoolReviewMapItem = {
    endpoint,
    slot,
    title,
    difficulty,
    artist,
    mapper,
    beatmapId,
    setId,
    stars,
    bpm,
    durationSeconds,
    maxCombo,
    summary,
  };
  const mapList = maps && maps.length > 0 ? maps : [fallbackItem];
  const activeIndex = mapList.findIndex(
    (item) => item.endpoint === activeEndpoint,
  );
  const active = activeIndex >= 0 ? mapList[activeIndex] : fallbackItem;
  const prevMap = activeIndex > 0 ? mapList[activeIndex - 1] : null;
  const nextMap =
    activeIndex >= 0 && activeIndex < mapList.length - 1
      ? mapList[activeIndex + 1]
      : null;

  const triggerAverage = summary?.average.toLocaleString(tr.locale, {
    maximumFractionDigits: 2,
  });
  const triggerAverageLabel =
    triggerAverage === undefined
      ? tr("No ratings yet")
      : tr("Average rating: {score} out of 5", { score: triggerAverage });

  const activeRows =
    loadedReviews?.endpoint === active.endpoint ? loadedReviews.rows : null;
  const { effective: effectiveSummary } = reviewRatingSummary(
    active.summary,
    activeRows,
  );
  const activeMod = slotModInfo(active.slot);
  const activeCount = activeRows
    ? activeRows.length
    : (effectiveSummary?.count ?? 0);

  const finishClose = useCallback(() => {
    if (dialog.current?.open) dialog.current.close();
    else setHost(null);
  }, []);

  useLayoutEffect(() => {
    if (host && dialog.current && !dialog.current.open)
      dialog.current.showModal();
  }, [host]);

  const requestClose = useSlideOverMotion(id, open, finishClose);

  const formattedDuration = formatBeatmapDuration(active.durationSeconds);
  const formattedStars = formatBeatmapNumber(active.stars, 2);
  const formattedBpm = formatBeatmapNumber(active.bpm, 0);
  const hasStats =
    formattedStars !== "—" ||
    formattedBpm !== "—" ||
    formattedDuration !== "—" ||
    active.maxCombo != null;

  const summarySlot = (
    <ReviewSummaryCard summary={active.summary} rows={activeRows} />
  );

  const triggerCountBadge = formatReviewCount(summary?.count);

  return (
    <>
      {!menu &&
        showAverage &&
        summary !== undefined &&
        triggerAverage !== undefined && (
          <span
            className={`map-card-review-rating ${styles.cardRating}`}
            title={triggerAverageLabel}
            style={reviewRatingVars(summary.average) as CSSProperties}
          >
            <span className="sr-only">{triggerAverageLabel}</span>
            <span aria-hidden="true">
              {"★ "}
              {triggerAverage}
              {" / 5"}
            </span>
          </span>
        )}
      <button
        ref={trigger}
        className={`secondary mappool-icon-action mappool-review-trigger ${styles.reviewTrigger}`}
        type="button"
        role={menu ? "menuitem" : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={tr("Review map {value0}", { value0: slot })}
        title={tr("Map reviews")}
        onClick={(event) => {
          if (menu) {
            menu.closeMenu();
          } else {
            // Touch activation may leave focus on the details header. Give the
            // native dialog a return target without scrolling the map details.
            event.currentTarget.focus({ preventScroll: true });
          }
          setAutoFocusComposer(true);
          setActiveEndpoint(endpoint);
          setLoadedReviews(null);
          setHost(portalHost.current);
        }}
      >
        <MappoolActionIcon kind="review" />
        {menu && triggerCountBadge && (
          <span className="mappool-review-count-badge" aria-hidden="true">
            {triggerCountBadge}
          </span>
        )}
      </button>
      {menu && summary !== undefined && triggerAverage !== undefined && (
        <span
          className="beatmap-menu-rating"
          title={triggerAverageLabel}
          style={reviewRatingVars(summary.average) as CSSProperties}
        >
          <span className="sr-only">{triggerAverageLabel}</span>
          <span aria-hidden="true">
            {"★ "}
            {triggerAverage}
          </span>
        </span>
      )}
      {host &&
        createPortal(
          <dialog
            ref={dialog}
            id={id}
            className={`map-review-dialog ${styles.reviewDialog}`}
            style={
              {
                "--review-mod-bg": activeMod.bg,
                "--review-mod-ink": activeMod.color,
              } as CSSProperties
            }
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-map`}
            onClick={(event) => {
              if (event.target === dialog.current) requestClose();
            }}
            onCancel={(event) => {
              event.preventDefault();
              event.stopPropagation();
              requestClose();
            }}
            onClose={() => {
              setHost(null);
              setAutoFocusComposer(false);
              if (menu) menu.returnFocus();
              else trigger.current?.focus({ preventScroll: true });
            }}
          >
            <div className="map-review-shell">
              <header className="map-review-header">
                <div className="map-review-top-row">
                  <div className="map-review-heading-wrap">
                    <span className="map-review-kicker">
                      {tr("Review map {value0}", { value0: active.slot })}
                    </span>
                    <span className="map-review-count-pill" aria-hidden="true">
                      {activeCount}
                    </span>
                  </div>
                  <div className="map-review-nav">
                    {mapList.length > 1 && (
                      <div className="map-review-step-group">
                        <button
                          type="button"
                          className="secondary map-review-nav-btn"
                          aria-label={tr("Previous map")}
                          title={tr("Previous map")}
                          disabled={!prevMap}
                          onClick={() => {
                            if (!prevMap) return;
                            setAutoFocusComposer(false);
                            setActiveEndpoint(prevMap.endpoint);
                            setLoadedReviews(null);
                          }}
                        >
                          {"↑"}
                        </button>
                        <button
                          type="button"
                          className="secondary map-review-nav-btn"
                          aria-label={tr("Next map")}
                          title={tr("Next map")}
                          disabled={!nextMap}
                          onClick={() => {
                            if (!nextMap) return;
                            setAutoFocusComposer(false);
                            setActiveEndpoint(nextMap.endpoint);
                            setLoadedReviews(null);
                          }}
                        >
                          {"↓"}
                        </button>
                      </div>
                    )}
                    <button
                      className="secondary map-review-close"
                      type="button"
                      aria-label={tr("Close")}
                      onClick={requestClose}
                    >
                      {"×"}
                    </button>
                  </div>
                </div>
                <div className="map-review-hero">
                  <div className="map-review-thumb" aria-hidden="true">
                    {active.setId ? (
                      <BeatmapCover setId={active.setId} compact />
                    ) : (
                      <span className="map-review-thumb-fallback">
                        {active.slot}
                      </span>
                    )}
                  </div>
                  <div className="map-review-title-stack">
                    <div className="map-review-title-row">
                      <span
                        className="map-review-slot-badge"
                        aria-hidden="true"
                      >
                        {active.slot}
                      </span>
                      <h2 id={`${id}-title`} title={active.title}>
                        {active.title}
                      </h2>
                    </div>
                    <p
                      id={`${id}-map`}
                      className="map-review-hero-diff"
                      title={active.difficulty}
                    >
                      {active.difficulty}
                      {active.mapper ? ` · ${active.mapper}` : ""}
                      {active.beatmapId ? ` · BID ${active.beatmapId}` : ""}
                    </p>
                    {hasStats && (
                      <div className="map-review-stats-strip">
                        {formattedStars !== "—" && (
                          <span className="map-review-stat-chip is-star">
                            {formattedStars}
                            {" ★"}
                          </span>
                        )}
                        {formattedBpm !== "—" && (
                          <span className="map-review-stat-chip">
                            {formattedBpm}
                            {" BPM"}
                          </span>
                        )}
                        {formattedDuration !== "—" && (
                          <span className="map-review-stat-chip">
                            {formattedDuration}
                          </span>
                        )}
                        {active.maxCombo != null && (
                          <span className="map-review-stat-chip">
                            {active.maxCombo.toLocaleString(tr.locale)}
                            {"×"}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </header>
              <div className={`map-review-body ${styles.reviewBody}`}>
                <SignedMessageBoard
                  key={active.endpoint}
                  endpoint={active.endpoint}
                  name={active.title}
                  signedIn={viewer.id !== undefined}
                  viewerId={viewer.id}
                  showAll
                  pinnedComposer
                  review
                  autoFocusComposer={autoFocusComposer}
                  shareHref={mappoolReviewShareHref(slug, active)}
                  headerSlot={summarySlot}
                  onMessagesChange={(rows) =>
                    setLoadedReviews({ endpoint: active.endpoint, rows })
                  }
                  onChange={router.refresh}
                />
              </div>
            </div>
          </dialog>,
          host,
        )}
    </>
  );
}
