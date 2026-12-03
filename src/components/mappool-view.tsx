"use client";

import { useAppTranslations } from "@/i18n/shared";
import {
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import type { publicMappools } from "@/lib/mappool-reads";
import { beatmapActionLinks } from "@/lib/beatmap-links";
import { copyTextToClipboard } from "@/lib/clipboard";
import {
  mappoolSlotOrder,
  type DifficultyValues,
  categoryNames,
  fmModeNames,
  slotLabel,
  formatBeatmapDuration,
  formatBeatmapNumber,
} from "@/lib/mappool-model";
import { BeatmapCover } from "./beatmap-cover";
import { BeatmapActions } from "./beatmap-actions";
import {
  baseDifficulty,
  type DifficultyDisplay,
} from "@/lib/difficulty-display";
import { MarqueeText } from "./marquee-text";
import styles from "./mappool-view.module.css";

type Pool = Awaited<ReturnType<typeof publicMappools>>[number];
type Entry = Pool["entries"][number];

export type CompactMappoolEntry = {
  id: string;
  slot: string;
  category: string;
  title: string;
  artist?: string | null;
  difficulty?: string | null;
  mapper?: string | null;
  cover: Omit<ComponentProps<typeof BeatmapCover>, "compact" | "variant">;
  actions: Omit<ComponentProps<typeof BeatmapActions>, "compact" | "name">;
  values: Pick<
    DifficultyValues,
    "stars" | "bpm" | "duration" | "cs" | "ar" | "od"
  >;
  display?: DifficultyDisplay;
  note?: ReactNode;
};

type SortKey =
  "slot" | "title" | "mapper" | "bid" | keyof CompactMappoolEntry["values"];
export type CompactMappoolSort = { key: SortKey; dir: "desc" | "asc" };

const alphabeticOrder = new Intl.Collator("en", { sensitivity: "base" });
const slotOrder = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

function compareEntries(
  a: CompactMappoolEntry,
  b: CompactMappoolEntry,
  { key, dir }: CompactMappoolSort,
) {
  const direction = dir === "desc" ? -1 : 1;
  if (key === "slot") {
    const categoryOrder =
      mappoolSlotOrder.findIndex((category) => category === a.category) -
      mappoolSlotOrder.findIndex((category) => category === b.category);
    // Slot descending follows the standard pool order (NM1, NM2, …, TB).
    const comparison = categoryOrder || slotOrder.compare(a.slot, b.slot);
    return dir === "desc" ? comparison : -comparison;
  }
  const av =
    key === "title" || key === "mapper"
      ? a[key]
      : key === "bid"
        ? a.actions.beatmapId
        : a.values[key];
  const bv =
    key === "title" || key === "mapper"
      ? b[key]
      : key === "bid"
        ? b.actions.beatmapId
        : b.values[key];
  // Missing metadata stays at the end in either direction.
  if (av == null || av === "") return bv == null || bv === "" ? 0 : 1;
  if (bv == null || bv === "") return -1;
  const comparison =
    typeof av === "string" && typeof bv === "string"
      ? alphabeticOrder.compare(av, bv)
      : Number(av) - Number(bv);
  return direction * comparison;
}

function BidCopyButton({ bid }: { bid: number }) {
  const tr = useAppTranslations();
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  useEffect(() => {
    if (copyState === "idle") return;
    const timer = window.setTimeout(() => setCopyState("idle"), 1600);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  const feedback =
    copyState === "copied"
      ? tr("Beatmap ID copied.")
      : copyState === "failed"
        ? tr("Could not copy the beatmap ID.")
        : "";

  async function copyBid() {
    try {
      await copyTextToClipboard(String(bid));
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <>
      <button
        type="button"
        className={styles.bidLink}
        title={feedback || tr("Copy beatmap ID")}
        aria-label={`${tr("Copy beatmap ID")}: ${bid}`}
        onClick={() => void copyBid()}
      >
        {copyState === "copied" ? tr("Copied") : bid}
      </button>
      <span role="status" className="sr-only">
        {feedback}
      </span>
      {copyState === "failed" && <span className="small">{feedback}</span>}
    </>
  );
}

function MappoolRow({ entry }: { entry: CompactMappoolEntry }) {
  const tr = useAppTranslations();
  const {
    actions,
    artist,
    difficulty,
    display,
    id,
    mapper,
    slot,
    title,
    values,
  } = entry;
  const bid = actions.beatmapId;
  const titleLinks = beatmapActionLinks(actions);
  const artistCharacters = Array.from(artist ?? "");
  const displayArtist =
    artistCharacters.length > 23
      ? `${artistCharacters.slice(0, 20).join("")}...`
      : artist;
  const fullTitle = `${artist ? `${artist} - ` : ""}${title}${difficulty ? ` [${difficulty}]` : ""}`;
  const titleNode = (
    <MarqueeText className={styles.mapTitleText} text={fullTitle} hoverOnly>
      {artist && (
        <span className={styles.artist} title={artist}>
          {displayArtist} -{" "}
        </span>
      )}
      <strong className={styles.title}>{title}</strong>
      {difficulty && <span className={styles.diff}> [{difficulty}]</span>}
    </MarqueeText>
  );

  return (
    <tr id={`map-${id}`}>
      <th scope="row" className={`mappool-slot-cell ${styles.center}`}>
        <span className="mappool-slot">{slot}</span>
        <div className={styles.slotArtwork}>
          <BeatmapCover {...entry.cover} compact variant="thumbnail" preview />
        </div>
      </th>

      <td className={styles.bannerCell}>
        <div className={styles.bannerStrip}>
          <BeatmapCover {...entry.cover} compact variant="thumbnail" preview />
        </div>
      </td>

      <td className={`mappool-map ${styles.mapCell}`}>
        <div className={styles.mapRowInner}>
          {titleLinks.web ? (
            <a
              className="map-open-button mappool-map-title"
              href={titleLinks.web}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${tr(titleLinks.useOriginal ? "Open original map on osu!" : "Open on osu!")} · ${slot}: ${title}`}
            >
              {titleNode}
            </a>
          ) : (
            <span className="mappool-map-title">{titleNode}</span>
          )}
          {entry.note}
          <span className={styles.mapper} title={mapper || undefined}>
            {mapper || "—"}
          </span>
        </div>

        <details className="mappool-mobile-details">
          <summary>
            <span>
              <span
                className="mappool-base-sr"
                data-star-change={display?.starChange}
              >
                {formatBeatmapNumber(values.stars, 2)}
              </span>
              {display ? " ★ · " : tr(" ★ base ·")}{" "}
              {formatBeatmapNumber(values.bpm)} {tr(" BPM ·")}{" "}
              {formatBeatmapDuration(values.duration)}
            </span>
            <span className="text-link">{tr("Details")}</span>
          </summary>
          <dl>
            <div>
              <dt>{tr(display ? "SR" : "Base SR")}</dt>
              <dd>
                <span
                  className="mappool-base-sr"
                  data-star-change={display?.starChange}
                >
                  {formatBeatmapNumber(values.stars, 2)} ★
                </span>
              </dd>
            </div>
            <div>
              <dt>{tr("BPM")}</dt>
              <dd>{formatBeatmapNumber(values.bpm)}</dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>{formatBeatmapDuration(values.duration)}</dd>
            </div>
            <div>
              <dt>
                {tr("CS")} / {tr("AR")} / {tr("OD")}
              </dt>
              <dd>
                {formatBeatmapNumber(values.cs)} /{" "}
                {formatBeatmapNumber(values.ar)} /{" "}
                {formatBeatmapNumber(values.od)}
              </dd>
            </div>
            <div>
              <dt>Mapper</dt>
              <dd>{mapper || "—"}</dd>
            </div>
            <div>
              <dt>{tr("BID")}</dt>
              <dd>
                {bid ? (
                  <BidCopyButton bid={bid} />
                ) : (
                  tr("Beatmap ID unresolved")
                )}
              </dd>
            </div>
          </dl>
        </details>
      </td>

      <td className={`${styles.metadataColumn} ${styles.leftNum}`}>
        {bid ? <BidCopyButton bid={bid} /> : "—"}
      </td>

      <td className={`mappool-extra ${styles.num}`}>
        <div className={styles.srCell}>
          <span
            className="mappool-base-sr"
            data-star-change={display?.starChange}
          >
            {formatBeatmapNumber(values.stars, 2)}
            <span aria-hidden="true"> ★</span>
          </span>
        </div>
      </td>

      <td className={`mappool-extra ${styles.leftNum}`}>
        <span className={styles.metricValue}>
          {formatBeatmapNumber(values.bpm)}
        </span>
      </td>

      <td className={`mappool-extra ${styles.leftNum}`}>
        <span className={styles.metricValue}>
          {formatBeatmapDuration(values.duration)}
        </span>
      </td>

      <td className={`mappool-extra ${styles.leftNum}`}>
        <span className={styles.statValue}>
          {formatBeatmapNumber(values.cs)}
        </span>
      </td>

      <td className={`mappool-extra ${styles.leftNum}`}>
        <span className={styles.statValue}>
          {formatBeatmapNumber(values.ar)}
        </span>
      </td>

      <td className={`mappool-extra ${styles.leftNum}`}>
        <span className={styles.statValue}>
          {formatBeatmapNumber(values.od)}
        </span>
      </td>

      <td className="mappool-actions-cell">
        <BeatmapActions
          {...actions}
          compact
          directInDownload
          name={slot}
          showWeb={false}
        />
      </td>
    </tr>
  );
}

export function MappoolView({
  pool,
  headingLevel = 2,
  showCategoryLinks = true,
  preserveEntryOrder = false,
  getDifficulty,
  replayAction,
  sort,
  onSortChange,
}: {
  pool: Pool;
  headingLevel?: 2 | 4 | 5;
  showCategoryLinks?: boolean;
  preserveEntryOrder?: boolean;
  getDifficulty?: (entry: Entry) => DifficultyDisplay;
  replayAction?: (entry: Entry) => ReactNode;
  sort?: CompactMappoolSort;
  onSortChange?: (sort: CompactMappoolSort) => void;
}) {
  const entries = preserveEntryOrder
    ? pool.entries
    : mappoolSlotOrder.flatMap((category) =>
        pool.entries.filter((entry) => entry.category === category),
      );
  const categoryName = (category: string) =>
    category === "FM" && pool.fmMode
      ? fmModeNames[pool.fmMode]
      : (categoryNames[category as Entry["category"]] ?? category);

  return (
    <CompactMappoolTable
      poolId={pool.id}
      name={pool.name}
      entries={entries.map((entry) => {
        const m = entry.metadata;
        const display = getDifficulty?.(entry);
        return {
          id: entry.id,
          slot: slotLabel(entry.category, entry.position),
          category: entry.category,
          title: m.title,
          artist: m.artist,
          difficulty: m.difficulty,
          mapper: m.mapper,
          cover: { setId: m.setId },
          actions: {
            beatmapId: entry.beatmapId,
            setId: m.setId,
            downloadMirror: entry.downloadMirror,
            searchTitle: m.title,
            extra: replayAction?.(entry),
          },
          display,
          values: display?.values ?? baseDifficulty(m),
        };
      })}
      categoryName={categoryName}
      headingLevel={headingLevel}
      showCategoryLinks={showCategoryLinks}
      baseOnly={!getDifficulty}
      sort={sort}
      onSortChange={onSortChange}
    />
  );
}

export function CompactMappoolTable({
  poolId,
  name,
  entries,
  categoryName,
  headingLevel = 2,
  showCategoryLinks = false,
  baseOnly = false,
  sort: controlledSort,
  onSortChange,
}: {
  poolId: string;
  name: string;
  entries: CompactMappoolEntry[];
  categoryName?: (category: string) => string;
  headingLevel?: 2 | 4 | 5;
  showCategoryLinks?: boolean;
  baseOnly?: boolean;
  sort?: CompactMappoolSort;
  onSortChange?: (sort: CompactMappoolSort) => void;
}) {
  const tr = useAppTranslations();
  const [localSort, setLocalSort] = useState<CompactMappoolSort>({
    key: "slot",
    dir: "desc",
  });
  const sort = controlledSort ?? localSort;
  const sortedEntries = useMemo(
    () => [...entries].sort((a, b) => compareEntries(a, b, sort)),
    [entries, sort],
  );
  const toggleSort = (key: SortKey) => {
    const next: CompactMappoolSort = {
      key,
      dir: sort.key === key && sort.dir === "desc" ? "asc" : "desc",
    };
    setLocalSort(next);
    onSortChange?.(next);
  };
  const ariaSort = (key: SortKey) =>
    sort?.key === key
      ? sort.dir === "desc"
        ? ("descending" as const)
        : ("ascending" as const)
      : undefined;
  const sortButton = (key: SortKey, label: string) => (
    <button
      type="button"
      className={styles.sortButton}
      onClick={() => toggleSort(key)}
      aria-pressed={sort?.key === key}
    >
      <span>{label}</span>
      <span
        className={styles.sortIndicator}
        data-active={sort?.key === key || undefined}
        aria-hidden="true"
      >
        {sort?.key === key ? (sort.dir === "desc" ? "▼" : "▲") : "↕"}
      </span>
    </button>
  );
  // Sorting can interleave mods. Keep runs together without changing row order.
  const groups: {
    id: string;
    category: string;
    entries: CompactMappoolEntry[];
  }[] = [];
  const firstGroups = new Map<string, (typeof groups)[number]>();
  for (const entry of sortedEntries) {
    const previous = groups.at(-1);
    if (previous?.category === entry.category) {
      previous.entries.push(entry);
      continue;
    }
    const first = firstGroups.has(entry.category);
    const suffix = first ? `-${groups.length}` : "";
    const group = {
      id: `pool-${poolId}-maps-${entry.category}${suffix}`,
      category: entry.category,
      entries: [entry],
    };
    groups.push(group);
    if (!first) firstGroups.set(entry.category, group);
  }
  const Heading = headingLevel === 5 ? "h5" : headingLevel === 4 ? "h4" : "h2";
  if (!groups.length)
    return (
      <p className="muted small">
        {tr("No beatmaps have been released for this pool.")}
      </p>
    );

  const describeCategory = (category: string) => {
    const translated = categoryName?.(category);
    return translated ? `${category} / ${translated}` : category;
  };
  return (
    <div className={`mappool-public ${styles.sheet}`}>
      {showCategoryLinks && firstGroups.size > 1 && (
        <nav
          className="mappool-category-links"
          aria-label={tr("{value0}: map categories", { value0: name })}
        >
          {[...firstGroups.values()].map((group) => (
            <a key={group.id} href={`#${group.id}`}>
              {group.category}{" "}
              <span>
                {
                  entries.filter((entry) => entry.category === group.category)
                    .length
                }
              </span>
            </a>
          ))}
        </nav>
      )}

      {groups.map((group) => (
        <Heading key={group.id} id={`${group.id}-title`} className="sr-only">
          {group.category} {categoryName?.(group.category)}
        </Heading>
      ))}

      <div className={styles.frame}>
        <div
          className="table-scroll"
          role="region"
          aria-label={tr("{value0}: beatmaps", { value0: name })}
          tabIndex={0}
        >
          <table className="mappool-sheet">
            <caption className="sr-only">
              {groups
                .map(({ category }) => `${name}: ${describeCategory(category)}`)
                .join(" · ")}
              {tr(" beatmaps")}
            </caption>
            <colgroup>
              <col className={styles.colSlot} />
              <col className={styles.colBanner} />
              <col className={styles.colMap} />
              <col className={styles.colBid} />
              <col className={`mappool-extra ${styles.colSr}`} />
              <col className={`mappool-extra ${styles.colBpm}`} />
              <col className={`mappool-extra ${styles.colLength}`} />
              <col className={`mappool-extra ${styles.colStat}`} />
              <col className={`mappool-extra ${styles.colStat}`} />
              <col className={`mappool-extra ${styles.colStat}`} />
              <col className={styles.colActions} />
            </colgroup>
            <thead>
              <tr>
                <th
                  scope="col"
                  className={`mappool-slot-cell ${styles.center}`}
                  aria-sort={ariaSort("slot")}
                >
                  {sortButton("slot", tr("Slot"))}
                </th>
                <th scope="col" className={styles.thBanner}>
                  <span className="sr-only">{tr("Artwork")}</span>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort("title") ?? ariaSort("mapper")}
                >
                  <div className={styles.mapHeader}>
                    {sortButton("title", tr("Beatmap / Difficulty"))}
                    <span className={styles.mapperHeader}>
                      {sortButton("mapper", "Mapper")}
                    </span>
                  </div>
                </th>
                <th
                  className={`${styles.metadataColumn} ${styles.leftNum}`}
                  scope="col"
                  aria-sort={ariaSort("bid")}
                >
                  {sortButton("bid", tr("BID"))}
                </th>
                <th
                  className={`mappool-extra ${styles.num}`}
                  scope="col"
                  aria-sort={ariaSort("stars")}
                >
                  {sortButton("stars", tr(baseOnly ? "Base SR" : "SR"))}
                </th>
                <th
                  className={`mappool-extra ${styles.leftNum}`}
                  scope="col"
                  aria-sort={ariaSort("bpm")}
                >
                  {sortButton("bpm", tr("BPM"))}
                </th>
                <th
                  className={`mappool-extra ${styles.leftNum}`}
                  scope="col"
                  aria-sort={ariaSort("duration")}
                >
                  {sortButton("duration", "Time")}
                </th>
                <th
                  className={`mappool-extra ${styles.leftNum}`}
                  scope="col"
                  aria-sort={ariaSort("cs")}
                >
                  {sortButton("cs", tr("CS"))}
                </th>
                <th
                  className={`mappool-extra ${styles.leftNum}`}
                  scope="col"
                  aria-sort={ariaSort("ar")}
                >
                  {sortButton("ar", tr("AR"))}
                </th>
                <th
                  className={`mappool-extra ${styles.leftNum}`}
                  scope="col"
                  aria-sort={ariaSort("od")}
                >
                  {sortButton("od", tr("OD"))}
                </th>
                <th scope="col" className="mappool-actions-cell">
                  <span className="sr-only">{tr("Actions")}</span>
                </th>
              </tr>
            </thead>
            {groups.map(({ id, category, entries }) => (
              <tbody
                key={id}
                id={id}
                className={styles.group}
                data-category={category}
              >
                {entries.map((entry) => (
                  <MappoolRow key={entry.id} entry={entry} />
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </div>
    </div>
  );
}
