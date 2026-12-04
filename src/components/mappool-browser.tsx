"use client";

import { useAppTranslations } from "@/i18n/shared";

import { useId, useRef, useState } from "react";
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
import { MapCardBand } from "./map-card-band";
import { MappoolSpreadsheet } from "./mappool-spreadsheet";
import { MappoolView, type CompactMappoolSort } from "./mappool-view";
import { MappoolViewToggle, useMappoolView } from "./mappool-view-toggle";
import {
  MappoolReviewButton,
  type MappoolReviewMapItem,
  type MappoolReviewViewer,
} from "./mappool-review-button";
import { PublicMappoolReplayButton } from "./public-mappool-replay-button";
import { WorkspaceTabs } from "./workspace-tabs";
import styles from "./public-mappools.module.css";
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
}: {
  pool: Pool;
  slug: string;
  replays?: PublicMappoolReplays;
  reviewViewer?: MappoolReviewViewer;
  reviewSummaries?: MappoolReviewSummaries;
  headingLevel?: 2 | 4 | 5;
}) {
  const tr = useAppTranslations();
  const browser = useRef<HTMLDivElement>(null);

  const tabId = useId();
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("slot");
  const [compactSort, setCompactSort] = useState<CompactMappoolSort>({
    key: "slot",
    dir: "desc",
  });
  const view = useMappoolView(pool.id);
  const [choice, setChoice] = useState<DifficultyChoice>({
    adjusted: false,
    fm: "",
  });
  const difficulty = (e: Entry) =>
    displayMappoolDifficulty(
      {
        beatmapId: e.beatmapId,
        category: e.category,
        base: baseDifficulty(e.metadata),
        ruleset: e.metadata.mode,
        attributes: e.metadata.attributes,
        snapshot: e.metadata.difficultySnapshot,
        checksum: e.metadata.checksum,
      },
      choice,
    );
  const ordered = pool.entries.toSorted(compareMappoolSlots);
  const term = search.trim().toLocaleLowerCase();
  const entries = ordered.filter(
    (e) =>
      (!category || e.category === category) &&
      (!term ||
        [
          slotLabel(e.category, e.position),
          e.beatmapId,
          e.metadata.title,
          e.metadata.artist,
          e.metadata.mapper,
          e.metadata.difficulty,
        ]
          .join(" ")
          .toLocaleLowerCase()
          .includes(term)),
  );
  if (sort === "title")
    entries.sort((a, b) => a.metadata.title.localeCompare(b.metadata.title));
  if (sort === "stars")
    entries.sort(
      (a, b) =>
        (difficulty(b).values.stars ?? -Infinity) -
        (difficulty(a).values.stars ?? -Infinity),
    );

  const reviewItems: MappoolReviewMapItem[] = entries.map((entry) => {
    const summary = reviewSummaries?.[entry.id];
    const values = difficulty(entry).values;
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
  });

  function reviewAction(entry: Entry, showAverage = false) {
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
            ? `/api/tournaments/${encodeURIComponent(slug)}/mappools/${pool.id}/entries/${entry.id}/replay/${replay.replayId}`
            : undefined
        }
        beatmapMd5={replay?.beatmapMd5}
        slot={slotLabel(entry.category, entry.position)}
        title={entry.metadata.title}
        difficulty={entry.metadata.difficulty}
      />
    );
  }
  const stars = pool.entries.map((e) => difficulty(e).values.stars);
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
                setCompactSort({ key, dir: "desc" });
              }
            }}
          >
            <option value="slot">{tr("Slot order")}</option>
            <option value="title">{tr("Song title")}</option>
            <option value="stars">{tr("SR")}</option>
          </select>
        </label>
        <MappoolViewToggle poolId={pool.id} name={pool.name} view={view} />
      </div>
      <div className="map-browse-settings">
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
        {view === "spreadsheet" && entries.length > 0 && (
          <MappoolSpreadsheet
            name={pool.name}
            entries={entries.map((entry) => ({
              id: entry.id,
              slot: slotLabel(entry.category, entry.position),
              beatmapId: entry.beatmapId,
              title: entry.metadata.title,
              artist: entry.metadata.artist,
              difficulty: entry.metadata.difficulty,
              mapper: entry.metadata.mapper,
              values: difficulty(entry).values,
            }))}
          />
        )}
        {view === "compact" && entries.length > 0 && (
          <MappoolView
            pool={{ ...pool, entries }}
            headingLevel={headingLevel}
            showCategoryLinks={false}
            preserveEntryOrder={sort !== "slot"}
            sort={compactSort}
            onSortChange={setCompactSort}
            getDifficulty={difficulty}
            replayAction={(entry) => (
              <>
                {replayAction(entry)}
                {reviewAction(entry)}
              </>
            )}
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
              {entries.map((e) => {
                const slot = slotLabel(e.category, e.position);
                const d = difficulty(e),
                  values = d.values;
                const replay = replayAction(e);
                return (
                  <MapCardBand
                    key={e.id}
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
                    actions={replay}
                    bottomAction={reviewAction(e, true)}
                    note={
                      e.category === "FM" && (
                        <p className="map-fm-policy muted small">
                          {fmPolicyName(pool.fmMode) ??
                            tr("FM policy not configured")}
                        </p>
                      )
                    }
                  />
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
