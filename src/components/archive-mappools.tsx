"use client";

import { InfoNote } from "@/components/info-note";

import { BeatmapActions } from "./beatmap-actions";
import { BeatmapCover } from "./beatmap-cover";
import { BwsCardNote } from "./bws-card-note";
import {
  ArchivePoolStage,
  useArchivePoolStageFrames,
} from "./archive-pool-stage";
import stageCards from "./player-participated-tournaments.module.css";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  parseArchiveTitle,
  type ArchiveDisplayMap,
  type ArchiveDisplayPool,
} from "@/lib/archive-map-metadata";
import { formatBeatmapDuration } from "@/lib/mappool-model";
import { MapCardBand } from "./map-card-band";
import { CompactMappoolTable } from "./mappool-view";
import { MappoolViewToggle, useMappoolView } from "./mappool-view-toggle";
import styles from "./public-mappools.module.css";
import { WorkspaceTabs } from "./workspace-tabs";
import {
  displayDifficulty,
  type DifficultyChoice,
} from "@/lib/difficulty-display";
import {
  DifficultyControls,
  DifficultyReadout,
  DifficultyStatus,
} from "./difficulty-display";

type MapEntry = ArchiveDisplayMap;
function ArchiveMapDetails({
  map,
  stats,
  setId,
  originalSetId,
  beatmapMissing,
  previous,
  next,
  onMove,
  onClose,
}: {
  map: MapEntry;
  stats: React.ReactNode;
  setId: number | null | undefined;
  originalSetId: number | null | undefined;
  beatmapMissing?: boolean;
  previous?: MapEntry;
  next?: MapEntry;
  onMove: (slot: string) => void;
  onClose: () => void;
}) {
  const tr = useAppTranslations(),
    title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!,
      trigger = document.activeElement;
    node.showModal();
    return () => {
      node.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="map-dialog"
      aria-labelledby={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header>
        <span className="eyebrow">{map.slot}</span>
        <button
          type="button"
          className="secondary"
          aria-label={tr("Close map details")}
          onClick={onClose}
        >
          {tr("Close")}
        </button>
      </header>
      <div className="map-dialog-body">
        <div className="map-detail-identity">
          <BeatmapCover
            setId={setId}
            coverPath={map.coverPath}
            backgroundSetId={map.backgroundSetId}
            fallbackSetId={originalSetId}
          />
          <div>
            <h2 id={title}>{map.title ?? tr("Not recorded")}</h2>
            {map.artist && <p className="muted">{map.artist}</p>}
            {map.difficulty && (
              <p className="muted">
                {tr("Difficulty")}: {map.difficulty}
              </p>
            )}
            {map.mapper && !map.title?.includes(map.mapper) && (
              <p className="muted">
                {tr("Mapper")}: {map.mapper}
              </p>
            )}
          </div>
        </div>
        {stats}
        {map.backgroundSetId && (
          <p className="muted small">
            {tr("Alternative background")}:{" "}
            <a
              href={`https://osu.ppy.sh/beatmapsets/${map.backgroundSetId}`}
              aria-label={tr("Alternative background")}
              target="_blank"
              rel="noreferrer"
            >
              {tr("Source")}
            </a>
          </p>
        )}
        <BeatmapActions
          beatmapId={map.beatmapId}
          downloadMirror={map.downloadMirror}
          setId={setId}
          searchTitle={parseArchiveTitle(map.title)?.title ?? map.title}
          originalBeatmapId={map.originalId}
          originalSetId={originalSetId}
          beatmapMissing={beatmapMissing}
          preferOriginal={map.preferOriginal}
        />
        <div className="map-dialog-navigation">
          <button
            type="button"
            className="secondary"
            disabled={!previous}
            onClick={() => previous && onMove(previous.slot)}
          >
            {tr("Previous map")}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={!next}
            onClick={() => next && onMove(next.slot)}
          >
            {tr("Next map")}
          </button>
        </div>
      </div>
    </dialog>
  );
}
type Pool = ArchiveDisplayPool;
export function ArchiveMappools({
  pool,
  stages,
  artworkSetIds,
  missingBeatmapIds = [],
}: {
  pool: Pool;
  artworkSetIds: Record<number, number | null>;
  missingBeatmapIds?: number[];
  stages: { id: string; name: string; artwork: string[]; href: string }[];
}) {
  const tr = useAppTranslations(),
    tabId = useId();
  const nav = useRef<HTMLElement>(null);
  const stageFrames = useArchivePoolStageFrames(stages);
  useEffect(() => {
    const strip = nav.current;
    const active = strip?.querySelector('[aria-current="page"]');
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
    [sort, setSort] = useState("slot"),
    [selected, setSelected] = useState<string | null>(null);
  const [choice, setChoice] = useState<DifficultyChoice>({
    adjusted: false,
    fm: "",
  });
  const difficulty = (m: MapEntry) =>
    displayDifficulty(
      {
        beatmapId: m.beatmapId,
        category: m.slot.replace(/\d+$/, ""),
        historical: true,
        snapshot: m.difficultySnapshot,
        base: {
          stars: m.stars,
          bpm: m.bpm,
          duration: m.drainSeconds,
          ar: m.ar,
          od: m.od,
          cs: m.cs,
          hp: m.hp ?? null,
        },
      },
      choice,
    );
  // Preserve source order and literal titles; archive stats are not live osu! metadata.
  const mods = [...new Set(pool.maps.map((m) => m.slot.replace(/\d+$/, "")))];
  const query = search.trim().toLocaleLowerCase();
  const maps = pool.maps.filter(
    (m) =>
      (mod === "all" || m.slot.replace(/\d+$/, "") === mod) &&
      (!query ||
        [
          m.slot,
          m.title,
          m.artist,
          m.difficulty,
          m.mapper,
          m.beatmapId,
          m.originalId,
        ]
          .filter((v) => v !== null)
          .join(" ")
          .toLocaleLowerCase()
          .includes(query)),
  );
  if (sort === "title")
    maps.sort((a, b) => (a.title ?? "").localeCompare(b.title ?? ""));
  if (sort === "stars")
    maps.sort(
      (a, b) =>
        (difficulty(b).values.stars ?? -Infinity) -
        (difficulty(a).values.stars ?? -Infinity),
    );
  const activeIndex = maps.findIndex((m) => m.slot === selected);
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
  const active = maps[activeIndex];
  const activeArtwork = active ? artwork(active) : null;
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
        className={`archive-pool-stages ${stageCards.row}`}
        aria-label={tr("Mappool stages")}
        data-filtered
      >
        {stages.map((s) => (
          <ArchivePoolStage
            key={s.id}
            name={s.name}
            href={s.href}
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
              setSort(e.target.value);
              setSelected(null);
            }}
          >
            <option value="slot">{tr("Slot order")}</option>
            <option value="title">{tr("Song title")}</option>
            <option value="stars">{tr("SR")}</option>
          </select>
        </label>
        <MappoolViewToggle
          poolId={pool.id}
          name={pool.name}
          view={view}
          onChange={() => setSelected(null)}
        />
      </div>
      <div className="map-browse-settings">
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
            poolId={pool.id}
            name={pool.name}
            onSelect={setSelected}
            entries={maps.map((m) => {
              const { setId, originalSetId, beatmapMissing } = artwork(m);
              const display = difficulty(m);
              const parsed = parseArchiveTitle(m.title);
              return {
                id: m.slot,
                slot: m.slot,
                category: m.slot.replace(/\d+$/, ""),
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
                },
                values: display.values,
                display,
                openLabel: tr("View {value0}: {value1}", {
                  value0: m.slot,
                  value1: m.title ?? tr("Not recorded"),
                }),
                note: supplemented(m, true),
              };
            })}
          />
        ) : (
          <ol className="archive-map-cards map-card-grid">
            {maps.map((m) => {
              const { setId, originalSetId, beatmapMissing } = artwork(m);
              const d = difficulty(m),
                values = d.values;
              const parsed = parseArchiveTitle(m.title);
              return (
                <MapCardBand
                  as="li"
                  className="archive-map-item"
                  key={m.slot}
                  id={`map-${m.slot}`}
                  dataCategory={m.slot.replace(/\d+$/, "")}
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
                  bpm={values.bpm}
                  durationSeconds={values.duration}
                  cs={values.cs}
                  ar={values.ar}
                  od={values.od}
                  hp={values.hp}
                  chips={<DifficultyStatus display={d} />}
                  headingLevel={3}
                  openLabel={tr("View {value0}: {value1}", {
                    value0: m.slot,
                    value1: m.title ?? tr("Not recorded"),
                  })}
                  onOpen={() => setSelected(m.slot)}
                  note={supplemented(m)}
                />
              );
            })}
          </ol>
        )}
      </div>
      {active && activeArtwork && (
        <ArchiveMapDetails
          map={active}
          setId={activeArtwork.setId}
          originalSetId={activeArtwork.originalSetId}
          beatmapMissing={activeArtwork.beatmapMissing}
          stats={
            <>
              <DifficultyReadout display={difficulty(active)} />
              {active.difficultySnapshot && (
                <details>
                  <summary>{tr("Recorded historical values")}</summary>
                  <p>
                    {active.stars ?? "—"} ★ · {active.bpm ?? "—"} {tr("BPM")} ·{" "}
                    {formatBeatmapDuration(active.drainSeconds)} · {tr("AR")}{" "}
                    {active.ar ?? "—"} / {tr("OD")} {active.od ?? "—"} /{" "}
                    {tr("CS")} {active.cs ?? "—"}
                  </p>
                </details>
              )}
              {supplemented(active)}
            </>
          }
          previous={maps[activeIndex - 1]}
          next={maps[activeIndex + 1]}
          onMove={setSelected}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
