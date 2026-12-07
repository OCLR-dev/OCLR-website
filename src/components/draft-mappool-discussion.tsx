"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { slotDiscussionKey, slotLabel } from "@/lib/mappool-model";
import type { MappoolWorkspace } from "@/lib/mappool-reads";
import { commentLength, commentLimit } from "@/lib/mappool-workbench-model";
import type {
  CandidateComments,
  SelectionWorkspace,
} from "@/lib/mappool-workbench-reads";
import type { CandidatePreview } from "@/lib/mappool-write-contracts";
import { BidPreviewPopover, type BidPreviewState } from "./comment-bid-preview";
import { DiscussionDrawer, request } from "./mappool-discussion-panel";
import styles from "./mappool-workbench.module.css";

type Pool = MappoolWorkspace["pools"][number];
type Entry = MappoolWorkspace["entries"][number];

export type DiscussionTab = "slot" | "map";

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

export function DraftMappoolDiscussion({
  id,
  slug,
  pool,
  entry,
  entries,
  activeTab,
  onTabChange,
  slotAccess,
  mapAccess,
  slotDraft,
  mapDraft,
  slotCount,
  mapCount,
  slideOver = true,
  focusComposerTick = 0,
  onSlotDraftChange,
  onMapDraftChange,
  onSlotCommentsChange,
  onMapCommentsChange,
  onStep,
  onClose,
}: {
  id: string;
  slug: string;
  pool: Pool;
  entry: Entry;
  entries: Entry[];
  activeTab: DiscussionTab;
  onTabChange: (tab: DiscussionTab) => void;
  slotAccess?: SlotDiscussionAccess;
  mapAccess?: DraftDiscussionAccess;
  slotDraft: string;
  mapDraft: string;
  slotCount: number;
  mapCount: number;
  slideOver?: boolean;
  focusComposerTick?: number;
  onSlotDraftChange: (draft: string) => void;
  onMapDraftChange: (draft: string) => void;
  onSlotCommentsChange: (slotKey: string, comments: CandidateComments) => void;
  onMapCommentsChange: (beatmapId: number, comments: CandidateComments) => void;
  onStep?: (delta: -1 | 1) => void;
  onClose: () => void;
}) {
  const tr = useAppTranslations();
  const lookupGeneration = useRef(0);
  const slotTabRef = useRef<HTMLButtonElement>(null);
  const mapTabRef = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState<{
    anchor: HTMLButtonElement;
    state: BidPreviewState;
  } | null>(null);
  const closePreview = useCallback(() => {
    lookupGeneration.current++;
    setPreview(null);
  }, []);
  useEffect(
    () => () => {
      lookupGeneration.current++;
    },
    [],
  );

  const tab: DiscussionTab =
    activeTab === "slot"
      ? slotAccess
        ? "slot"
        : "map"
      : mapAccess
        ? "map"
        : "slot";
  const activeAccess = tab === "slot" ? slotAccess : mapAccess;
  const slotKey = slotDiscussionKey(pool.id, entry.category, entry.position);
  const slotText = slotLabel(entry.category, entry.position);

  const handleCommentsChange = useCallback(
    (rows: CandidateComments) => {
      if (tab === "slot") onSlotCommentsChange(slotKey, rows);
      else onMapCommentsChange(entry.beatmapId, rows);
    },
    [
      tab,
      slotKey,
      entry.beatmapId,
      onSlotCommentsChange,
      onMapCommentsChange,
    ],
  );

  if (!activeAccess) return null;

  const canLookupLive = Boolean(activeAccess.writable);

  async function openPreview(beatmapId: number, anchor: HTMLButtonElement) {
    const generation = ++lookupGeneration.current;
    const saved = entries.find((map) => map.beatmapId === beatmapId);
    if (saved) {
      setPreview({
        anchor,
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
    setPreview({ anchor, state: { status: "loading", beatmapId } });
    const show = (state: BidPreviewState) => {
      if (lookupGeneration.current === generation)
        setPreview({ anchor, state });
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

  const slotUrl = `/api/admin/tournaments/${slug}/mappools/pools/${pool.id}/slots/${entry.category}/${entry.position}/comments`;
  const mapUrl = `/api/admin/tournaments/${slug}/mappools/entries/${entry.id}/beatmaps/${entry.beatmapId}/comments`;
  const url = tab === "slot" ? slotUrl : mapUrl;
  const activeCount = tab === "slot" ? slotCount : mapCount;
  const title = tab === "slot" ? tr("Slot comments") : tr("Map comments");
  const countLabel =
    tab === "slot"
      ? tr("Slot comments ({count})", { count: activeCount })
      : tr("Map comments ({count})", { count: activeCount });
  const scopeNote =
    tab === "slot"
      ? tr(
          "Scoped to {pool} · {slot}. Stays with this slot when the beatmap changes.",
          { pool: pool.name, slot: slotText },
        )
      : tr(
          "Scoped to BID {id} in this edition. Shared across slots and workbench.",
          { id: entry.beatmapId },
        );
  const headerTabs =
    slotAccess && mapAccess ? (
      <div
        className={styles.drawerScopeTabs}
        role="tablist"
        aria-label={tr("Comment scope")}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          const next: DiscussionTab = tab === "slot" ? "map" : "slot";
          onTabChange(next);
          (next === "slot" ? slotTabRef : mapTabRef).current?.focus();
        }}
      >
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
        <button
          ref={mapTabRef}
          type="button"
          role="tab"
          aria-selected={tab === "map"}
          tabIndex={tab === "map" ? 0 : -1}
          className={`secondary ${styles.drawerScopeTab}`}
          onClick={() => onTabChange("map")}
        >
          <span>{tr("Map comments")}</span>
          <span className={styles.drawerScopeCount} aria-hidden="true">
            {mapCount}
          </span>
        </button>
      </div>
    ) : undefined;

  return (
    <div className={`${styles.workbench} mappool-draft-discussion`}>
      <DiscussionDrawer
        id={id}
        map={{ ...entry, commentCount: activeCount }}
        badge={{
          label: slotText,
          category: entry.category,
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
        slideOver={slideOver}
        focusComposerTick={focusComposerTick}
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
        onClose={closePreview}
      />
    </div>
  );
}
