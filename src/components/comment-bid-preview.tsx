"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { parseCommentBidRefs } from "@/lib/comment-bid-refs";
import {
  formatBeatmapDuration,
  formatBeatmapNumber,
  type BeatmapMetadata,
} from "@/lib/mappool-model";
import { beatmapCoverSources } from "@/lib/beatmap-artwork";
import { cachedImageUrl } from "@/lib/osu-image-urls";
import { useBeatmapIdClipboard } from "./use-copy-feedback";
import styles from "./mappool-workbench.module.css";

export type BidPreviewContext =
  | {
      kind: "workbench";
      candidateId: string;
      category: string;
      roundNames: string[];
    }
  | {
      kind: "official";
      slotLabel: string;
    }
  | {
      kind: "external";
    };

export type BidPreviewData = {
  beatmapId: number;
  metadata: BeatmapMetadata;
  context: BidPreviewContext;
};

export type BidPreviewState =
  | { status: "loading"; beatmapId: number }
  | { status: "ready"; data: BidPreviewData }
  | { status: "error"; beatmapId: number; message: string };

export type SlotBackupPopoverAction = {
  slotLabel: string;
  isEmptySlot?: boolean;
  writable: boolean;
  alreadyInBackup: boolean;
  busy: boolean;
  status: "idle" | "added" | "duplicate" | "error";
  errorMessage?: string;
  backupCount: number;
  onAdd: (beatmapId: number) => void;
  onViewBackups?: () => void;
};

export function CommentBodyWithBids({
  body,
  onSelectBid,
  backupBeatmapIds,
}: {
  body: string;
  onSelectBid: (beatmapId: number, anchor: HTMLButtonElement) => void;
  backupBeatmapIds?: ReadonlySet<number>;
}) {
  const tr = useAppTranslations();
  const segments = parseCommentBidRefs(body);
  return (
    <p className={styles.commentBody}>
      {segments.map((segment, index) =>
        segment.type === "text" ? (
          <span key={index}>{segment.value}</span>
        ) : (
          <button
            key={`${segment.beatmapId}-${index}`}
            type="button"
            className={`secondary ${styles.bidRef}`}
            aria-haspopup="dialog"
            title={tr("Preview beatmap #{id}", { id: segment.beatmapId })}
            onClick={(event) => {
              event.stopPropagation();
              onSelectBid(segment.beatmapId, event.currentTarget);
            }}
          >
            {segment.raw}
            {backupBeatmapIds?.has(segment.beatmapId) && (
              <span
                className={styles.bidRefDot}
                aria-hidden="true"
                title={tr("In backups")}
              />
            )}
          </button>
        ),
      )}
    </p>
  );
}

