"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { baseDifficulty, displayDifficulty } from "@/lib/difficulty-display";
import {
  formatBeatmapDuration,
  formatBeatmapNumber,
  parseBackupBeatmapId,
  slotDiscussionKey,
  slotLabel,
  type BeatmapMetadata,
  type BeatmapSnapshot,
  type DifficultyConfiguration,
  type MappoolCategory,
} from "@/lib/mappool-model";
import type { MappoolWorkspace } from "@/lib/mappool-reads";
import {
  candidateFreeMods,
  commentLength,
  commentLimit,
} from "@/lib/mappool-workbench-model";
import type {
  CandidateComments,
  SelectionWorkspace,
} from "@/lib/mappool-workbench-reads";
import type { CandidatePreview } from "@/lib/mappool-write-contracts";
import { BeatmapCover } from "./beatmap-cover";
import {
  BidPreviewPopover,
  type BidPreviewState,
  type SlotBackupPopoverAction,
} from "./comment-bid-preview";
import { DiscussionDrawer, Stamp, request } from "./mappool-discussion-panel";
import { useBeatmapIdClipboard } from "./use-copy-feedback";
import styles from "./mappool-workbench.module.css";

type Pool = MappoolWorkspace["pools"][number];
type Entry = MappoolWorkspace["entries"][number];

export type DiscussionTab = "slot" | "backup" | "map";

export type DraftDiscussionRecentComment = {
  id: string;
  authorId: number;
  authorName: string;
  body: string;
  createdAt: Date | string;
};

export type DraftDiscussionAccess = {
  viewerId: number;
  writable: boolean;
  counts: Record<number, number>;
  recent?: Record<number, DraftDiscussionRecentComment[]>;
};

export type SlotDiscussionAccess = {
  viewerId: number;
  writable: boolean;
  counts: Record<string, number>;
  recent?: Record<string, DraftDiscussionRecentComment[]>;
};

export type SlotBackupAccess = {
  writable: boolean;
  beatmapIds: Record<string, number[]>;
};

export type SlotBackupItem = {
  id: string;
  beatmapId: number;
  metadata: BeatmapMetadata;
  metadataFetchedAt: string | Date;
  addedById: number;
  addedByName: string;
  createdAt: string | Date;
};

type SlotBackupMutationResult = {
  added: number;
  skipped: number;
  backups: SlotBackupItem[];
};

export function slotBackupDifficulty(
  beatmapId: number,
  category: MappoolCategory,
  metadata: BeatmapMetadata,
) {
  const singleMod: DifficultyConfiguration | null =
    category === "HD" || category === "HR" || category === "DT"
      ? category
      : null;
  const matchingAttributes =
    singleMod && metadata.attributes?.configuration === singleMod
      ? metadata.attributes
      : undefined;
  const input = {
    beatmapId,
    category,
    base: baseDifficulty(metadata),
    ruleset: metadata.mode,
    checksum: metadata.checksum,
    attributes: matchingAttributes,
    snapshot: metadata.difficultySnapshot,
  };
  if (category === "FM") {
    return {
      primary: displayDifficulty(input, { adjusted: false, fm: "" }),
      freeModVariants: candidateFreeMods.map((fm) =>
        displayDifficulty(input, { adjusted: true, fm }),
      ),
    };
  }
  return {
    primary: displayDifficulty(input, {
      adjusted: singleMod !== null,
      fm: "",
    }),
    freeModVariants: null,
  };
}

function parseDirectBackupInputs(raw: string): {
  empty: boolean;
  tokens: { raw: string; beatmapId: number }[];
  invalid: string[];
} {
  const trimmed = raw.trim();
  if (!trimmed) return { empty: true, tokens: [], invalid: [] };
  const parts = trimmed.split(/[\s,，;；]+/).filter(Boolean);
  const tokens: { raw: string; beatmapId: number }[] = [];
  const seen = new Set<number>();
  const invalid: string[] = [];
  for (const part of parts) {
    const id = parseBackupBeatmapId(part);
    if (!id) {
      invalid.push(part);
    } else if (!seen.has(id)) {
      seen.add(id);
      tokens.push({ raw: part, beatmapId: id });
    }
  }
  return { empty: false, tokens, invalid };
}

