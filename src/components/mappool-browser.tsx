"use client";

import { useAppTranslations } from "@/i18n/shared";
import { mappoolDisplayName } from "@/lib/mappool-label";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { publicMappools } from "@/lib/mappool-reads";
import type { PublicMappoolReplays } from "@/lib/public-mappool-replays";
import {
  mappoolSlotOrder,
  compareMappoolSlots,
  fmPolicyName,
  slotLabel,
  formatBeatmapNumber as number,
} from "@/lib/mappool-model";
import { BeatmapActions } from "./beatmap-actions";
import { BeatmapCover } from "./beatmap-cover";
import { MapCardBand } from "./map-card-band";
import { MappoolView } from "./mappool-view";
import { MappoolReviewButton, type MappoolReviewViewer } from "./mappool-review-button";
import { PublicMappoolReplayButton } from "./public-mappool-replay-button";
import { WorkspaceTabs } from "./workspace-tabs";
import styles from "./public-mappools.module.css";
import {
  baseDifficulty,
  displayDifficulty,
  type DifficultyChoice,
  type DifficultyDisplay,
} from "@/lib/difficulty-display";
import {
  DifficultyControls,
  DifficultyReadout,
  DifficultyStatus,
} from "./difficulty-display";
type Pool = Awaited<ReturnType<typeof publicMappools>>[number];
type Entry = Pool["entries"][number];
function MapDetails({
  entry,
  pool,
  slug,
  previous,
  next,
  onMove,
  onClose,
  display,
  review,
}: {
  entry: Entry;
  pool: Pool;
  slug: string;
  previous?: Entry;
  next?: Entry;
  onMove: (id: string) => void;
  onClose: () => void;
  display: DifficultyDisplay;
  review?: ReactNode;
}) {
  const tr = useAppTranslations();

  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  useEffect(() => {
    const node = dialog.current!;
    const trigger = document.activeElement;
    node.showModal();
    return () => {
      node.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, []);
  const m = entry.metadata;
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
        <span className="eyebrow">
          {pool.name} / {slotLabel(entry.category, entry.position)}
        </span>
        <button
          className="secondary"
          type="button"
          onClick={onClose}
          aria-label={tr("Close map details")}
        >
          {tr("Close")}
        </button>
      </header>
      <div className="map-dialog-body" key={entry.id}>
        <div className="map-detail-identity">
          <BeatmapCover key={m.setId} setId={m.setId} />
          <div>
            <p className="eyebrow">{m.artist}</p>
            <h2 id={title}>{m.title}</h2>
            <p className="muted">
              [{m.difficulty}] · {m.mapper}
            </p>
          </div>
        </div>
        <DifficultyReadout display={display} />
        <dl className="map-detail-grid">
          {[
            ["Beatmap ID", entry.beatmapId],
            ["Beatmapset ID", m.setId],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{tr(String(label))}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {entry.source && (
          <p className="muted small">
            {tr("Historical source")}: {entry.source.editionName} ·{" "}
            {mappoolDisplayName(
              tr,
              entry.source.poolName,
              entry.source.poolId,
            )}{" "}
            · {entry.source.slot}
          </p>
        )}
        {entry.category === "FM" && pool.fmRestrictions.trim() !== "" && (
          <p className="notice">
            {fmPolicyName(pool.fmMode) ?? tr("FM policy not configured")}
            {`: ${pool.fmRestrictions}`}
          </p>
        )}
        <div className="actions">
          <BeatmapActions
            beatmapId={entry.beatmapId}
            setId={m.setId}
            searchTitle={m.title}
            downloadMirror={entry.downloadMirror}
          />
          <Link
            className="button secondary"
            href={`/tournaments/${slug}/mappools/${pool.id}#map-${entry.id}`}
            onClick={onClose}
          >
            {tr("Map permalink")}
          </Link>
          {review}
        </div>
      </div>
      <div className="map-dialog-navigation">
        <button
          className="secondary"
          type="button"
          disabled={!previous}
          onClick={() => previous && onMove(previous.id)}
        >
          {tr("Previous map")}
        </button>
        <button
          className="secondary"
          type="button"
          disabled={!next}
          onClick={() => next && onMove(next.id)}
        >
          {tr("Next map")}
        </button>
      </div>
    </dialog>
  );
}
export function MappoolBrowser({
  pool,
  slug,
  replays,
  reviewViewer,
  headingLevel = 2,
}: {
  pool: Pool;
  slug: string;
  replays?: PublicMappoolReplays;
  reviewViewer?: MappoolReviewViewer;
  headingLevel?: 2 | 4 | 5;
}) {
  const tr = useAppTranslations();
  function reviewAction(entry: Entry) {
    if (!reviewViewer || !pool.publishedAt) return null;
    return (
      <MappoolReviewButton
        endpoint={`/api/tournaments/${encodeURIComponent(slug)}/mappools/entries/${entry.id}/beatmaps/${entry.beatmapId}/reviews`}
        slot={slotLabel(entry.category, entry.position)}
        title={entry.metadata.title}
        difficulty={entry.metadata.difficulty}
        viewer={reviewViewer}
      />
    );
  }
  function replayAction(entry: Entry) {
    const replay = replays?.[entry.id];
    if (!replay) return null;
    return (
      <PublicMappoolReplayButton
        assetsUrl={`/api/tournaments/${encodeURIComponent(slug)}/mappools/${pool.id}/entries/${entry.id}/replay/${replay.replayId}`}
        beatmapMd5={replay.beatmapMd5}
        slot={slotLabel(entry.category, entry.position)}
        title={entry.metadata.title}
        difficulty={entry.metadata.difficulty}
      />
    );
  }
  const tabId = useId();
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("slot");
  const [view, setView] = useState("cards");
  const [selected, setSelected] = useState<string | null>(null);
  const [choice, setChoice] = useState<DifficultyChoice>({
    adjusted: false,
    fm: "",
  });
  const difficulty = (e: Entry, selection = choice) =>
    displayDifficulty(
      {
        beatmapId: e.beatmapId,
        category: e.category,
        base: baseDifficulty(e.metadata),
        ruleset: e.metadata.mode,
        attributes: e.metadata.attributes,
        snapshot: e.metadata.difficultySnapshot,
        checksum: e.metadata.checksum,
      },
      selection,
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
  const activeIndex = entries.findIndex((e) => e.id === selected);
  const active = entries[activeIndex];
  const baseStars = pool.entries.map(
    (e) => difficulty(e, { adjusted: false, fm: "" }).values.stars,
  );
  const mean =
    baseStars.length &&
    baseStars.every((value) => value !== null && Number.isFinite(value))
      ? baseStars.reduce<number>((sum, value) => sum + (value ?? 0), 0) /
        baseStars.length
      : null;
  return (
    <div className={`mappool-browse ${styles.browse}`}>
      <div className={`pool-summary ${styles.summary}`}>
        <span role="status">
          <strong>{entries.length}</strong> / {pool.entries.length}{" "}
          {tr(" released maps")}
        </span>
        {mean !== null && (
          <span>
            <strong>{number(mean, 2)} ★</strong> {tr(" average base SR")}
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
              setSelected(null);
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
              setSort(e.target.value);
              setSelected(null);
            }}
          >
            <option value="slot">{tr("Slot order")}</option>
            <option value="title">{tr("Song title")}</option>
            <option value="stars">{tr("SR")}</option>
          </select>
        </label>
        <div
          className={`event-pills map-view-control ${styles.viewControl}`}
          role="group"
          aria-label={tr("{value0}: map view", { value0: pool.name })}
        >
          {["cards", "compact"].map((value) => (
            <button
              className="secondary"
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => {
                setView(value);
                setSelected(null);
              }}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
                focusable="false"
              >
                {value === "cards" ? (
                  <>
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <path d="M3 12h18" />
                  </>
                ) : (
                  <>
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <path d="M3 9h18M3 15h18M9 3v18" />
                  </>
                )}
              </svg>
              {value === "cards" ? tr("Map cards") : tr("Compact table")}
            </button>
          ))}
        </div>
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
              setSelected(null);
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
            pool={{ ...pool, entries }}
            headingLevel={headingLevel}
            onSelect={setSelected}
            showCategoryLinks={false}
            preserveEntryOrder={sort !== "slot"}
            getDifficulty={difficulty}
            replayAction={replayAction}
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
                    bpm={values.bpm}
                    durationSeconds={values.duration}
                    cs={values.cs}
                    ar={values.ar}
                    od={values.od}
                    hp={values.hp}
                    mode={e.metadata.mode}
                    headingLevel={headingLevel}
                    openLabel={tr("View {value0}: {value1}", {
                      value0: slot,
                      value1: e.metadata.title,
                    })}
                    onOpen={() => setSelected(e.id)}
                    actions={replay}
                    bottomAction={reviewAction(e)}
                    chips={<DifficultyStatus display={d} />}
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
      {active && (
        <MapDetails
          entry={active}
          pool={pool}
          slug={slug}
          previous={entries[activeIndex - 1]}
          next={entries[activeIndex + 1]}
          onMove={setSelected}
          onClose={() => setSelected(null)}
          display={difficulty(active)}
          review={reviewAction(active)}
        />
      )}
    </div>
  );
}
