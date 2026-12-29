"use client";

import { useAppTranslations } from "@/i18n/shared";
import { useFormatter } from "next-intl";
import {
  useCallback,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import type { publicMappools } from "@/lib/mappool-reads";
import { beatmapActionLinks } from "@/lib/beatmap-links";
import { useCopyFeedback } from "./use-copy-feedback";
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
  suggester?: string | null;
  cover: Omit<ComponentProps<typeof BeatmapCover>, "compact" | "variant">;
  actions: Omit<ComponentProps<typeof BeatmapActions>, "compact" | "name">;
  values: Pick<
    DifficultyValues,
    "stars" | "bpm" | "duration" | "cs" | "ar" | "od"
  >;
  display?: DifficultyDisplay;
  note?: ReactNode;
};

type BanPickSortKey =
  | "ban"
  | "banRate"
  | "pick"
  | "pickRate"
  | "pickWinRate"
  | "firstPicks"
  | "secondPicks"
  | "laterPicks";

type SortKey =
  | "slot"
  | "title"
  | "mapper"
  | "suggester"
  | "bid"
  | keyof CompactMappoolEntry["values"]
  | BanPickSortKey;
export type CompactMappoolSort = { key: SortKey; dir: "desc" | "asc" };
export type BanPickMapCount = {
  bans: number;
  picks: number;
  pickWins: number;
  firstPicks: number;
  secondPicks: number;
  laterPicks: number;
};
export type BanPickPoolStats = {
  matches: number;
  maps: Readonly<Record<string, BanPickMapCount>>;
};

const alphabeticOrder = new Intl.Collator("en", { sensitivity: "base" });
const slotOrder = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

function banPickMetricValue(
  entry: CompactMappoolEntry,
  key: BanPickSortKey,
  stats?: BanPickPoolStats,
): number | null {
  if (!stats) return null;
  const bid = entry.actions.beatmapId;
  const map = stats.maps[String(bid)] ?? {
    bans: 0,
    picks: 0,
    pickWins: 0,
    firstPicks: 0,
    secondPicks: 0,
    laterPicks: 0,
  };
  const isTb = entry.category === "TB";
  const matches = stats.matches || 0;
  switch (key) {
    case "ban":
      return isTb ? null : map.bans;
    case "banRate":
      return isTb ? null : matches ? map.bans / matches : 0;
    case "pick":
      return map.picks;
    case "pickRate":
      return matches ? map.picks / matches : 0;
    case "pickWinRate":
      return isTb || !map.picks ? null : map.pickWins / map.picks;
    case "firstPicks":
      return isTb ? null : map.firstPicks;
    case "secondPicks":
      return isTb ? null : map.secondPicks;
    case "laterPicks":
      return isTb ? null : map.laterPicks;
  }
}

const banPickSortKeys = new Set<string>([
  "ban",
  "banRate",
  "pick",
  "pickRate",
  "pickWinRate",
  "firstPicks",
  "secondPicks",
  "laterPicks",
]);

