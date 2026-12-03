import { useAppTranslations } from "@/i18n/shared";
import type { ComponentProps, ReactNode } from "react";
import type { publicMappools } from "@/lib/mappool-reads";
import {
  mappoolSlotOrder,
  type DifficultyValues,
  categoryNames,
  fmModeNames,
  fmPolicyName,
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
import { DifficultyStatus } from "./difficulty-display";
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
  cover: Omit<ComponentProps<typeof BeatmapCover>, "compact">;
  actions: Omit<ComponentProps<typeof BeatmapActions>, "compact" | "name">;
  values: Pick<
    DifficultyValues,
    "stars" | "bpm" | "duration" | "cs" | "ar" | "od"
  >;
  display?: DifficultyDisplay;
  status?: ReactNode;
  openLabel?: string;
  note?: ReactNode;
  fmPolicy?: string;
};

function MappoolRow({
  entry,
  onSelect,
}: {
  entry: CompactMappoolEntry;
  onSelect?: (id: string) => void;
}) {
  const tr = useAppTranslations();
  const {
    actions,
    artist,
    category,
    difficulty,
    display,
    id,
    mapper,
    slot,
    title,
    values,
  } = entry;
  const bid = actions.beatmapId;
  const url = bid ? `https://osu.ppy.sh/beatmaps/${bid}` : undefined;
  const isModdedSr = display?.status === "adjusted";
  const status = display ? (
    isModdedSr ? null : (
      <DifficultyStatus display={display} />
    )
  ) : (
    entry.status
  );
  const fullTitle = `${artist ? `${artist} — ` : ""}${title}${difficulty ? ` [${difficulty}]` : ""}`;
  const titleNode = (
    <MarqueeText className={styles.mapTitleText} text={fullTitle} hoverOnly>
      {artist && <span className={styles.artist}>{artist} — </span>}
      <strong className={styles.title}>{title}</strong>
      {difficulty && <span className={styles.diff}> [{difficulty}]</span>}
    </MarqueeText>
  );

  return (
    <tr id={`map-${id}`}>
      <th scope="row" className={`mappool-slot-cell ${styles.center}`}>
        <span className="mappool-slot">{slot}</span>
      </th>

      <td className={styles.bannerCell}>
        <div className={styles.bannerStrip}>
          <BeatmapCover {...entry.cover} compact />
        </div>
      </td>

      <td className={`mappool-map ${styles.mapCell}`}>
        <div className={styles.mapRowInner}>
          {onSelect ? (
            <button
              type="button"
              className="map-open-button mappool-map-title"
              onClick={() => onSelect(id)}
              aria-label={
                entry.openLabel ??
                tr("View {value0}: {value1}", {
                  value0: slot,
                  value1: title,
                })
              }
            >
              {titleNode}
            </button>
          ) : (
            <a className="mappool-map-title" href={url}>
              {titleNode}
            </a>
          )}
          {entry.note}
          <span className={styles.metaRight}>
            {category === "FM" && (
              <span className={styles.fmPill} title={entry.fmPolicy}>
                {category}
              </span>
            )}
            {mapper && (
              <span className={styles.mapper} title={mapper}>
                {mapper}
              </span>
            )}
            {bid && mapper && <span aria-hidden="true">·</span>}
            {bid && (
              <a
                className={styles.bidLink}
                href={url}
                target="_blank"
                rel="noreferrer"
              >
                {bid}
              </a>
            )}
          </span>
        </div>

        <details className="mappool-mobile-details">
          <summary>
            <span>
              {formatBeatmapNumber(values.stars, 2)}{" "}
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
                {formatBeatmapNumber(values.stars, 2)} ★
                {display && status && (
                  <>
                    {" · "}
                    {status}
                  </>
                )}
              </dd>
            </div>
            <div>
              <dt>{tr("BPM")}</dt>
              <dd>{formatBeatmapNumber(values.bpm)}</dd>
            </div>
            <div>
              <dt>{tr("Length")}</dt>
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
              <dt>{tr("BID")}</dt>
              <dd>
                {bid ? (
                  <a href={url} target="_blank" rel="noreferrer">
                    {bid}
                  </a>
                ) : (
                  tr("Beatmap ID unresolved")
                )}
              </dd>
            </div>
          </dl>
        </details>
      </td>

      <td className={`mappool-extra ${styles.num}`}>
        <div className={styles.srCell}>
          <span
            className="mappool-base-sr"
            data-modded={isModdedSr ? "true" : undefined}
          >
            {formatBeatmapNumber(values.stars, 2)}
            <span aria-hidden="true"> ★</span>
          </span>
          {status && (
            <span
              className={styles.srStatusWrap}
              data-base={display?.status === "base" ? "true" : undefined}
            >
              {status}
            </span>
          )}
        </div>
      </td>

      <td className={`mappool-extra ${styles.num}`}>
        <span className={styles.metricValue}>
          {formatBeatmapNumber(values.bpm)}
        </span>
      </td>

      <td className={`mappool-extra ${styles.num}`}>
        <span className={styles.metricValue}>
          {formatBeatmapDuration(values.duration)}
        </span>
      </td>

      <td className={`mappool-extra ${styles.num}`}>
        <span className={styles.statValue}>
          {formatBeatmapNumber(values.cs)}
        </span>
      </td>

      <td className={`mappool-extra ${styles.num}`}>
        <span className={styles.statValue}>
          {formatBeatmapNumber(values.ar)}
        </span>
      </td>

      <td className={`mappool-extra ${styles.num}`}>
        <span className={styles.statValue}>
          {formatBeatmapNumber(values.od)}
        </span>
      </td>

      <td className="mappool-actions-cell">
        <BeatmapActions {...actions} compact name={slot} />
      </td>
    </tr>
  );
}

