"use client";

import { InfoNote } from "@/components/info-note";

import { BwsCardNote } from "./bws-card-note";
import {
  ArchivePoolStage,
  useArchivePoolStageFrames,
} from "./archive-pool-stage";
import stageCards from "./player-participated-tournaments.module.css";
import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  parseArchiveTitle,
  type ArchiveDisplayMap,
  type ArchiveDisplayPool,
} from "@/lib/archive-map-metadata";
import { MapCardBand } from "./map-card-band";
import { CompactMappoolTable, type CompactMappoolSort } from "./mappool-view";
import {
  selectMappool,
  useMappoolSelection,
  useMappoolView,
} from "./mappool-view-toggle";
import { ArchiveBeatmapCacheButton } from "./mappool-beatmap-cache";
import { PublicMappoolReplayButton } from "./public-mappool-replay-button";
import styles from "./public-mappools.module.css";
import { WorkspaceTabs } from "./workspace-tabs";
import {
  displayMappoolDifficulty,
  type DifficultyChoice,
} from "@/lib/difficulty-display";
import { DifficultyControls } from "./difficulty-display";
import { publicMappoolReferences } from "@/lib/public-url-aliases";
import { selectMappoolBrowseEntries } from "@/lib/mappool-browse-model";
import {
  findMappoolDeepLinkTarget,
  type MappoolDeepLinkInput,
} from "@/lib/mappool-deep-link";

type MapEntry = ArchiveDisplayMap;
type Pool = ArchiveDisplayPool;
type ArchiveMappoolProps = {
  pool: Pool;
  manageCacheFor?: string;
  previews?: Record<number, { assetsUrl: string; beatmapMd5: string | null }>;
  referenceFor?: (id: string) => string;
  artworkSetIds: Record<number, number | null>;
  missingBeatmapIds?: number[];
  stages: { id: string; name: string; artwork: string[] }[];
  focusSlot?: string;
};

/** All published archive pools are already loaded; selection only changes the URL. */
export function ArchiveMappoolCollection({
  pools,
  initialPoolId,
  deepLink,
  ...props
}: Omit<ArchiveMappoolProps, "pool" | "missingBeatmapIds" | "focusSlot"> & {
  pools: { pool: Pool; urlName?: string; missingBeatmapIds: number[] }[];
  initialPoolId?: string;
  deepLink?: MappoolDeepLinkInput;
}) {
  const references = publicMappoolReferences(
    pools.map(({ pool, urlName }) => ({ id: pool.id, name: urlName })),
  );
  const requestedPoolId = initialPoolId
    ? references.resolve(initialPoolId)
    : undefined;
  const target = findMappoolDeepLinkTarget(
    pools.map(({ pool }) => ({
      id: pool.id,
      entries: pool.maps.map((map) => ({
        id: map.slot,
        slot: map.slot,
        beatmapId: map.beatmapId,
      })),
    })),
    deepLink ?? {},
    requestedPoolId,
  );
  const selectedPool = useMappoolSelection(
    pools.map(({ pool }) => pool.id),
    references,
    requestedPoolId ? initialPoolId : target?.poolId,
  );
  const active = pools.find(({ pool }) => pool.id === selectedPool) ?? pools[0];
  return active ? (
    <ArchiveMappools
      {...props}
      pool={active.pool}
      missingBeatmapIds={active.missingBeatmapIds}
      referenceFor={references.referenceFor}
      focusSlot={target?.poolId === active.pool.id ? target.entryId : undefined}
    />
  ) : null;
}