function compareEntries(
  a: CompactMappoolEntry,
  b: CompactMappoolEntry,
  { key, dir }: CompactMappoolSort,
  banPickStats?: BanPickPoolStats,
) {
  const direction = dir === "desc" ? -1 : 1;
  if (key === "slot") {
    const categoryOrder =
      mappoolSlotOrder.findIndex((category) => category === a.category) -
      mappoolSlotOrder.findIndex((category) => category === b.category);
    // Slot ascending follows the standard pool order (NM1, NM2, …, TB).
    const comparison = categoryOrder || slotOrder.compare(a.slot, b.slot);
    return dir === "asc" ? comparison : -comparison;
  }
  const av = banPickSortKeys.has(key)
    ? banPickMetricValue(a, key as BanPickSortKey, banPickStats)
    : key === "title" || key === "mapper" || key === "suggester"
      ? a[key]
      : key === "bid"
        ? a.actions.beatmapId
        : a.values[key as keyof CompactMappoolEntry["values"]];
  const bv = banPickSortKeys.has(key)
    ? banPickMetricValue(b, key as BanPickSortKey, banPickStats)
    : key === "title" || key === "mapper" || key === "suggester"
      ? b[key]
      : key === "bid"
        ? b.actions.beatmapId
        : b.values[key as keyof CompactMappoolEntry["values"]];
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
  const { copyState, copyText } = useCopyFeedback();

  const feedback =
    copyState === "copied"
      ? tr("Beatmap ID copied.")
      : copyState === "failed"
        ? tr("Could not copy the beatmap ID.")
        : "";

  return (
    <>
      <button
        type="button"
        className={styles.bidLink}
        title={feedback || tr("Copy beatmap ID")}
        aria-label={`${tr("Copy beatmap ID")}: ${bid}`}
        onClick={() => void copyText(String(bid))}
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

function MappoolRow({
  entry,
  actionsInDetails,
  minimal = false,
  showSuggester = false,
  banPickStats,
}: {
  entry: CompactMappoolEntry;
  actionsInDetails: boolean;
  minimal?: boolean;
  showSuggester?: boolean;
  banPickStats?: BanPickPoolStats;
}) {
  const tr = useAppTranslations();
  const format = useFormatter();
  const {
    actions,
    artist,
    difficulty,
    display,
    id,
    mapper,
    slot,
    suggester,
    title,
    values,
  } = entry;
  const bid = actions.beatmapId;
  const titleLinks = beatmapActionLinks(actions);
  const fullTitle = `${artist ? `${artist} - ` : ""}${title}${difficulty ? ` [${difficulty}]` : ""}`;
  const banPick = banPickStats?.maps[String(bid)] ?? {
    bans: 0,
    picks: 0,
    pickWins: 0,
    firstPicks: 0,
    secondPicks: 0,
    laterPicks: 0,
  };
  const matches = banPickStats?.matches ?? 0;
  const rate = (value: number) => (matches ? value / matches : 0);
  const isTiebreaker = entry.category === "TB";
  const bans = isTiebreaker ? 0 : banPick.bans;
  const banRate = isTiebreaker ? 0 : rate(banPick.bans);
  const pickWinRate =
    isTiebreaker || !banPick.picks ? 0 : banPick.pickWins / banPick.picks;
  const firstPicks = isTiebreaker ? 0 : banPick.firstPicks;
  const secondPicks = isTiebreaker ? 0 : banPick.secondPicks;
  const laterPicks = isTiebreaker ? 0 : banPick.laterPicks;
  const pickRate = rate(banPick.picks);
  // Only rates of at least half the matches stand out; positive but lower
  // counts stay on the regular row weight. Pick-order columns keep their medal
  // styling.
  const banEmphasized = banRate >= 0.5;
  const pickEmphasized = pickRate >= 0.5;
  const pickWinEmphasized = pickWinRate >= 0.5;
  const percentage = (value: number) =>
    `${format.number(value * 100, { maximumFractionDigits: 2 })}%`;
  const actionButtons = (
    <BeatmapActions
      {...actions}
      compact
      directInDownload
      name={slot}
      showWeb={false}
    />
  );
  const titleNode = (
    <MarqueeText className={styles.mapTitleText} text={fullTitle} hoverOnly>
      {artist && (
        <span className={styles.artist} title={artist}>
          {artist} -{" "}
        </span>
      )}
      <strong className={styles.title}>{title}</strong>
      {difficulty && <span className={styles.diff}> [{difficulty}]</span>}
    </MarqueeText>
  );

  const banPickMapCell = (
    <div className={styles.banPickMapWrap}>
      <div className={styles.banPickCover}>
        <BeatmapCover {...entry.cover} compact variant="thumbnail" preview />
      </div>
      <div className={styles.banPickMapMeta}>
        {titleLinks.web ? (
          <a
            className={`map-open-button mappool-map-title ${styles.banPickMapTitle}`}
            href={titleLinks.web}
            target="_blank"
            rel="noopener noreferrer"
            title={fullTitle}
            aria-label={`${tr(titleLinks.useOriginal ? "Open original map on osu!" : "Open on osu!")} · ${slot}: ${title}`}
          >
            {title}
          </a>
        ) : (
          <span
            className={`mappool-map-title ${styles.banPickMapTitle}`}
            title={fullTitle}
          >
            {title}
          </span>
        )}
        {(artist || difficulty) && (
          <div className={styles.banPickMapSub}>
            {artist && (
              <span className={styles.banPickArtist} title={artist}>
                {artist}
              </span>
            )}
            {difficulty && (
              <span className={styles.banPickDiff} title={difficulty}>
                {difficulty}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <tr id={`map-${id}`}>
      <th scope="row" className={`mappool-slot-cell ${styles.center}`}>
        <span className="mappool-slot">{slot}</span>
        {!banPickStats && (
          <div className={styles.slotArtwork}>
            <BeatmapCover {...entry.cover} compact variant="thumbnail" preview />
          </div>
        )}
      </th>

      {!banPickStats && (
        <td className={styles.bannerCell}>
          <div className={styles.bannerStrip}>
            <BeatmapCover {...entry.cover} compact variant="thumbnail" preview />
          </div>
        </td>
      )}

      <td className={`mappool-map ${styles.mapCell}`}>
        {banPickStats ? (
          banPickMapCell
        ) : (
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
            {!minimal && entry.note}
            {!minimal && (
              <span className={styles.mapper} title={mapper || undefined}>
                {mapper || "—"}
              </span>
            )}
          </div>
        )}

        {!minimal && (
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
                <span className={styles.tempo}>
                  {formatBeatmapNumber(values.bpm)} {tr(" BPM ·")}{" "}
                  {formatBeatmapDuration(values.duration)}
                </span>
              </span>
              <span className={styles.detailsToggle}>{tr("Details")}</span>
            </summary>
            {actionsInDetails && (
              <div className="mappool-actions-cell">{actionButtons}</div>
            )}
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
              {showSuggester && (
                <div>
                  <dt>{tr("Suggester")}</dt>
                  <dd>{suggester || "—"}</dd>
                </div>
              )}
            </dl>
          </details>
        )}
      </td>

      {banPickStats && (
        <>
          <td
            className={styles.banPickCountCell}
            data-zero={bans === 0 ? "true" : undefined}
            data-strong={banEmphasized ? "true" : undefined}
          >
            {isTiebreaker ? "-" : bans}
          </td>
          <td
            className={styles.banPickCountCell}
            data-zero={banRate === 0 ? "true" : undefined}
            data-strong={banEmphasized ? "true" : undefined}
            data-tone={banEmphasized ? "ban" : undefined}
          >
            {isTiebreaker ? (
              "-"
            ) : (
              <div className={styles.rateCell}>
                <span>{percentage(banRate)}</span>
                <span className={styles.rateTrack} aria-hidden="true">
                  <span
                    className={styles.rateFill}
                    data-kind="ban"
                    style={{ width: `${Math.min(100, Math.round(banRate * 100))}%` }}
                  />
                </span>
              </div>
            )}
          </td>
          <td
            className={styles.banPickCountCell}
            data-zero={banPick.picks === 0 ? "true" : undefined}
            data-strong={pickEmphasized ? "true" : undefined}
          >
            {banPick.picks}
          </td>
          <td
            className={styles.banPickCountCell}
            data-zero={pickRate === 0 ? "true" : undefined}
            data-strong={pickEmphasized ? "true" : undefined}
            data-tone={pickEmphasized ? "pick" : undefined}
          >
            <div className={styles.rateCell}>
              <span>{percentage(pickRate)}</span>
              <span className={styles.rateTrack} aria-hidden="true">
                <span
                  className={styles.rateFill}
                  data-kind="pick"
                  style={{ width: `${Math.min(100, Math.round(pickRate * 100))}%` }}
                />
              </span>
            </div>
          </td>
          <td
            className={styles.banPickCountCell}
            data-zero={isTiebreaker || banPick.picks === 0 ? "true" : undefined}
            data-strong={pickWinEmphasized ? "true" : undefined}
            data-tone={pickWinEmphasized ? "win" : undefined}
          >
            {isTiebreaker ? (
              "-"
            ) : (
              <div className={styles.rateCell}>
                <span>{percentage(pickWinRate)}</span>
                <span className={styles.rateTrack} aria-hidden="true">
                  <span
                    className={styles.rateFill}
                    data-kind="win"
                    style={{
                      width: `${Math.min(100, Math.round(pickWinRate * 100))}%`,
                    }}
                  />
                </span>
              </div>
            )}
          </td>
          <td
            className={styles.banPickCountCell}
            data-zero={firstPicks === 0 ? "true" : undefined}
          >
            <span
              className={styles.banPickOrderValue}
              data-medal={firstPicks > 0 ? "gold" : undefined}
            >
              {isTiebreaker ? "-" : firstPicks}
            </span>
          </td>
          <td
            className={styles.banPickCountCell}
            data-zero={secondPicks === 0 ? "true" : undefined}
          >
            <span
              className={styles.banPickOrderValue}
              data-medal={secondPicks > 0 ? "silver" : undefined}
            >
              {isTiebreaker ? "-" : secondPicks}
            </span>
          </td>
          <td
            className={styles.banPickCountCell}
            data-zero={laterPicks === 0 ? "true" : undefined}
          >
            <span
              className={styles.banPickOrderValue}
              data-medal={laterPicks > 0 ? "bronze" : undefined}
            >
              {isTiebreaker ? "-" : laterPicks}
            </span>
          </td>
        </>
      )}

      {!minimal && (
        <>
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

          {showSuggester && (
            <td className={`mappool-extra ${styles.suggesterCell}`}>
              <span
                className={styles.suggesterValue}
                title={suggester || undefined}
                data-empty={!suggester || undefined}
              >
                {suggester || "—"}
              </span>
            </td>
          )}

          {!actionsInDetails && (
            <td className="mappool-actions-cell">{actionButtons}</td>
          )}
        </>
      )}
    </tr>
  );
}

export function MappoolView({
  pool,
  headingLevel = 2,
  preserveEntryOrder = false,
  getDifficulty,
  replayAction,
  sort,
  onSortChange,
  minimal,
  banPickStats,
}: {
  pool: Pool;
  headingLevel?: 2 | 4 | 5;
  preserveEntryOrder?: boolean;
  getDifficulty?: (entry: Entry) => DifficultyDisplay;
  replayAction?: (entry: Entry) => ReactNode;
  sort?: CompactMappoolSort;
  onSortChange?: (sort: CompactMappoolSort) => void;
  minimal?: boolean;
  banPickStats?: BanPickPoolStats;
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
          suggester: entry.suggester,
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
      baseOnly={!getDifficulty}
      sort={sort}
      onSortChange={onSortChange}
      minimal={minimal}
      showSuggester={!banPickStats && !minimal}
      banPickStats={banPickStats}
    />
  );
}

export function CompactMappoolTable({
  poolId,
  name,
  entries,
  categoryName,
  headingLevel = 2,
  baseOnly = false,
  sort: controlledSort,
  onSortChange,
  minimal = false,
  showSuggester = false,
  banPickStats,
}: {
  poolId: string;
  name: string;
  entries: CompactMappoolEntry[];
  categoryName?: (category: string) => string;
  headingLevel?: 2 | 4 | 5;
  baseOnly?: boolean;
  sort?: CompactMappoolSort;
  onSortChange?: (sort: CompactMappoolSort) => void;
  minimal?: boolean;
  showSuggester?: boolean;
  banPickStats?: BanPickPoolStats;
}) {
  const tr = useAppTranslations();
  // The container query hides the action heading. Follow that same breakpoint
  // so each map only mounts one set of controls and download popovers.
  const [actionsInDetails, setActionsInDetails] = useState(false);
  const observeActions = useCallback((heading: HTMLTableCellElement | null) => {
    if (!heading) return;
    const update = () =>
      setActionsInDetails(getComputedStyle(heading).display === "none");
    update();
    const observer = new ResizeObserver(update);
    observer.observe(heading);
    return () => observer.disconnect();
  }, []);
  const [localSort, setLocalSort] = useState<CompactMappoolSort>({
    key: "slot",
    dir: "asc",
  });
  const sort = controlledSort ?? localSort;
  const sortedEntries = useMemo(
    () =>
      [...entries].sort((a, b) => compareEntries(a, b, sort, banPickStats)),
    [entries, sort, banPickStats],
  );
  const setQuickSort = (key: SortKey) => {
    const next: CompactMappoolSort = {
      key,
      dir: key === "slot" ? "asc" : "desc",
    };
    setLocalSort(next);
    onSortChange?.(next);
  };
  const toggleSort = (key: SortKey) => {
    const defaultDir = key === "slot" ? "asc" : "desc";
    const next: CompactMappoolSort = {
      key,
      dir:
        sort.key === key
          ? sort.dir === "desc"
            ? "asc"
            : "desc"
          : defaultDir,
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
  const seenCategories = new Set<string>();
  for (const entry of sortedEntries) {
    const previous = groups.at(-1);
    if (previous?.category === entry.category) {
      previous.entries.push(entry);
      continue;
    }
    // Keep the original anchor on the first run of each mod.
    const suffix = seenCategories.has(entry.category)
      ? `-${groups.length}`
      : "";
    seenCategories.add(entry.category);
    groups.push({
      id: `pool-${poolId}-maps-${entry.category}${suffix}`,
      category: entry.category,
      entries: [entry],
    });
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
    <div
      className={`mappool-public ${styles.sheet}${banPickStats ? ` ${styles.banPickSheet}` : ""}`}
    >
      {groups.map((group) => (
        <Heading key={group.id} id={`${group.id}-title`} className="sr-only">
          {group.category} {categoryName?.(group.category)}
        </Heading>
      ))}

      <div className={styles.frame}>
        {banPickStats && (
          <div className={styles.banPickHeader}>
            <div className={styles.banPickTitleGroup}>
              <h3 className={styles.banPickTitle}>{name}</h3>
              <span className={styles.banPickMeta}>
                {[
                  tr("{value0} maps", { value0: entries.length }),
                  ...(banPickStats.matches > 0
                    ? [
                        tr("{value0} matches", {
                          value0: banPickStats.matches,
                        }),
                      ]
                    : []),
                ].join(" · ")}
              </span>
            </div>
            <div
              className={styles.banPickQuickSort}
              role="group"
              aria-label={tr("Sort by")}
            >
              <button
                type="button"
                aria-pressed={sort.key === "slot"}
                onClick={() => setQuickSort("slot")}
              >
                {tr("Slot")}
              </button>
              <button
                type="button"
                aria-pressed={sort.key === "banRate"}
                onClick={() => setQuickSort("banRate")}
              >
                {tr("ban%")}
              </button>
              <button
                type="button"
                aria-pressed={sort.key === "pickRate"}
                onClick={() => setQuickSort("pickRate")}
              >
                {tr("pick%")}
              </button>
              <button
                type="button"
                aria-pressed={sort.key === "pickWinRate"}
                onClick={() => setQuickSort("pickWinRate")}
              >
                {tr("pw%")}
              </button>
            </div>
          </div>
        )}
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
              {!banPickStats && <col className={styles.colBanner} />}
              <col className={styles.colMap} />
              {banPickStats && (
                <>
                  <col className={styles.colBanPickCount} />
                  <col className={styles.colBanPickCount} />
                  <col className={styles.colBanPickCount} />
                  <col className={styles.colBanPickCount} />
                  <col className={styles.colBanPickCount} />
                  <col className={styles.colBanPickCount} />
                  <col className={styles.colBanPickCount} />
                  <col className={styles.colBanPickCount} />
                </>
              )}
              {!minimal && (
                <>
                  <col className={styles.colBid} />
                  <col className={`mappool-extra ${styles.colSr}`} />
                  <col className={`mappool-extra ${styles.colBpm}`} />
                  <col className={`mappool-extra ${styles.colLength}`} />
                  <col className={`mappool-extra ${styles.colStat}`} />
                  <col className={`mappool-extra ${styles.colStat}`} />
                  <col className={`mappool-extra ${styles.colStat}`} />
                  {showSuggester && (
                    <col className={`mappool-extra ${styles.colSuggester}`} />
                  )}
                  <col className={styles.colActions} />
                </>
              )}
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
                {!banPickStats && (
                  <th scope="col" className={styles.thBanner}>
                    <span className="sr-only">{tr("Artwork")}</span>
                  </th>
                )}
                <th
                  scope="col"
                  aria-sort={ariaSort("title") ?? ariaSort("mapper")}
                >
                  <div className={styles.mapHeader}>
                    {sortButton("title", tr("Beatmap / Difficulty"))}
                    {!minimal && (
                      <span className={styles.mapperHeader}>
                        {sortButton("mapper", "Mapper")}
                      </span>
                    )}
                  </div>
                </th>
                {banPickStats && (
                  <>
                    <th
                      scope="col"
                      className={styles.banPickCountHeader}
                      aria-sort={ariaSort("ban")}
                    >
                      {sortButton("ban", tr("ban"))}
                    </th>
                    <th
                      scope="col"
                      className={styles.banPickCountHeader}
                      aria-sort={ariaSort("banRate")}
                    >
                      {sortButton("banRate", tr("ban%"))}
                    </th>
                    <th
                      scope="col"
                      className={styles.banPickCountHeader}
                      aria-sort={ariaSort("pick")}
                    >
                      {sortButton("pick", tr("pick"))}
                    </th>
                    <th
                      scope="col"
                      className={styles.banPickCountHeader}
                      aria-sort={ariaSort("pickRate")}
                    >
                      {sortButton("pickRate", tr("pick%"))}
                    </th>
                    <th
                      scope="col"
                      className={styles.banPickCountHeader}
                      aria-sort={ariaSort("pickWinRate")}
                    >
                      {sortButton("pickWinRate", tr("pw%"))}
                    </th>
                    <th
                      scope="col"
                      className={styles.banPickCountHeader}
                      aria-sort={ariaSort("firstPicks")}
                    >
                      {sortButton("firstPicks", tr("1p"))}
                    </th>
                    <th
                      scope="col"
                      className={styles.banPickCountHeader}
                      aria-sort={ariaSort("secondPicks")}
                    >
                      {sortButton("secondPicks", tr("2p"))}
                    </th>
                    <th
                      scope="col"
                      className={styles.banPickCountHeader}
                      aria-sort={ariaSort("laterPicks")}
                    >
                      {sortButton("laterPicks", tr("3+p"))}
                    </th>
                  </>
                )}
                {!minimal && (
                  <>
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
                    {showSuggester && (
                      <th
                        className={`mappool-extra ${styles.suggesterHeader}`}
                        scope="col"
                        aria-sort={ariaSort("suggester")}
                      >
                        {sortButton("suggester", tr("Suggester"))}
                      </th>
                    )}
                    <th
                      ref={observeActions}
                      scope="col"
                      className="mappool-actions-cell"
                    >
                      <span className="sr-only">{tr("Actions")}</span>
                    </th>
                  </>
                )}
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
                  <MappoolRow
                    key={entry.id}
                    entry={entry}
                    actionsInDetails={actionsInDetails}
                    minimal={minimal}
                    showSuggester={showSuggester}
                    banPickStats={banPickStats}
                  />
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </div>
    </div>
  );
}