export function MappoolView({
  pool,
  headingLevel = 2,
  onSelect,
  showCategoryLinks = true,
  preserveEntryOrder = false,
  getDifficulty,
  replayAction,
}: {
  pool: Pool;
  headingLevel?: 2 | 4 | 5;
  onSelect?: (id: string) => void;
  showCategoryLinks?: boolean;
  preserveEntryOrder?: boolean;
  getDifficulty?: (entry: Entry) => DifficultyDisplay;
  replayAction?: (entry: Entry) => ReactNode;
}) {
  const tr = useAppTranslations();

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
          fmPolicy:
            entry.category === "FM"
              ? (fmPolicyName(pool.fmMode) ?? tr("FM policy not configured"))
              : undefined,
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
          status:
            !display && (entry.category === "FM" || entry.category === "TB")
              ? tr("Variable")
              : !display && entry.category !== "NM" && !m.attributes
                ? tr("Not calculated")
                : undefined,
        };
      })}
      categoryName={categoryName}
      headingLevel={headingLevel}
      onSelect={onSelect}
      showCategoryLinks={showCategoryLinks}
      baseOnly={!getDifficulty}
    />
  );
}

export function CompactMappoolTable({
  poolId,
  name,
  entries,
  categoryName,
  headingLevel = 2,
  onSelect,
  showCategoryLinks = false,
  baseOnly = false,
}: {
  poolId: string;
  name: string;
  entries: CompactMappoolEntry[];
  categoryName?: (category: string) => string;
  headingLevel?: 2 | 4 | 5;
  onSelect?: (id: string) => void;
  showCategoryLinks?: boolean;
  baseOnly?: boolean;
}) {
  const tr = useAppTranslations();
  // Sorting can interleave mods. Keep runs together without changing row order.
  const groups: {
    id: string;
    category: string;
    entries: CompactMappoolEntry[];
  }[] = [];
  const firstGroups = new Map<string, (typeof groups)[number]>();
  for (const entry of entries) {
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
                >
                  {tr("Slot")}
                </th>
                <th scope="col" className={styles.thBanner}>
                  <span className="sr-only">{tr("Artwork")}</span>
                </th>
                <th scope="col">{tr("Beatmap / Difficulty")}</th>
                <th className={`mappool-extra ${styles.num}`} scope="col">
                  {tr(baseOnly ? "Base SR" : "SR")}
                </th>
                <th className={`mappool-extra ${styles.num}`} scope="col">
                  {tr("BPM")}
                </th>
                <th className={`mappool-extra ${styles.num}`} scope="col">
                  {tr("Length")}
                </th>
                <th className={`mappool-extra ${styles.num}`} scope="col">
                  {tr("CS")}
                </th>
                <th className={`mappool-extra ${styles.num}`} scope="col">
                  {tr("AR")}
                </th>
                <th className={`mappool-extra ${styles.num}`} scope="col">
                  {tr("OD")}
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
                  <MappoolRow
                    key={entry.id}
                    entry={entry}
                    onSelect={onSelect}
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
