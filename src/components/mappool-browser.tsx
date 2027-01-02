"use client";

import { useAppTranslations } from "@/i18n/shared";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { publicMappools } from "@/lib/mappool-reads";
import type { MappoolReviewSummaries } from "@/lib/mappool-reviews";
import type { PublicMappoolReplays } from "@/lib/public-mappool-replays";
import {
  mappoolSlotOrder,
  compareMappoolSlots,
  fmPolicyName,
  slotLabel,
  formatBeatmapNumber as number,
} from "@/lib/mappool-model";
import { mappoolReviewShareHref } from "@/lib/mappool-deep-link";
import { selectMappoolBrowseEntries } from "@/lib/mappool-browse-model";
import { MapCardBand } from "./map-card-band";
import { MappoolView, type CompactMappoolSort } from "./mappool-view";
import { useMappoolView } from "./mappool-view-toggle";
import {
  MappoolReviewButton,
  MappoolReviewPanel,
  MappoolReviewTrigger,
  type MappoolReviewMapItem,
  type MappoolReviewViewer,
} from "./mappool-review-button";
import { PublicMappoolReplayButton } from "./public-mappool-replay-button";
import { WorkspaceTabs } from "./workspace-tabs";
import styles from "./public-mappools.module.css";
import reviewStyles from "./mappool-review.module.css";
import {
  baseDifficulty,
  displayMappoolDifficulty,
  type DifficultyChoice,
} from "@/lib/difficulty-display";
import { DifficultyControls } from "./difficulty-display";

type Pool = Awaited<ReturnType<typeof publicMappools>>[number];
type Entry = Pool["entries"][number];

