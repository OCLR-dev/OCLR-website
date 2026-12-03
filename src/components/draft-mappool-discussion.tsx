"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { slotLabel } from "@/lib/mappool-model";
import type { MappoolWorkspace } from "@/lib/mappool-reads";
import type { SelectionWorkspace } from "@/lib/mappool-workbench-reads";
import type { CandidatePreview } from "@/lib/mappool-write-contracts";
import { BidPreviewPopover, type BidPreviewState } from "./comment-bid-preview";
import { DiscussionDrawer, request } from "./mappool-discussion-panel";
import styles from "./mappool-workbench.module.css";

type Entry = MappoolWorkspace["entries"][number];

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

export function DraftMappoolDiscussion({
  id,
  slug,
  entry,
  entries,
  access,
  draft,
  slideOver = true,
  focusComposerTick = 0,
  onDraftChange,
  onCountChange,
  onStep,
  onClose,
}: {
  id: string;
  slug: string;
  entry: Entry;
  entries: Entry[];
  access: DraftDiscussionAccess;
  draft: string;
  slideOver?: boolean;
  focusComposerTick?: number;
  onDraftChange: (draft: string) => void;
  onCountChange: (beatmapId: number, count: number) => void;
  onStep?: (delta: -1 | 1) => void;
  onClose: () => void;
}) {
  const tr = useAppTranslations();
  const lookupGeneration = useRef(0);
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
      if (!access.writable) {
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

  const url = `/api/admin/tournaments/${slug}/mappools/entries/${entry.id}/beatmaps/${entry.beatmapId}/comments`;
  return (
    <div className={`${styles.workbench} mappool-draft-discussion`}>
      <DiscussionDrawer
        id={id}
        map={{ ...entry, commentCount: access.counts[entry.beatmapId] ?? 0 }}
        badge={{
          label: slotLabel(entry.category, entry.position),
          category: entry.category,
        }}
        readUrl={url}
        writeUrl={url}
        writable={access.writable}
        viewerId={access.viewerId}
        draft={draft}
        slideOver={slideOver}
        focusComposerTick={focusComposerTick}
        onDraftChange={onDraftChange}
        onCountChange={onCountChange}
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