export function DraftMappoolDiscussion({
  id,
  slug,
  pool,
  entry,
  slot,
  entries,
  activeTab,
  onTabChange,
  slotAccess,
  mapAccess,
  backupAccess,
  backupBeatmapIds,
  slotDraft,
  mapDraft,
  slotCount,
  mapCount,
  focusComposerTick = 0,
  focusBackupInputTick = 0,
  onSlotDraftChange,
  onMapDraftChange,
  onSlotCommentsChange,
  onMapCommentsChange,
  onSlotBackupsChange,
  onFillSlot,
  onPromoteBackup,
  onStep,
  onClose,
}: {
  id: string;
  slug: string;
  pool: Pool;
  entry?: Entry | null;
  slot?: { category: MappoolCategory; position: number };
  entries: Entry[];
  activeTab: DiscussionTab;
  onTabChange: (tab: DiscussionTab) => void;
  slotAccess?: SlotDiscussionAccess;
  mapAccess?: DraftDiscussionAccess;
  backupAccess?: SlotBackupAccess;
  backupBeatmapIds?: number[];
  slotDraft: string;
  mapDraft: string;
  slotCount: number;
  mapCount: number;
  focusComposerTick?: number;
  focusBackupInputTick?: number;
  onSlotDraftChange: (draft: string) => void;
  onMapDraftChange: (draft: string) => void;
  onSlotCommentsChange: (slotKey: string, comments: CandidateComments) => void;
  onMapCommentsChange: (beatmapId: number, comments: CandidateComments) => void;
  onSlotBackupsChange?: (
    poolVersion: number,
    slotKey: string,
    beatmapIds: number[],
  ) => void;
  onFillSlot?: (category: MappoolCategory, position: number) => void;
  onPromoteBackup?: (
    category: MappoolCategory,
    position: number,
    backup: Pick<SlotBackupItem, "id" | "beatmapId">,
    entryId?: string,
  ) => void;
  onStep?: (delta: -1 | 1) => void;
  onClose: () => void;
}) {
  const tr = useAppTranslations();
  const lookupGeneration = useRef(0);
  const slotTabRef = useRef<HTMLButtonElement>(null);
  const backupTabRef = useRef<HTMLButtonElement>(null);
  const mapTabRef = useRef<HTMLButtonElement>(null);
  const directBackupInputRef = useRef<HTMLInputElement>(null);
  const directPreviewGeneration = useRef(0);

  const targetSlot = slot ?? (entry ? { category: entry.category, position: entry.position } : null);
  const [preview, setPreview] = useState<{
    anchor: HTMLButtonElement;
    state: BidPreviewState;
    fromSlotTab: boolean;
    backupStatus: "idle" | "added" | "duplicate" | "error";
    backupError?: string;
    backupBusy: boolean;
  } | null>(null);

  const [loadedBackups, setLoadedBackups] = useState<{
    url: string;
    rows: SlotBackupItem[];
  } | null>(null);
  const [backupsBusy, setBackupsBusy] = useState(false);
  const [backupsError, setBackupsError] = useState<{
    url: string;
    message: string;
  } | null>(null);
  const [directInput, setDirectInput] = useState("");
  const [directPreview, setDirectPreview] = useState<{
    beatmapId: number;
    category: MappoolCategory;
    status: "loading" | "ready" | "error";
    metadata?: BeatmapMetadata;
    message?: string;
  } | null>(null);
  const [directBusy, setDirectBusy] = useState(false);
  const [directStatusMessage, setDirectStatusMessage] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const { copiedId: copiedBackupBid, copyId } = useBeatmapIdClipboard();

  const closePreview = useCallback(() => {
    lookupGeneration.current++;
    setPreview(null);
  }, []);

  useEffect(
    () => () => {
      lookupGeneration.current++;
      directPreviewGeneration.current++;
    },
    [],
  );

  const poolEditable = !pool.lockedAt && !pool.selectionLockedAt;
  const canReadBackups = Boolean(backupAccess);
  const canWriteBackups = Boolean(backupAccess?.writable && poolEditable);

  const tab: DiscussionTab =
    activeTab === "backup" && canReadBackups
      ? "backup"
      : activeTab === "map" && mapAccess && entry
        ? "map"
        : slotAccess
          ? "slot"
          : entry && mapAccess
            ? "map"
            : canReadBackups
              ? "backup"
              : "slot";

  const activeAccess =
    tab === "slot"
      ? slotAccess
      : tab === "map"
        ? mapAccess
        : slotAccess ?? mapAccess;

  const slotKey = targetSlot
    ? slotDiscussionKey(pool.id, targetSlot.category, targetSlot.position)
    : "";
  const slotText = targetSlot
    ? slotLabel(targetSlot.category, targetSlot.position)
    : "";
  const backupsUrl = targetSlot
    ? `/api/admin/tournaments/${slug}/mappools/pools/${pool.id}/slots/${targetSlot.category}/${targetSlot.position}/backups`
    : null;

  const backups =
    backupsUrl && loadedBackups?.url === backupsUrl ? loadedBackups.rows : null;
  const backupsErrorMessage =
    backupsUrl && backupsError?.url === backupsUrl ? backupsError.message : "";

  const effectiveBackupIds = useMemo(
    () =>
      backups
        ? backups.map((item) => item.beatmapId)
        : (backupBeatmapIds ?? backupAccess?.beatmapIds[slotKey] ?? []),
    [backups, backupBeatmapIds, backupAccess, slotKey],
  );
  const backupIdSet = useMemo(
    () => new Set(effectiveBackupIds),
    [effectiveBackupIds],
  );

  const loadBackups = useCallback(async () => {
    if (!backupsUrl || !canReadBackups) return;
    const rows = await request<SlotBackupItem[]>(backupsUrl);
    setLoadedBackups({ url: backupsUrl, rows });
    setBackupsError(null);
    onSlotBackupsChange?.(
      pool.version,
      slotKey,
      rows.map((item) => item.beatmapId),
    );
  }, [backupsUrl, canReadBackups, onSlotBackupsChange, pool.version, slotKey]);

  useEffect(() => {
    if (tab !== "backup" || !backupsUrl || !canReadBackups) return;
    let active = true;
    request<SlotBackupItem[]>(backupsUrl)
      .then((rows) => {
        if (!active) return;
        setLoadedBackups({ url: backupsUrl, rows });
        setBackupsError(null);
        onSlotBackupsChange?.(
          pool.version,
          slotKey,
          rows.map((item) => item.beatmapId),
        );
      })
      .catch((error: Error) => {
        if (active) setBackupsError({ url: backupsUrl, message: error.message });
      });
    return () => {
      active = false;
    };
  }, [tab, backupsUrl, canReadBackups, onSlotBackupsChange, pool.version, slotKey]);

  useEffect(() => {
    if (!focusBackupInputTick || tab !== "backup" || !canWriteBackups) return;
    directBackupInputRef.current?.focus({ preventScroll: true });
  }, [focusBackupInputTick, tab, canWriteBackups]);

  const parsedDirect = useMemo(
    () => parseDirectBackupInputs(directInput),
    [directInput],
  );
  const singleDirectBid =
    parsedDirect.tokens.length === 1 && parsedDirect.invalid.length === 0
      ? parsedDirect.tokens[0].beatmapId
      : null;

  const targetCategory = targetSlot?.category ?? null;
  const directPreviewConfig: DifficultyConfiguration | null =
    targetCategory === "HD" ||
    targetCategory === "HR" ||
    targetCategory === "DT"
      ? targetCategory
      : null;

  const localDirectMetadata = useMemo(() => {
    if (!singleDirectBid || !targetCategory) return null;
    const isSufficient = (meta: BeatmapMetadata) => {
      const display = slotBackupDifficulty(
        singleDirectBid,
        targetCategory,
        meta,
      );
      return (
        display.primary.status !== "missing" &&
        (!display.freeModVariants ||
          display.freeModVariants.every((item) => item.status !== "missing"))
      );
    };
    const existingBackup = backups?.find(
      (item) => item.beatmapId === singleDirectBid,
    );
    if (existingBackup && isSufficient(existingBackup.metadata)) {
      return existingBackup.metadata;
    }
    const localOfficial = entries.find(
      (item) => item.beatmapId === singleDirectBid,
    );
    if (localOfficial && isSufficient(localOfficial.metadata)) {
      return localOfficial.metadata;
    }
    return null;
  }, [singleDirectBid, targetCategory, entries, backups]);

  useEffect(() => {
    if (
      tab !== "backup" ||
      !canWriteBackups ||
      !singleDirectBid ||
      !targetCategory ||
      localDirectMetadata
    ) {
      return;
    }
    const generation = ++directPreviewGeneration.current;
    const timer = window.setTimeout(() => {
      if (directPreviewGeneration.current === generation) {
        setDirectPreview({
          beatmapId: singleDirectBid,
          category: targetCategory,
          status: "loading",
        });
      }
      request<BeatmapSnapshot>(`/api/admin/tournaments/${slug}/mappools/preview`, {
        beatmap: String(singleDirectBid),
        difficultyConfiguration: directPreviewConfig,
      })
        .then((snapshot) => {
          if (directPreviewGeneration.current === generation) {
            setDirectPreview({
              beatmapId: singleDirectBid,
              category: targetCategory,
              status: "ready",
              metadata: snapshot.metadata,
            });
          }
        })
        .catch((error: Error) => {
          if (directPreviewGeneration.current === generation) {
            setDirectPreview({
              beatmapId: singleDirectBid,
              category: targetCategory,
              status: "error",
              message: error.message,
            });
          }
        });
    }, 260);
    return () => {
      window.clearTimeout(timer);
    };
  }, [
    tab,
    canWriteBackups,
    singleDirectBid,
    targetCategory,
    directPreviewConfig,
    localDirectMetadata,
    slug,
  ]);

  const effectiveDirectPreview =
    singleDirectBid && targetCategory
      ? localDirectMetadata
        ? {
            beatmapId: singleDirectBid,
            category: targetCategory,
            status: "ready" as const,
            metadata: localDirectMetadata,
          }
        : directPreview?.beatmapId === singleDirectBid &&
            directPreview.category === targetCategory
          ? directPreview
          : {
              beatmapId: singleDirectBid,
              category: targetCategory,
              status: "loading" as const,
            }
      : null;

  const handleCommentsChange = useCallback(
    (rows: CandidateComments) => {
      if (tab === "slot") onSlotCommentsChange(slotKey, rows);
      else if (entry) onMapCommentsChange(entry.beatmapId, rows);
    },
    [tab, slotKey, entry, onSlotCommentsChange, onMapCommentsChange],
  );

  if (!targetSlot || !activeAccess) return null;

  const canLookupLive = Boolean(activeAccess.writable);

  async function addBidFromPopover(beatmapId: number) {
    if (!backupsUrl || !canWriteBackups) return;
    if (backupIdSet.has(beatmapId)) {
      setPreview((current) =>
        current ? { ...current, backupStatus: "duplicate", backupBusy: false } : null,
      );
      return;
    }
    setPreview((current) =>
      current
        ? { ...current, backupBusy: true, backupStatus: "idle", backupError: undefined }
        : null,
    );
    try {
      const result = await request<SlotBackupMutationResult>(backupsUrl, {
        action: "add",
        beatmap: String(beatmapId),
      });
      setLoadedBackups({ url: backupsUrl, rows: result.backups });
      setBackupsError(null);
      onSlotBackupsChange?.(
        pool.version,
        slotKey,
        result.backups.map((item) => item.beatmapId),
      );
      setPreview((current) =>
        current ? { ...current, backupBusy: false, backupStatus: "added" } : null,
      );
    } catch (error) {
      const message = (error as Error).message;
      const isDuplicate = message.includes("already in the backup list");
      setPreview((current) =>
        current
          ? {
              ...current,
              backupBusy: false,
              backupStatus: isDuplicate ? "duplicate" : "error",
              backupError: isDuplicate ? undefined : message,
            }
          : null,
      );
    }
  }

  async function submitDirectBackups() {
    if (!backupsUrl || !canWriteBackups || directBusy) return;
    if (parsedDirect.empty || parsedDirect.tokens.length === 0) return;
    const addable = parsedDirect.tokens.filter(
      ({ beatmapId }) => !backupIdSet.has(beatmapId),
    );
    if (!addable.length) {
      setDirectStatusMessage({
        kind: "error",
        text: tr("This beatmap is already in the backup list for this slot."),
      });
      return;
    }
    setDirectBusy(true);
    setDirectStatusMessage(null);
    try {
      const payload =
        parsedDirect.tokens.length === 1
          ? { action: "add" as const, beatmap: parsedDirect.tokens[0].raw }
          : {
              action: "add_batch" as const,
              beatmaps: parsedDirect.tokens.map((item) => item.raw),
            };
      const result = await request<SlotBackupMutationResult>(backupsUrl, payload);
      setLoadedBackups({ url: backupsUrl, rows: result.backups });
      setBackupsError(null);
      onSlotBackupsChange?.(
        pool.version,
        slotKey,
        result.backups.map((item) => item.beatmapId),
      );
      setDirectInput("");
      setDirectPreview(null);
      setDirectStatusMessage({
        kind: "ok",
        text:
          result.skipped > 0
            ? tr(
                "Added {added} backup beatmaps to {slot} (skipped {skipped} duplicates).",
                { added: result.added, slot: slotText, skipped: result.skipped },
              )
            : tr("Added {added} backup beatmap(s) to {slot}.", {
                added: result.added,
                slot: slotText,
              }),
      });
      requestAnimationFrame(() => directBackupInputRef.current?.focus());
    } catch (error) {
      setDirectStatusMessage({
        kind: "error",
        text: tr((error as Error).message),
      });
    } finally {
      setDirectBusy(false);
    }
  }

  async function removeBackup(backupId: string) {
    if (!backupsUrl || !canWriteBackups || backupsBusy) return;
    setBackupsBusy(true);
    setBackupsError(null);
    try {
      const result = await request<SlotBackupMutationResult>(backupsUrl, {
        action: "remove",
        backupId,
      });
      setLoadedBackups({ url: backupsUrl, rows: result.backups });
      onSlotBackupsChange?.(
        pool.version,
        slotKey,
        result.backups.map((item) => item.beatmapId),
      );
    } catch (error) {
      setBackupsError({ url: backupsUrl, message: (error as Error).message });
    } finally {
      setBackupsBusy(false);
    }
  }

  async function openPreview(beatmapId: number, anchor: HTMLButtonElement) {
    const generation = ++lookupGeneration.current;
    const fromSlotTab = tab === "slot";
    const initialBackupStatus = backupIdSet.has(beatmapId)
      ? ("duplicate" as const)
      : ("idle" as const);
    const saved = entries.find((map) => map.beatmapId === beatmapId);
    if (saved) {
      setPreview({
        anchor,
        fromSlotTab,
        backupStatus: initialBackupStatus,
        backupBusy: false,
        state: {
          status: "ready",
          data: {
            beatmapId,
            metadata: saved.metadata,
            context: {
              kind: "official",
              slotLabel: slotLabel(saved.category, saved.position),
            },
          },
        },
      });
      return;
    }
    const base = `/api/admin/tournaments/${slug}/mappool-workbench`;
    setPreview({
      anchor,
      fromSlotTab,
      backupStatus: initialBackupStatus,
      backupBusy: false,
      state: { status: "loading", beatmapId },
    });
    const show = (state: BidPreviewState) => {
      if (lookupGeneration.current === generation) {
        setPreview({
          anchor,
          fromSlotTab,
          backupStatus: initialBackupStatus,
          backupBusy: false,
          state,
        });
      }
    };
    try {
      const workspace = await request<SelectionWorkspace>(base);
      if (lookupGeneration.current !== generation) return;
      const candidate = workspace.candidates.find(
        (c) => c.beatmapId === beatmapId,
      );
      if (candidate) {
        show({
          status: "ready",
          data: {
            beatmapId,
            metadata: candidate.metadata,
            context: { kind: "external" },
          },
        });
        return;
      }
      if (!canLookupLive) {
        show({
          status: "error",
          beatmapId,
          message: tr(
            "This beatmap is not in the workbench, and live lookup is unavailable in read-only mode.",
          ),
        });
        return;
      }
      const result = await request<CandidatePreview>(base, {
        action: "preview",
        text: String(beatmapId),
      });
      const row = result.rows[0];
      if (row?.snapshot)
        show({
          status: "ready",
          data: {
            beatmapId,
            metadata: row.snapshot.metadata,
            context: { kind: "external" },
          },
        });
      else
        show({
          status: "error",
          beatmapId,
          message: tr(
            row?.error ??
              "Could not load beatmap metadata from osu! at this time.",
          ),
        });
    } catch (error) {
      show({
        status: "error",
        beatmapId,
        message: tr((error as Error).message),
      });
    }
  }

  const slotUrl = `/api/admin/tournaments/${slug}/mappools/pools/${pool.id}/slots/${targetSlot.category}/${targetSlot.position}/comments`;
  const mapUrl = entry
    ? `/api/admin/tournaments/${slug}/mappools/entries/${entry.id}/beatmaps/${entry.beatmapId}/comments`
    : null;
  const url = tab === "slot" ? slotUrl : tab === "map" ? mapUrl : null;
  const activeCount =
    tab === "slot"
      ? slotCount
      : tab === "backup"
        ? effectiveBackupIds.length
        : mapCount;
  const title =
    tab === "slot"
      ? tr("Slot comments")
      : tab === "backup"
        ? tr("{slot} backups", { slot: slotText })
        : tr("Map comments");
  const countLabel =
    tab === "slot"
      ? tr("Slot comments ({count})", { count: activeCount })
      : tab === "backup"
        ? tr("Backups ({count})", { count: activeCount })
        : tr("Map comments ({count})", { count: activeCount });
  const scopeNote =
    tab === "slot"
      ? tr(
          "Scoped to {pool} · {slot}. Stays with this slot when the beatmap changes.",
          { pool: pool.name, slot: slotText },
        )
      : tab === "backup"
        ? tr(
            "Scoped to {pool} · {slot}. Backups are stored separately from official maps.",
            { pool: pool.name, slot: slotText },
          )
        : entry
          ? tr(
              "Scoped to BID {id} in this edition. Shared across slots and workbench.",
              { id: entry.beatmapId },
            )
          : undefined;

  const availableTabs: DiscussionTab[] = [
    ...(slotAccess ? (["slot"] as const) : []),
    ...(canReadBackups ? (["backup"] as const) : []),
    ...(mapAccess ? (["map"] as const) : []),
  ];

  const headerTabs =
    availableTabs.length > 1 ? (
      <div
        className={styles.drawerScopeTabs}
        data-tab-count={availableTabs.length}
        role="tablist"
        aria-label={tr("Comment scope")}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          const enabledTabs = availableTabs.filter(
            (candidate) => candidate !== "map" || Boolean(entry),
          );
          if (enabledTabs.length < 2) return;
          event.preventDefault();
          const currentIndex = enabledTabs.indexOf(tab);
          const delta = event.key === "ArrowRight" ? 1 : -1;
          const next =
            enabledTabs[
              (currentIndex + delta + enabledTabs.length) % enabledTabs.length
            ];
          onTabChange(next);
          const ref =
            next === "slot"
              ? slotTabRef
              : next === "backup"
                ? backupTabRef
                : mapTabRef;
          ref.current?.focus();
        }}
      >
        {slotAccess && (
          <button
            ref={slotTabRef}
            type="button"
            role="tab"
            aria-selected={tab === "slot"}
            tabIndex={tab === "slot" ? 0 : -1}
            className={`secondary ${styles.drawerScopeTab}`}
            onClick={() => onTabChange("slot")}
          >
            <span>{tr("Slot comments")}</span>
            <span className={styles.drawerScopeCount} aria-hidden="true">
              {slotCount}
            </span>
          </button>
        )}
        {canReadBackups && (
          <button
            ref={backupTabRef}
            type="button"
            role="tab"
            aria-selected={tab === "backup"}
            tabIndex={tab === "backup" ? 0 : -1}
            className={`secondary ${styles.drawerScopeTab}`}
            onClick={() => onTabChange("backup")}
          >
            <span>{tr("Backups")}</span>
            <span className={styles.drawerScopeCount} aria-hidden="true">
              {effectiveBackupIds.length}
            </span>
          </button>
        )}
        {mapAccess && (
          <button
            ref={mapTabRef}
            type="button"
            role="tab"
            aria-selected={tab === "map"}
            disabled={!entry}
            title={
              entry
                ? undefined
                : tr("Map comments appear once a beatmap is added.")
            }
            tabIndex={tab === "map" ? 0 : -1}
            className={`secondary ${styles.drawerScopeTab}`}
            onClick={() => {
              if (entry) onTabChange("map");
            }}
          >
            <span>{tr("Map comments")}</span>
            <span className={styles.drawerScopeCount} aria-hidden="true">
              {entry ? mapCount : "—"}
            </span>
          </button>
        )}
      </div>
    ) : undefined;

  const emptyMapHeader = !entry ? (
    <div className={`${styles.drawerMapCard} ${styles.drawerMapCardPending}`}>
      <div className={styles.drawerPendingSummary}>
        <div className={styles.drawerPendingInfo}>
          <div className={styles.drawerPendingThumb} aria-hidden="true">
            <span>?</span>
          </div>
          <div className={styles.drawerMapMeta}>
            <div className={styles.drawerMapBadges}>
              <span className={styles.drawerModPillPending}>{slotText}</span>
              <span className={styles.drawerPendingTag}>
                {tr("Pending beatmap")}
              </span>
            </div>
            <span className={styles.drawerPendingTitle}>
              {tr("No official beatmap selected yet.")}
            </span>
          </div>
        </div>
        {onFillSlot && canWriteBackups && (
          <button
            type="button"
            className={`primary ${styles.drawerPendingFillBtn}`}
            aria-label={tr("Fill {slot}", { slot: slotText })}
            onClick={() => onFillSlot(targetSlot.category, targetSlot.position)}
          >
            <span aria-hidden="true">{"＋"}</span>
            <span>{tr("Fill")}</span>
          </button>
        )}
      </div>
    </div>
  ) : undefined;

  const directAddable = parsedDirect.tokens.filter(
    ({ beatmapId }) => !backupIdSet.has(beatmapId),
  );
  const directDuplicates = parsedDirect.tokens.filter(({ beatmapId }) =>
    backupIdSet.has(beatmapId),
  );
  const canSubmitDirect =
    !directBusy &&
    parsedDirect.invalid.length === 0 &&
    directAddable.length > 0;

  const backupsBody =
    tab === "backup" ? (
      <div
        className={styles.drawerThread}
        aria-busy={backups === null && !backupsErrorMessage}
      >
        {backups === null && !backupsErrorMessage && (
          <p className={styles.drawerStatus} role="status">
            {tr("Working…")}
          </p>
        )}
        {backups?.length === 0 && (
          <div className={styles.drawerEmpty}>
            <strong>{tr("No backup beatmaps for this slot yet.")}</strong>
            <p>
              {canWriteBackups
                ? tr(
                    "Enter a beatmap ID or osu! URL below, or click any #BID in Slot comments to save a backup here.",
                  )
                : tr(
                    "Beatmaps saved from Slot comments or added by Mappoolers appear here.",
                  )}
            </p>
          </div>
        )}
        {backups && backups.length > 0 && (
          <ol
            className={styles.backupList}
            aria-label={tr("Backups ({count})", { count: backups.length })}
          >
            {backups.map((item) => {
              const isCurrentOfficial = entry?.beatmapId === item.beatmapId;
              const { primary, freeModVariants } = slotBackupDifficulty(
                item.beatmapId,
                targetSlot.category,
                item.metadata,
              );
              const stats = primary.values;
              return (
                <li key={item.id} className={styles.backupCard}>
                  <div className={styles.backupCardTop}>
                    <div className={styles.drawerMapCover}>
                      <BeatmapCover setId={item.metadata.setId} compact />
                    </div>
                    <div className={styles.backupCardInfo}>
                      <div className={styles.backupCardBadges}>
                        <button
                          type="button"
                          className={`secondary ${styles.drawerBidPill}`}
                          title={tr("Copy beatmap ID: {id}", {
                            id: item.beatmapId,
                          })}
                          onClick={() => void copyId(item.beatmapId)}
                        >
                          {copiedBackupBid === item.beatmapId
                            ? tr("Copied")
                            : `#${item.beatmapId}`}
                        </button>
                        <span
                          className={
                            isCurrentOfficial
                              ? styles.backupStatusOfficial
                              : styles.backupStatusPrivate
                          }
                        >
                          {isCurrentOfficial
                            ? tr("Current official map")
                            : tr("Backup only")}
                        </span>
                      </div>
                      <a
                        className={styles.backupCardTitle}
                        href={`https://osu.ppy.sh/beatmaps/${item.beatmapId}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {item.metadata.title}
                        {item.metadata.difficulty ? (
                          <span className={styles.drawerMapDiff}>
                            {" "}
                            [{item.metadata.difficulty}]
                          </span>
                        ) : null}
                      </a>
                      <span className={styles.backupCardSub}>
                        {[item.metadata.artist, item.metadata.mapper]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                  </div>
                  <div
                    className={styles.backupCardStats}
                    data-stat-tone={targetSlot.category}
                  >
                    {freeModVariants ? (
                      <>
                        <span data-stat-tone="FM" title={tr("Base SR")}>
                          FM {formatBeatmapNumber(stats.stars, 2)} ★
                        </span>
                        {freeModVariants.map((variant) => (
                          <span
                            key={variant.configuration}
                            data-stat-tone={variant.configuration ?? "FM"}
                            title={
                              variant.status === "missing"
                                ? tr("Not calculated")
                                : (variant.configuration ?? undefined)
                            }
                          >
                            {variant.configuration}{" "}
                            {formatBeatmapNumber(variant.values.stars, 2)} ★
                          </span>
                        ))}
                      </>
                    ) : (
                      <span
                        title={
                          primary.status === "missing"
                            ? tr("Not calculated")
                            : primary.status === "adjusted"
                              ? (primary.configuration ?? undefined)
                              : undefined
                        }
                      >
                        {primary.status !== "base" && primary.configuration
                          ? `${primary.configuration} `
                          : ""}
                        {formatBeatmapNumber(stats.stars, 2)} ★
                      </span>
                    )}
                    {stats.cs != null && (
                      <span>CS {formatBeatmapNumber(stats.cs)}</span>
                    )}
                    {stats.ar != null && (
                      <span>AR {formatBeatmapNumber(stats.ar)}</span>
                    )}
                    {stats.od != null && (
                      <span>OD {formatBeatmapNumber(stats.od)}</span>
                    )}
                    <span>
                      {formatBeatmapNumber(stats.bpm)} {tr("BPM")}
                    </span>
                    <span>{formatBeatmapDuration(stats.duration)}</span>
                  </div>
                  <div className={styles.backupCardFoot}>
                    <span className={styles.backupCardMeta}>
                      {tr("Added by {name}", { name: item.addedByName })} ·{" "}
                      <Stamp value={item.createdAt} />
                    </span>
                    {canWriteBackups && (
                      <div className={styles.backupCardActions}>
                        {onPromoteBackup && (
                          <button
                            type="button"
                            className={`secondary ${styles.backupActionBtn}`}
                            disabled={backupsBusy}
                            onClick={() =>
                              onPromoteBackup(
                                targetSlot.category,
                                targetSlot.position,
                                { id: item.id, beatmapId: item.beatmapId },
                                entry?.id,
                              )
                            }
                          >
                            {entry
                              ? tr("Use as official map")
                              : tr("Fill {slot}", { slot: slotText })}
                          </button>
                        )}
                        <button
                          type="button"
                          className={`secondary destructive-action ${styles.backupActionBtn}`}
                          disabled={backupsBusy}
                          onClick={() => void removeBackup(item.id)}
                        >
                          {tr("Remove")}
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {backupsBusy && (
          <p className={styles.drawerStatus} role="status">
            {tr("Working…")}
          </p>
        )}
        {backupsErrorMessage && (
          <p className="error" role="alert">
            {tr(backupsErrorMessage)}
          </p>
        )}
      </div>
    ) : undefined;

  const backupsFooter =
    tab === "backup" ? (
      canWriteBackups ? (
        <div className={styles.drawerComposerWrap}>
          <form
            className={styles.backupAdderForm}
            onSubmit={(event) => {
              event.preventDefault();
              void submitDirectBackups();
            }}
          >
            <div className={styles.backupAdderHead}>
              <label htmlFor={`${id}-direct-backup-bid`}>
                {tr("Add backup BID to {slot}", { slot: slotText })}
              </label>
              <span className={styles.backupAdderSlotTag}>{slotText}</span>
            </div>

            {!parsedDirect.empty && (
              <>
                {parsedDirect.invalid.length > 0 ? (
                  <p className={styles.backupAdderNotice} data-tone="error" role="alert">
                    {tr(
                      "Enter a numeric beatmap ID or an official osu! difficulty URL.",
                    )}
                  </p>
                ) : parsedDirect.tokens.length === 1 && singleDirectBid ? (
                  <div
                    className={styles.backupAdderPreview}
                    data-tone={directDuplicates.length > 0 ? "warn" : "ok"}
                  >
                    {effectiveDirectPreview?.status === "loading" && (
                      <div
                        className={styles.backupAdderPreviewRow}
                        role="status"
                        aria-label={tr("Looking up beatmap #{id}…", {
                          id: singleDirectBid,
                        })}
                      >
                        <span className="sr-only">
                          {tr("Looking up beatmap #{id}…", {
                            id: singleDirectBid,
                          })}
                        </span>
                        <span
                          className={`${styles.bidSkel} ${styles.backupAdderThumbSkel}`}
                          aria-hidden="true"
                        />
                        <div
                          className={styles.backupAdderPreviewMeta}
                          aria-hidden="true"
                        >
                          <span
                            className={`${styles.bidSkel} ${styles.backupAdderTitleSkel}`}
                          />
                          <span
                            className={`${styles.bidSkel} ${styles.backupAdderSubSkel}`}
                          />
                        </div>
                      </div>
                    )}
                    {effectiveDirectPreview?.status === "error" && (
                      <span role="alert">
                        {tr(
                          effectiveDirectPreview.message ??
                            "Could not load beatmap metadata from osu! at this time.",
                        )}
                      </span>
                    )}
                    {effectiveDirectPreview?.status === "ready" &&
                      effectiveDirectPreview.metadata &&
                      (() => {
                        const previewDiff = slotBackupDifficulty(
                          singleDirectBid,
                          targetSlot.category,
                          effectiveDirectPreview.metadata,
                        );
                        const previewStats = previewDiff.primary.values;
                        return (
                          <div className={styles.backupAdderPreviewRow}>
                            <div className={styles.backupAdderThumb}>
                              <BeatmapCover
                                setId={effectiveDirectPreview.metadata.setId}
                                compact
                              />
                            </div>
                            <div className={styles.backupAdderPreviewMeta}>
                              <strong>
                                #{singleDirectBid} ·{" "}
                                {effectiveDirectPreview.metadata.title}
                                {effectiveDirectPreview.metadata.difficulty
                                  ? ` [${effectiveDirectPreview.metadata.difficulty}]`
                                  : ""}
                              </strong>
                              <span>
                                {previewDiff.primary.status !== "base" &&
                                previewDiff.primary.configuration
                                  ? `${previewDiff.primary.configuration} `
                                  : ""}
                                {formatBeatmapNumber(previewStats.stars, 2)} ★ ·{" "}
                                {formatBeatmapNumber(previewStats.bpm)}{" "}
                                {tr("BPM")} ·{" "}
                                {formatBeatmapDuration(previewStats.duration)}
                              </span>
                            </div>
                          </div>
                        );
                      })()}
                    {directDuplicates.length > 0 && (
                      <p className={styles.backupAdderDupLine} role="status">
                        {tr("BID #{id} is already in {slot} backups.", {
                          id: singleDirectBid,
                          slot: slotText,
                        })}
                      </p>
                    )}
                  </div>
                ) : directAddable.length === 0 ? (
                  <p className={styles.backupAdderNotice} data-tone="warn" role="status">
                    {tr("This beatmap is already in the backup list for this slot.")}
                  </p>
                ) : (
                  <p className={styles.backupAdderNotice} data-tone="ok">
                    {directDuplicates.length > 0
                      ? tr(
                          "Ready to add {add} backups (skipping {skip} duplicates).",
                          {
                            add: directAddable.length,
                            skip: directDuplicates.length,
                          },
                        )
                      : tr("Ready to add {add} backups to {slot}.", {
                          add: directAddable.length,
                          slot: slotText,
                        })}
                  </p>
                )}
              </>
            )}

            <div className={styles.backupAdderRow}>
              <input
                ref={directBackupInputRef}
                id={`${id}-direct-backup-bid`}
                type="text"
                className={styles.backupAdderInput}
                value={directInput}
                disabled={directBusy}
                autoComplete="off"
                placeholder={tr("Beatmap ID or osu! URL (space-separated for multiple)")}
                onChange={(event) => {
                  setDirectInput(event.target.value);
                  setDirectStatusMessage(null);
                }}
              />
              <button
                type="submit"
                className={`primary ${styles.backupAdderSubmit}`}
                disabled={!canSubmitDirect}
              >
                {directBusy
                  ? tr("Working…")
                  : directAddable.length > 1
                    ? tr("Add {count} backups", { count: directAddable.length })
                    : tr("Add to {slot} backups", { slot: slotText })}
              </button>
            </div>
            {directStatusMessage && (
              <p
                className={styles.backupAdderNotice}
                data-tone={directStatusMessage.kind === "error" ? "error" : "ok"}
                role={directStatusMessage.kind === "error" ? "alert" : "status"}
              >
                {directStatusMessage.text}
              </p>
            )}
            <p className={styles.backupAdderHint}>
              {tr(
                "Stored separately from the official map. Adding a backup will not replace or publish this slot.",
              )}
            </p>
          </form>
        </div>
      ) : (
        <div className={styles.drawerComposerWrap}>
          <p className={styles.drawerReadonlyBar}>
            {poolEditable
              ? tr(
                  "Read-only access. You need mappool write permission to update slot backups.",
                )
              : tr("Map selection is locked. Backups are read-only.")}
          </p>
        </div>
      )
    ) : undefined;

  const popoverBackupAction: SlotBackupPopoverAction | null =
    preview && preview.fromSlotTab && canReadBackups
      ? {
          slotLabel: slotText,
          isEmptySlot: !entry,
          writable: canWriteBackups,
          alreadyInBackup:
            preview.state.status === "ready" &&
            backupIdSet.has(preview.state.data.beatmapId),
          busy: preview.backupBusy,
          status: preview.backupStatus,
          errorMessage: preview.backupError,
          backupCount: effectiveBackupIds.length,
          onAdd: (bid) => {
            void addBidFromPopover(bid);
          },
          onViewBackups: () => {
            closePreview();
            onTabChange("backup");
            void loadBackups();
          },
        }
      : null;

  return (
    <div className={`${styles.workbench} mappool-draft-discussion`}>
      <DiscussionDrawer
        id={id}
        map={entry ? { ...entry, commentCount: activeCount } : null}
        emptyMapHeader={emptyMapHeader}
        badge={{
          label: slotText,
          category: targetSlot.category,
        }}
        title={title}
        countLabel={countLabel}
        headerTabs={headerTabs}
        scopeNote={scopeNote}
        emptyTitle={
          tab === "slot"
            ? tr("No slot comments yet.")
            : tr("No map comments yet.")
        }
        limitHintText={
          tab === "slot"
            ? tr(
                "Use #BID (e.g. #4512389) for clickable beatmap previews. Up to {count} characters per comment; {limit} comments per slot.",
                { count: commentLength, limit: commentLimit },
              )
            : undefined
        }
        readUrl={url}
        writeUrl={url}
        writable={activeAccess.writable}
        viewerId={activeAccess.viewerId}
        draft={tab === "slot" ? slotDraft : mapDraft}
        focusComposerTick={focusComposerTick}
        backupBeatmapIds={tab === "slot" && canReadBackups ? backupIdSet : undefined}
        customBody={backupsBody}
        customFooter={backupsFooter}
        hideRefresh={tab === "backup"}
        onDraftChange={tab === "slot" ? onSlotDraftChange : onMapDraftChange}
        onCommentsChange={handleCommentsChange}
        onStep={onStep}
        onClose={onClose}
        onSelectBid={openPreview}
      />
      <BidPreviewPopover
        anchor={preview?.anchor ?? null}
        state={preview?.state ?? null}
        writable={false}
        slotBackupAction={popoverBackupAction}
        onClose={closePreview}
      />
    </div>
  );
}