export function BidPreviewPopover({
  anchor,
  state,
  writable,
  slotBackupAction,
  onClose,
  onJumpToCandidate,
  onFillImporter,
}: {
  anchor: HTMLElement | null;
  state: BidPreviewState | null;
  writable: boolean;
  slotBackupAction?: SlotBackupPopoverAction | null;
  onClose: () => void;
  onJumpToCandidate?: (candidateId: string) => void;
  onFillImporter?: (beatmapId: number) => void;
}) {
  const tr = useAppTranslations();
  const popoverRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const { copiedId, copyId } = useBeatmapIdClipboard(1200);

  const beatmapId =
    state?.status === "ready" ? state.data.beatmapId : state?.beatmapId;
  const copied = copiedId === beatmapId;

  useLayoutEffect(() => {
    if (!anchor || !state) return;
    function position() {
      const panel = popoverRef.current;
      if (!panel || !anchor) return;
      const rect = anchor.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(352, vw - 24);
      panel.style.width = `${width}px`;
      const left = Math.max(12, Math.min(rect.left, vw - width - 12));
      panel.style.left = `${left}px`;
      const height = panel.offsetHeight || 280;
      const below = vh - rect.bottom - 12;
      const above = rect.top - 12;
      const opensBelow = below >= height || below >= above;
      const top = opensBelow
        ? Math.min(rect.bottom + 8, Math.max(12, vh - height - 12))
        : Math.max(12, rect.top - height - 8);
      panel.style.top = `${top}px`;
    }
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [anchor, state]);

  useEffect(() => {
    if (!state) return;
    closeRef.current?.focus({ preventScroll: true });
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        anchor?.focus({ preventScroll: true });
      }
    }
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (anchor?.contains(target)) return;
      onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [anchor, onClose, state]);

  if (!anchor || !state || !beatmapId) return null;

  const rawCover =
    state.status === "ready"
      ? beatmapCoverSources({ setId: state.data.metadata.setId })[0]
      : null;
  const coverUrl = rawCover ? cachedImageUrl(rawCover) : null;

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={tr("Beatmap preview #{id}", { id: beatmapId })}
      className={styles.bidPopover}
    >
      {state.status === "loading" && (
        <div className={styles.bidPopoverState}>
          <div className={styles.bidPopoverHeaderPlain}>
            <strong>#{beatmapId}</strong>
            <button
              ref={closeRef}
              type="button"
              className={`secondary ${styles.popoverCloseBtn}`}
              aria-label={tr("Close")}
              onClick={onClose}
            >
              ×
            </button>
          </div>
          <div
            className={styles.bidPopoverSkeleton}
            role="status"
            aria-label={tr("Looking up beatmap #{id}…", { id: beatmapId })}
          >
            <span className="sr-only">
              {tr("Looking up beatmap #{id}…", { id: beatmapId })}
            </span>
            <span
              className={`${styles.bidSkel} ${styles.bidSkelCover}`}
              aria-hidden="true"
            />
            <div className={styles.bidSkelBody} aria-hidden="true">
              <span className={`${styles.bidSkel} ${styles.bidSkelTitle}`} />
              <span className={`${styles.bidSkel} ${styles.bidSkelSub}`} />
              <div className={styles.bidSkelChips}>
                <span className={`${styles.bidSkel} ${styles.bidSkelChip}`} />
                <span className={`${styles.bidSkel} ${styles.bidSkelChip}`} />
                <span className={`${styles.bidSkel} ${styles.bidSkelChip}`} />
              </div>
            </div>
          </div>
        </div>
      )}

      {state.status === "error" && (
        <div className={styles.bidPopoverState}>
          <div className={styles.bidPopoverHeaderPlain}>
            <strong>#{beatmapId}</strong>
            <button
              ref={closeRef}
              type="button"
              className={`secondary ${styles.popoverCloseBtn}`}
              aria-label={tr("Close")}
              onClick={onClose}
            >
              ×
            </button>
          </div>
          <p className={`small ${styles.bidPopoverError}`} role="alert">
            {state.message}
          </p>
          <div className={styles.bidPopoverActions}>
            <a
              className="button secondary"
              href={`https://osu.ppy.sh/beatmaps/${beatmapId}`}
              target="_blank"
              rel="noreferrer"
            >
              {tr("Open on osu!")} ↗
            </a>
            <button
              type="button"
              className="secondary"
              onClick={() => void copyId(beatmapId)}
            >
              {copied ? tr("Copied") : tr("Copy BID")}
            </button>
          </div>
        </div>
      )}

      {state.status === "ready" && (
        <>
          <div
            className={styles.bidPopoverBanner}
            style={
              coverUrl
                ? {
                    backgroundImage: `linear-gradient(180deg, rgba(10, 12, 22, 0.42), rgba(10, 12, 22, 0.86)), url("${coverUrl}")`,
                  }
                : undefined
            }
          >
            <div className={styles.bidPopoverBannerTop}>
              <span className={styles.bidPopoverTag}>
                {state.data.metadata.status
                  ? `${state.data.metadata.status} · #${beatmapId}`
                  : `#${beatmapId}`}
              </span>
              <button
                ref={closeRef}
                type="button"
                className={styles.popoverCloseBtn}
                aria-label={tr("Close")}
                onClick={onClose}
              >
                ×
              </button>
            </div>
            {state.data.metadata.mapper && (
              <span className={styles.bidPopoverMapper}>
                {tr("Mapper")}: {state.data.metadata.mapper}
              </span>
            )}
          </div>

          <div className={styles.bidPopoverBody}>
            <div>
              <h4 className={styles.bidPopoverTitle}>
                {state.data.metadata.title ?? `BID ${beatmapId}`}
              </h4>
              <p className={`small muted ${styles.bidPopoverSub}`}>
                {[
                  state.data.metadata.artist,
                  state.data.metadata.difficulty
                    ? `[${state.data.metadata.difficulty}]`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>

            <dl className={styles.bidPopoverStats}>
              <div>
                <dt>{tr("★ base")}</dt>
                <dd>{formatBeatmapNumber(state.data.metadata.stars, 2)} ★</dd>
              </div>
              <div>
                <dt>{tr("BPM")}</dt>
                <dd>{formatBeatmapNumber(state.data.metadata.bpm)}</dd>
              </div>
              <div>
                <dt>{tr("Length")}</dt>
                <dd>{formatBeatmapDuration(state.data.metadata.duration)}</dd>
              </div>
            </dl>

            <div className={styles.bidPopoverQuad}>
              <span>
                {tr("CS")}{" "}
                <strong>{formatBeatmapNumber(state.data.metadata.cs)}</strong>
              </span>
              <span>
                {tr("AR")}{" "}
                <strong>{formatBeatmapNumber(state.data.metadata.ar)}</strong>
              </span>
              <span>
                {tr("OD")}{" "}
                <strong>{formatBeatmapNumber(state.data.metadata.od)}</strong>
              </span>
              <span>
                {tr("HP")}{" "}
                <strong>{formatBeatmapNumber(state.data.metadata.hp)}</strong>
              </span>
            </div>

            {state.data.context.kind === "workbench" ? (
              <div className={styles.bidContextBar} data-kind="workbench">
                <span>
                  {tr("In workbench · {category}", {
                    category:
                      state.data.context.category === "unassigned"
                        ? tr("Unassigned")
                        : state.data.context.category,
                  })}
                  {state.data.context.roundNames.length > 0 &&
                    ` (${state.data.context.roundNames.join(", ")})`}
                </span>
                {onJumpToCandidate && (
                  <button
                    type="button"
                    className={`secondary ${styles.bidContextBtn}`}
                    onClick={() => {
                      const targetId =
                        state.data.context.kind === "workbench"
                          ? state.data.context.candidateId
                          : null;
                      if (targetId) onJumpToCandidate(targetId);
                    }}
                  >
                    {tr("Jump to map")}
                  </button>
                )}
              </div>
            ) : state.data.context.kind === "official" ? (
              <div className={styles.bidContextBar} data-kind="workbench">
                <span>
                  {tr("In official pool · {slot}", {
                    slot: state.data.context.slotLabel,
                  })}
                </span>
              </div>
            ) : (
              <div className={styles.bidContextBar} data-kind="external">
                <span>{tr("External beatmap")}</span>
                {writable && onFillImporter && (
                  <button
                    type="button"
                    className={`secondary ${styles.bidContextBtn}`}
                    onClick={() => onFillImporter(beatmapId)}
                  >
                    {tr("Fill importer")}
                  </button>
                )}
              </div>
            )}

            {slotBackupAction && (
              <div
                className={styles.bidBackupBox}
                data-status={
                  !slotBackupAction.writable
                    ? "readonly"
                    : slotBackupAction.status === "added"
                      ? "added"
                      : slotBackupAction.status === "error"
                        ? "error"
                        : slotBackupAction.status === "duplicate" ||
                            slotBackupAction.alreadyInBackup
                          ? "duplicate"
                          : "ready"
                }
              >
                <div className={styles.bidBackupTargetRow}>
                  <span>
                    {!slotBackupAction.writable
                      ? slotBackupAction.isEmptySlot
                        ? tr("Target slot: {slot} (pending)", {
                            slot: slotBackupAction.slotLabel,
                          })
                        : tr("Target slot: {slot}", {
                            slot: slotBackupAction.slotLabel,
                          })
                      : slotBackupAction.status === "added"
                        ? tr("Added to {slot} backups", {
                            slot: slotBackupAction.slotLabel,
                          })
                        : slotBackupAction.status === "duplicate" ||
                            slotBackupAction.alreadyInBackup
                          ? tr("Already in {slot} backups", {
                              slot: slotBackupAction.slotLabel,
                            })
                          : slotBackupAction.isEmptySlot
                            ? tr("Target slot: {slot} (pending)", {
                                slot: slotBackupAction.slotLabel,
                              })
                            : tr("Target slot: {slot}", {
                                slot: slotBackupAction.slotLabel,
                              })}
                  </span>
                </div>
                {!slotBackupAction.writable ? (
                  <p className={styles.bidBackupHint}>
                    {tr(
                      "Read-only access. You need mappool write permission to update slot backups.",
                    )}
                  </p>
                ) : slotBackupAction.status === "error" &&
                  slotBackupAction.errorMessage ? (
                  <p className={styles.bidBackupHint} role="alert">
                    {tr(slotBackupAction.errorMessage)}
                  </p>
                ) : slotBackupAction.status === "duplicate" ||
                  slotBackupAction.alreadyInBackup ? (
                  <p className={styles.bidBackupHint} role="status">
                    {tr("BID #{id} is already in {slot} backups.", {
                      id: beatmapId,
                      slot: slotBackupAction.slotLabel,
                    })}
                  </p>
                ) : (
                  <p className={styles.bidBackupHint}>
                    {tr(
                      "Stored separately from the official map. Adding a backup will not replace or publish this slot.",
                    )}
                  </p>
                )}
                <div className={styles.bidBackupActions}>
                  {slotBackupAction.writable &&
                    slotBackupAction.status !== "added" &&
                    slotBackupAction.status !== "duplicate" &&
                    !slotBackupAction.alreadyInBackup && (
                      <button
                        type="button"
                        className="primary"
                        disabled={slotBackupAction.busy}
                        onClick={() => slotBackupAction.onAdd(beatmapId)}
                      >
                        {slotBackupAction.busy
                          ? tr("Working…")
                          : tr("Add to {slot} backups", {
                              slot: slotBackupAction.slotLabel,
                            })}
                      </button>
                    )}
                  {slotBackupAction.onViewBackups &&
                    (slotBackupAction.status === "added" ||
                      slotBackupAction.status === "duplicate" ||
                      slotBackupAction.alreadyInBackup) && (
                      <button
                        type="button"
                        className={
                          slotBackupAction.status === "added"
                            ? "primary"
                            : "secondary"
                        }
                        onClick={slotBackupAction.onViewBackups}
                      >
                        {tr("View {slot} backups ({count})", {
                          slot: slotBackupAction.slotLabel,
                          count: slotBackupAction.backupCount,
                        })}
                      </button>
                    )}
                </div>
              </div>
            )}

            <div className={styles.bidPopoverActions}>
              <a
                className="button primary"
                href={`https://osu.ppy.sh/beatmaps/${beatmapId}`}
                target="_blank"
                rel="noreferrer"
              >
                {tr("Open on osu!")} ↗
              </a>
              <button
                type="button"
                className="secondary"
                onClick={() => void copyId(beatmapId)}
              >
                {copied ? tr("Copied") : tr("Copy BID")}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