export function MappoolBrowser({
  pool,
  slug,
  replays,
  reviewViewer,
  reviewSummaries,
  headingLevel = 2,
  focusEntryId,
  openReviewInitially = false,
}: {
  pool: Pool;
  slug: string;
  replays?: PublicMappoolReplays;
  reviewViewer?: MappoolReviewViewer;
  reviewSummaries?: MappoolReviewSummaries;
  headingLevel?: 2 | 4 | 5;
  focusEntryId?: string;
  openReviewInitially?: boolean;
}) {
  const tr = useAppTranslations();
  const router = useRouter();
  const browser = useRef<HTMLDivElement>(null);

  const tabId = useId();
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("slot");
  const [openReview, setOpenReview] = useState<string | null>(
    openReviewInitially ? (focusEntryId ?? null) : null,
  );
  const [autoFocusReview, setAutoFocusReview] = useState<string | null>(null);
  useEffect(() => {
    if (!openReview) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      const entryId = openReview;
      setOpenReview(null);
      setAutoFocusReview(null);
      requestAnimationFrame(() => {
        document
          .getElementById(`map-${entryId}-review-trigger`)
          ?.focus({ preventScroll: true });
      });
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [openReview]);
  const [compactSort, setCompactSort] = useState<CompactMappoolSort>({
    key: "slot",
    dir: "asc",
  });
  const view = useMappoolView(pool.id);
  const locatedEntry = useRef(false);
  useEffect(() => {
    if (!focusEntryId || locatedEntry.current) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(`map-${focusEntryId}`);
      if (!target) return;
      locatedEntry.current = true;
      target.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusEntryId]);
  const [choice, setChoice] = useState<DifficultyChoice>({
    adjusted: true,
    fm: "",
  });
  const { orderedEntries, difficultyByEntry, stars } = useMemo(() => {
    const maps = pool.entries.map((entry) => {
      const { metadata, category, beatmapId, position } = entry;
      return {
        entry,
        category,
        title: metadata.title,
        searchText: [
          slotLabel(category, position),
          beatmapId,
          metadata.title,
          metadata.artist,
          metadata.mapper,
          metadata.difficulty,
        ]
          .join(" ")
          .toLocaleLowerCase(),
        difficulty: displayMappoolDifficulty(
          {
            beatmapId,
            category,
            base: baseDifficulty(metadata),
            ruleset: metadata.mode,
            attributes: metadata.attributes,
            snapshot: metadata.difficultySnapshot,
            checksum: metadata.checksum,
          },
          choice,
        ),
      };
    });
    return {
      orderedEntries: maps.toSorted((a, b) =>
        compareMappoolSlots(a.entry, b.entry),
      ),
      difficultyByEntry: new Map(
        maps.map(({ entry, difficulty }) => [entry, difficulty]),
      ),
      stars: maps.map(({ difficulty }) => difficulty.values.stars),
    };
  }, [pool.entries, choice]);
  const difficulty = (entry: Entry) => difficultyByEntry.get(entry)!;
  const entries = selectMappoolBrowseEntries(orderedEntries, {
    category: category || null,
    search,
    sort,
  });

  const reviewItems: MappoolReviewMapItem[] = entries.map(
    ({ entry, difficulty }) => {
      const summary = reviewSummaries?.[entry.id];
      const values = difficulty.values;
      return {
        endpoint: `/api/tournaments/${encodeURIComponent(slug)}/mappools/entries/${entry.id}/beatmaps/${entry.beatmapId}/reviews`,
        slot: slotLabel(entry.category, entry.position),
        title: entry.metadata.title,
        difficulty: entry.metadata.difficulty,
        artist: entry.metadata.artist,
        mapper: entry.metadata.mapper,
        beatmapId: entry.beatmapId,
        setId: entry.metadata.setId,
        stars: values.stars,
        bpm: values.bpm,
        durationSeconds: values.duration,
        maxCombo: entry.metadata.maxCombo,
        summary: summary?.beatmapId === entry.beatmapId ? summary : undefined,
      };
    },
  );

  function reviewSummary(entry: Entry) {
    const summary = reviewSummaries?.[entry.id];
    return summary?.beatmapId === entry.beatmapId ? summary : undefined;
  }

  function reviewAction(entry: Entry, showAverage = false, autoOpen = false) {
    if (!reviewViewer || !pool.publishedAt) return null;
    const summary = reviewSummaries?.[entry.id];
    const values = difficulty(entry).values;
    return (
      <MappoolReviewButton
        endpoint={`/api/tournaments/${encodeURIComponent(slug)}/mappools/entries/${entry.id}/beatmaps/${entry.beatmapId}/reviews`}
        slot={slotLabel(entry.category, entry.position)}
        title={entry.metadata.title}
        difficulty={entry.metadata.difficulty}
        artist={entry.metadata.artist}
        mapper={entry.metadata.mapper}
        beatmapId={entry.beatmapId}
        setId={entry.metadata.setId}
        stars={values.stars}
        bpm={values.bpm}
        durationSeconds={values.duration}
        maxCombo={entry.metadata.maxCombo}
        viewer={reviewViewer}
        summary={summary?.beatmapId === entry.beatmapId ? summary : undefined}
        maps={reviewItems}
        showAverage={showAverage}
        autoOpen={autoOpen}
        slug={slug}
        portalHost={browser}
      />
    );
  }

  function replayAction(entry: Entry) {
    if (!replays) return null;
    const replay = replays[entry.id];
    return (
      <PublicMappoolReplayButton
        assetsUrl={
          replay
            ? `/api/tournaments/${encodeURIComponent(slug)}/mappools/${pool.id}/entries/${entry.id}/replay/${replay.replayId ?? "auto"}`
            : undefined
        }
        autoPreview={replay?.replayId === null}
        beatmapMd5={replay?.beatmapMd5}
        playerName={replay?.playerName}
        slot={slotLabel(entry.category, entry.position)}
        title={entry.metadata.title}
        difficulty={entry.metadata.difficulty}
      />
    );
  }
  const mean =
    stars.length &&
    stars.every((value) => value !== null && Number.isFinite(value))
      ? stars.reduce<number>((sum, value) => sum + (value ?? 0), 0) /
        stars.length
      : null;
  return (
    <div ref={browser} className={`mappool-browse ${styles.browse}`}>
      <div className={`pool-summary ${styles.summary}`}>
        <span role="status">
          <strong>{entries.length}</strong> / {pool.entries.length}{" "}
          {tr(" released maps")}
        </span>
        {mean !== null && (
          <span>
            <strong>{number(mean, 2)} ★</strong>{" "}
            {choice.adjusted ? tr("average modded SR") : tr(" average base SR")}
          </span>
        )}
      </div>
      <div className={`map-browse-toolbar ${styles.toolbar}`}>
        <label className={`field map-search ${styles.search}`}>
          <span className="sr-only">
            {tr("Search ")}
            {pool.name}
          </span>
          <input
            type="search"
            value={search}
            placeholder={tr("Title, artist, mapper or slot")}
            onChange={(e) => {
              setSearch(e.target.value);
            }}
          />
        </label>
        <label className="field map-sort">
          <span className="sr-only">
            {tr("Sort ")}
            {pool.name}
          </span>
          <select
            value={sort}
            onChange={(e) => {
              const key = e.target.value;
              setSort(key);
              if (key === "slot" || key === "title" || key === "stars") {
                setCompactSort({
                  key,
                  dir: key === "slot" ? "asc" : "desc",
                });
              }
            }}
          >
            <option value="slot">{tr("Slot order")}</option>
            <option value="title">{tr("Song title")}</option>
            <option value="stars">{tr("SR")}</option>
          </select>
        </label>
      </div>
      <div className={`map-browse-settings ${styles.settings}`}>
        <div className={styles.modTabs}>
          <WorkspaceTabs
            id={tabId}
            label={tr("{value0}: mod filter", { value0: pool.name })}
            appearance="line"
            value={category}
            onChange={(value) => {
              setCategory(value);
            }}
            items={[
              { value: "", label: tr("All mods") },
              ...mappoolSlotOrder
                .filter((c) => pool.entries.some((e) => e.category === c))
                .map((c) => ({ value: c, label: c, literal: true })),
            ]}
          />
        </div>
        <DifficultyControls
          choice={choice}
          onChange={setChoice}
          hasFM={pool.entries.some((e) => e.category === "FM")}
        />
      </div>
      <div
        id={`${tabId}-panel`}
        role="tabpanel"
        aria-labelledby={`${tabId}-${category}`}
      >
        {view === "compact" && entries.length > 0 && (
          <MappoolView
            pool={{ ...pool, entries: entries.map(({ entry }) => entry) }}
            headingLevel={headingLevel}
            preserveEntryOrder={sort !== "slot"}
            sort={compactSort}
            onSortChange={setCompactSort}
            getDifficulty={difficulty}
            replayAction={(entry) => {
              const replay = replayAction(entry);
              const review = reviewAction(
                entry,
                false,
                openReviewInitially && focusEntryId === entry.id,
              );
              if (!replay && !review) return null;
              return (
                <>
                  {replay}
                  {review}
                </>
              );
            }}
          />
        )}
        {view === "cards" && (
          <>
            {pool.fmRestrictions.trim() !== "" &&
              pool.entries.some((e) => e.category === "FM") && (
                <p className="map-values-note muted small">
                  {fmPolicyName(pool.fmMode) ?? tr("FM policy not configured")}
                  {`: ${pool.fmRestrictions}`}
                </p>
              )}
            <div className="map-card-grid">
              {entries.map(({ entry: e, difficulty: d }) => {
                const slot = slotLabel(e.category, e.position);
                const values = d.values;
                const replay = replayAction(e);
                const panelId = `map-${e.id}-review`;
                const triggerId = `${panelId}-trigger`;
                const isReviewOpen = openReview === e.id;
                const summary = reviewSummary(e);
                return (
                  <div
                    className={`map-card-review-stack ${reviewStyles.reviewStack}`}
                    key={e.id}
                  >
                    <MapCardBand
                      className={replay ? styles.withReplay : undefined}
                      id={`map-${e.id}`}
                      dataCategory={e.category}
                      slot={slot}
                      title={e.metadata.title}
                      artist={e.metadata.artist}
                      difficulty={e.metadata.difficulty}
                      mapper={e.metadata.mapper}
                      beatmapId={e.beatmapId}
                      downloadMirror={e.downloadMirror}
                      setId={e.metadata.setId}
                      stars={values.stars}
                      starChange={d.starChange}
                      bpm={values.bpm}
                      durationSeconds={values.duration}
                      cs={values.cs}
                      ar={values.ar}
                      od={values.od}
                      hp={values.hp}
                      showMode={false}
                      headingLevel={headingLevel}
                      openLabel={tr("View {value0}: {value1}", {
                        value0: slot,
                        value1: e.metadata.title,
                      })}
                      chips={
                        e.suggester ? (
                          <span className="map-card-suggester">
                            <span className="map-card-suggester-label">
                              {tr("Suggester")}
                            </span>
                            <span className="map-card-suggester-name">
                              {e.suggester}
                            </span>
                          </span>
                        ) : undefined
                      }
                      actions={replay}
                      bottomAction={
                        reviewViewer && pool.publishedAt ? (
                          <MappoolReviewTrigger
                            slot={slot}
                            summary={summary}
                            expanded={isReviewOpen}
                            controls={panelId}
                            triggerId={triggerId}
                            onToggle={() => {
                              const next = isReviewOpen ? null : e.id;
                              setOpenReview(next);
                              setAutoFocusReview(next);
                            }}
                          />
                        ) : undefined
                      }
                      note={
                        e.category === "FM" && (
                          <p className="map-fm-policy muted small">
                            {fmPolicyName(pool.fmMode) ??
                              tr("FM policy not configured")}
                          </p>
                        )
                      }
                    />
                    {reviewViewer && pool.publishedAt && isReviewOpen ? (
                      <div
                        className={`map-card-review-dropdown ${reviewStyles.reviewDropdown}`}
                        id={panelId}
                      >
                        <MappoolReviewPanel
                          endpoint={`/api/tournaments/${encodeURIComponent(slug)}/mappools/entries/${e.id}/beatmaps/${e.beatmapId}/reviews`}
                          title={e.metadata.title}
                          slot={slot}
                          viewer={reviewViewer}
                          summary={summary}
                          autoFocusComposer={autoFocusReview === e.id}
                          shareHref={mappoolReviewShareHref(slug, {
                            beatmapId: e.beatmapId,
                            slot,
                          })}
                          onChange={() => router.refresh()}
                        />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </>
        )}
        {!entries.length && (
          <p className="notice">
            {pool.entries.length
              ? tr("No beatmaps match these filters.")
              : tr("No beatmaps have been released for this pool.")}
          </p>
        )}
      </div>
    </div>
  );
}