export function ArchiveMappools({
  manageCacheFor,
  previews,
  pool,
  referenceFor = (id) => id,
  stages,
  artworkSetIds,
  missingBeatmapIds = [],
  focusSlot,
}: ArchiveMappoolProps) {
  const tr = useAppTranslations(),
    tabId = useId();
  const nav = useRef<HTMLElement>(null);
  const stageFrames = useArchivePoolStageFrames(stages);
  const locatedEntry = useRef(false);
  useEffect(() => {
    if (!focusSlot || locatedEntry.current) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(`map-${focusSlot}`);
      if (!target) return;
      locatedEntry.current = true;
      target.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusSlot]);
  useEffect(() => {
    const strip = nav.current;
    const active = strip?.querySelector('[aria-pressed="true"]');
    if (!strip || !active) return;
    const item = active.getBoundingClientRect(),
      bounds = strip.getBoundingClientRect();
    if (item.left < bounds.left) strip.scrollLeft += item.left - bounds.left;
    else if (item.right > bounds.right)
      strip.scrollLeft += item.right - bounds.right;
  }, [pool.id]);
  const view = useMappoolView(pool.id);
  const [mod, setMod] = useState("all"),
    [search, setSearch] = useState(""),
    [sort, setSort] = useState("slot");
  const [compactSort, setCompactSort] = useState<CompactMappoolSort>({
    key: "slot",
    dir: "asc",
  });
  const [choice, setChoice] = useState<DifficultyChoice>({
    adjusted: true,
    fm: "",
  });
  const replayAction = (map: MapEntry) => {
    const preview = map.beatmapId ? previews?.[map.beatmapId] : undefined;
    return (
      <>
        <PublicMappoolReplayButton
          {...preview}
          autoPreview={!!preview}
          slot={map.slot}
          title={map.title ?? tr("Not recorded")}
          difficulty={map.difficulty ?? ""}
        />
        {manageCacheFor && !!map.beatmapId && (
          <ArchiveBeatmapCacheButton
            key={manageCacheFor + ":" + map.beatmapId}
            edition={manageCacheFor}
            beatmapId={map.beatmapId}
            slot={map.slot}
          />
        )}
      </>
    );
  };
  // Preserve source order and literal titles; archive stats are not live osu! metadata.
  const orderedEntries = useMemo(
    () =>
      pool.maps.map((entry) => {
        const category = entry.slot.replace(/\d+$/, "");
        return {
          entry,
          category,
          title: entry.title ?? "",
          searchText: [
            entry.slot,
            entry.title,
            entry.artist,
            entry.difficulty,
            entry.mapper,
            entry.beatmapId,
            entry.originalId,
          ]
            .filter((value) => value !== null)
            .join(" ")
            .toLocaleLowerCase(),
          difficulty: displayMappoolDifficulty(
            {
              beatmapId: entry.beatmapId,
              category,
              historical: true,
              snapshot: entry.difficultySnapshot,
              base: {
                stars: entry.stars,
                bpm: entry.bpm,
                duration: entry.drainSeconds,
                ar: entry.ar,
                od: entry.od,
                cs: entry.cs,
                hp: entry.hp ?? null,
              },
            },
            choice,
          ),
        };
      }),
    [pool.maps, choice],
  );
  const mods = [...new Set(orderedEntries.map(({ category }) => category))];
  const maps = selectMappoolBrowseEntries(orderedEntries, {
    category: mod === "all" ? null : mod,
    search,
    sort,
  });
  const artwork = (m: MapEntry) => {
    const originalSetId = m.originalId
      ? (artworkSetIds[m.originalId] ?? null)
      : null;
    return {
      beatmapMissing: !!m.beatmapId && missingBeatmapIds.includes(m.beatmapId),
      setId:
        m.beatmapSetId ??
        (m.preferOriginal
          ? originalSetId
          : m.beatmapId
            ? (artworkSetIds[m.beatmapId] ?? null)
            : null),
      originalSetId,
    };
  };
  const fieldLabels = {
    title: tr("Song title"),
    artist: tr("Artist"),
    difficulty: tr("Difficulty"),
    mapper: tr("Mapper"),
    stars: tr("SR"),
    bpm: tr("BPM"),
    drainSeconds: tr("Length"),
    cs: tr("CS"),
    ar: tr("AR"),
    od: tr("OD"),
    hp: tr("HP"),
  };
  const supplemented = (m: MapEntry, compact = false) => {
    if (!m.supplemented?.length && !m.archivalSource) return null;
    const Note = compact ? Fragment : InfoNote;
    const content = (
      <>
        {!!m.supplemented?.length && (
          <Note>
            <p className="muted small">
              {tr(
                "Missing archive fields supplemented with current osu! base metadata (no mods): {fields}.",
                {
                  fields: m.supplemented
                    .map((field) => fieldLabels[field])
                    .join(", "),
                },
              )}{" "}
              <a href={m.metadataSource} target="_blank" rel="noreferrer">
                {tr("Source")}
              </a>{" "}
              <time dateTime={m.metadataFetchedAt}>
                {m.metadataFetchedAt?.slice(0, 10)}
              </time>
            </p>
          </Note>
        )}
        {m.archivalSource && (
          <Note>
            <p className="muted small">
              {tr("Historical source")}:{" "}
              {m.archivalSupplemented
                ?.map((field) => fieldLabels[field])
                .join(", ")}{" "}
              <a href={m.archivalSource} target="_blank" rel="noreferrer">
                {tr("Source")}
              </a>
            </p>
          </Note>
        )}
      </>
    );
    return compact ? (
      <div className="archive-map-credits">
        <BwsCardNote label={tr("Notes")}>{content}</BwsCardNote>
      </div>
    ) : (
      content
    );
  };
  return (
    <div className={`archive-pools mappool-browse ${styles.browse}`}>
      <nav
        ref={nav}
        className={`archive-pool-stages ${stageCards.row} ${styles.stageSwitch}`}
        aria-label={tr("Mappool stages")}
        data-filtered
      >
        {stages.map((s) => (
          <ArchivePoolStage
            key={s.id}
            name={s.name}
            onSelect={() => selectMappool(referenceFor(s.id), view)}
            frame={stageFrames.get(s.id)}
            current={s.id === pool.id}
          />
        ))}
      </nav>
      <div className={`map-browse-toolbar ${styles.toolbar}`}>
        <label className={`field map-search ${styles.search}`}>
          <span className="sr-only">{tr("Search maps")}</span>
          <input
            type="search"
            placeholder={tr("Title, mapper, slot or beatmap ID")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className="field map-sort">
          <span className="sr-only">
            {tr("Sort ")}
            {pool.name}
          </span>
          <select
            aria-label={`${tr("Sort ")}${pool.name}`}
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
            label={tr("Mod filter")}
            appearance="line"
            value={mod}
            onChange={setMod}
            items={[
              { value: "all", label: tr("All mods") },
              ...mods.map((value) => ({ value, label: value })),
            ]}
          />
        </div>
        <DifficultyControls
          choice={choice}
          onChange={setChoice}
          hasFM={pool.maps.some((m) => /^FM\d*$/.test(m.slot))}
        />
      </div>
      <div
        id={`${tabId}-panel`}
        role="tabpanel"
        aria-labelledby={`${tabId}-${mod}`}
        tabIndex={0}
      >
        <h2 className="sr-only">{pool.name}</h2>
        {maps.length === 0 ? (
          <p className="notice">{tr("No maps match these filters.")}</p>
        ) : view === "compact" ? (
          <CompactMappoolTable
            sort={compactSort}
            onSortChange={setCompactSort}
            poolId={pool.id}
            name={pool.name}
            entries={maps.map(({ entry: m, category, difficulty: display }) => {
              const { setId, originalSetId, beatmapMissing } = artwork(m);
              const parsed = parseArchiveTitle(m.title);
              return {
                id: m.slot,
                slot: m.slot,
                category,
                title: parsed?.title ?? m.title ?? tr("Not recorded"),
                artist: parsed?.artist ?? m.artist,
                difficulty: parsed?.difficulty ?? m.difficulty,
                mapper: parsed?.mapper ?? m.mapper,
                cover: {
                  setId,
                  coverPath: m.coverPath,
                  backgroundSetId: m.backgroundSetId,
                  fallbackSetId: originalSetId,
                },
                actions: {
                  beatmapId: m.beatmapId,
                  downloadMirror: m.downloadMirror,
                  setId,
                  searchTitle: parsed?.title ?? m.title,
                  originalBeatmapId: m.originalId,
                  originalSetId,
                  beatmapMissing,
                  preferOriginal: m.preferOriginal,
                  extra: replayAction(m),
                },
                values: display.values,
                display,
                note: supplemented(m, true),
              };
            })}
          />
        ) : (
          <ol className="archive-map-cards map-card-grid">
            {maps.map(({ entry: m, category, difficulty: d }) => {
              const { setId, originalSetId, beatmapMissing } = artwork(m);
              const values = d.values;
              const parsed = parseArchiveTitle(m.title);
              return (
                <MapCardBand
                  as="li"
                  className="archive-map-item"
                  key={m.slot}
                  id={`map-${m.slot}`}
                  dataCategory={category}
                  slot={m.slot}
                  title={parsed?.title ?? m.title ?? tr("Not recorded")}
                  searchTitle={parsed?.title ?? m.title}
                  artist={parsed?.artist ?? m.artist}
                  difficulty={parsed?.difficulty ?? m.difficulty}
                  mapper={parsed?.mapper ?? m.mapper}
                  beatmapId={m.beatmapId}
                  downloadMirror={m.downloadMirror}
                  setId={setId}
                  coverPath={m.coverPath}
                  backgroundSetId={m.backgroundSetId}
                  originalBeatmapId={m.originalId}
                  originalSetId={originalSetId}
                  beatmapMissing={beatmapMissing}
                  preferOriginal={m.preferOriginal}
                  stars={values.stars}
                  starChange={d.starChange}
                  bpm={values.bpm}
                  durationSeconds={values.duration}
                  cs={values.cs}
                  ar={values.ar}
                  od={values.od}
                  hp={values.hp}
                  headingLevel={3}
                  openLabel={tr("View {value0}: {value1}", {
                    value0: m.slot,
                    value1: m.title ?? tr("Not recorded"),
                  })}
                  actions={replayAction(m)}
                  note={supplemented(m)}
                />
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
