import { useAppTranslations } from "@/i18n/shared";
import type { ReactNode } from "react";
import type { publicMappools } from "@/lib/mappool-reads";
import {
  mappoolSlotOrder,
  categoryNames,
  fmModeNames,
  fmPolicyName,
  slotLabel,
  formatBeatmapDuration,
  formatBeatmapNumber,
} from "@/lib/mappool-model";
import { BeatmapCover } from "./beatmap-cover";
import { BeatmapActions } from "./beatmap-actions";
import type { DifficultyDisplay } from "@/lib/difficulty-display";
import { DifficultyStatus } from "./difficulty-display";
import styles from "./mappool-view.module.css";

type Pool = Awaited<ReturnType<typeof publicMappools>>[number];
type Entry = Pool["entries"][number];

function resolveMaxCombo(entry: Entry, display?: DifficultyDisplay) {
  return (
    display?.attributes?.maxCombo ??
    entry.metadata.maxCombo ??
    entry.metadata.attributes?.maxCombo ??
    null
  );
}

function MappoolRow({
  entry: e,
  fmMode,
  onSelect,
  display,
  actions,
}: {
  entry: Entry;
  fmMode: Pool["fmMode"];
  onSelect?: (id: string) => void;
  display?: DifficultyDisplay;
  actions?: ReactNode;
}) {
  const tr = useAppTranslations();

  const m = display ? { ...e.metadata, ...display.values } : e.metadata;
  const maxCombo = resolveMaxCombo(e, display);
  const maxComboText =
    maxCombo == null ? "—" : `${formatBeatmapNumber(maxCombo)}×`;
  const url = `https://osu.ppy.sh/beatmaps/${e.beatmapId}`;
  const slot = slotLabel(e.category, e.position);
  const isModdedSr = display?.status === "adjusted";

  const statusNode = display ? (
    <span
      className={styles.srStatusWrap}
      data-base={display.status === "base" ? "true" : undefined}
    >
      <DifficultyStatus display={display} />
    </span>
  ) : e.category === "FM" || e.category === "TB" ? (
    <span className={`${styles.srStatusWrap} muted`}>{tr("Variable")}</span>
  ) : e.category !== "NM" && !e.metadata.attributes ? (
    <span className={`${styles.srStatusWrap} muted`}>
      {tr("Not calculated")}
    </span>
  ) : null;

  return (
    <tr id={`map-${e.id}`}>
      <th scope="row" className={`mappool-slot-cell ${styles.center}`}>
        <span className="mappool-slot">{slot}</span>
      </th>

      <td className={styles.bannerCell}>
        <div className={styles.bannerStrip}>
          <BeatmapCover setId={m.setId} compact />
        </div>
      </td>

      <td className={`mappool-map ${styles.mapCell}`}>
        <div className={styles.mapRowInner}>
          {onSelect ? (
            <button
              type="button"
              className="map-open-button mappool-map-title"
              onClick={() => onSelect(e.id)}
              aria-label={tr("View {value0}: {value1}", {
                value0: slot,
                value1: m.title,
              })}
            >
              <span className={styles.artist}>{m.artist} —</span>
              <span className={styles.title}>{m.title}</span>
              <span className={styles.diff}>[{m.difficulty}]</span>
            </button>
          ) : (
            <a className="mappool-map-title" href={url}>
              <span className={styles.artist}>{m.artist} —</span>
              <span className={styles.title}>{m.title}</span>
              <span className={styles.diff}>[{m.difficulty}]</span>
            </a>
          )}
          <span className={styles.metaRight}>
            {e.category === "FM" && (
              <span
                className={styles.fmPill}
                title={fmPolicyName(fmMode) ?? tr("FM policy not configured")}
              >
                {e.category}
              </span>
            )}
            <span className={styles.mapper} title={m.mapper}>
              {m.mapper}
            </span>
            <span aria-hidden="true">·</span>
            <a
              className={styles.bidLink}
              href={url}
              target="_blank"
              rel="noreferrer"
            >
              #{e.beatmapId}
            </a>
          </span>
        </div>

        <details className="mappool-mobile-details">
          <summary>
            <span>
              {formatBeatmapNumber(m.stars, 2)}{" "}
              {display ? " ★ · " : tr(" ★ base ·")} {formatBeatmapNumber(m.bpm)}{" "}
              {tr(" BPM ·")} {formatBeatmapDuration(m.duration)} ·{" "}
              {maxComboText}
            </span>
            <span className="text-link">{tr("Details")}</span>
          </summary>
          <dl>
            <div>
              <dt>{tr(display ? "SR" : "Base SR")}</dt>
              <dd>
                {formatBeatmapNumber(m.stars, 2)} ★
                {display ? (
                  <>
                    {" · "}
                    <DifficultyStatus display={display} />
                  </>
                ) : null}
              </dd>
            </div>
            <div>
              <dt>{tr("Max combo")}</dt>
              <dd>{maxComboText}</dd>
            </div>
            <div>
              <dt>{tr("BPM")}</dt>
              <dd>{formatBeatmapNumber(m.bpm)}</dd>
            </div>
            <div>
              <dt>{tr("Length")}</dt>
              <dd>{formatBeatmapDuration(m.duration)}</dd>
            </div>
            <div>
              <dt>
                {tr("CS")} / {tr("AR")} / {tr("OD")}
              </dt>
              <dd>
                {formatBeatmapNumber(m.cs)} / {formatBeatmapNumber(m.ar)} /{" "}
                {formatBeatmapNumber(m.od)}
              </dd>
            </div>
            <div>
              <dt>{tr("BID")}</dt>
              <dd>
                <a href={url} target="_blank" rel="noreferrer">
                  {e.beatmapId}
                </a>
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
            {formatBeatmapNumber(m.stars, 2)}
            <span aria-hidden="true"> ★</span>
          </span>
          {statusNode}
        </div>
      </td>

      <td className={`mappool-extra ${styles.num}`}>
        <span className={styles.metricValue}>{formatBeatmapNumber(m.bpm)}</span>
      </td>

      <td className={`mappool-extra ${styles.num}`}>
        <span className={styles.metricValue}>
          {formatBeatmapDuration(m.duration)}
        </span>
      </td>

      <td className={`mappool-extra ${styles.num}`}>
        <span className={styles.statValue}>{formatBeatmapNumber(m.cs)}</span>
      </td>

      <td className={`mappool-extra ${styles.num}`}>
        <span className={styles.statValue}>{formatBeatmapNumber(m.ar)}</span>
      </td>

      <td className={`mappool-extra ${styles.num}`}>
        <span className={styles.statValue}>{formatBeatmapNumber(m.od)}</span>
      </td>

      <td className={`mappool-extra ${styles.num}`}>
        <span className={styles.comboValue}>{maxComboText}</span>
      </td>

      <td className="mappool-actions-cell">
        <BeatmapActions
          beatmapId={e.beatmapId}
          downloadMirror={e.downloadMirror}
          setId={m.setId}
          searchTitle={m.title}
          compact
          name={slot}
          extra={actions}
        />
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

  const populated = mappoolSlotOrder.filter((category) =>
    pool.entries.some((entry) => entry.category === category),
  );
  const prefix = `pool-${pool.id}`;
  // A browser sort may interleave mods. Keep consecutive runs together without
  // moving rows back into category order or changing their detail navigation.
  const groups = preserveEntryOrder
    ? pool.entries.reduce<
        {
          category: Entry["category"];
          entries: Pool["entries"];
        }[]
      >((all, entry) => {
        const previous = all.at(-1);
        if (previous?.category === entry.category) previous.entries.push(entry);
        else all.push({ category: entry.category, entries: [entry] });
        return all;
      }, [])
    : populated.map((category) => ({
        category,
        entries: pool.entries.filter((entry) => entry.category === category),
      }));

  const Heading = headingLevel === 5 ? "h5" : headingLevel === 4 ? "h4" : "h2";
  if (!populated.length)
    return (
      <p className="muted small">
        {tr("No beatmaps have been released for this pool.")}
      </p>
    );

  const categoryName = (category: Entry["category"]) =>
    category === "FM" && pool.fmMode
      ? pool.fmMode === "free_mod"
        ? fmModeNames.free_mod
        : fmModeNames.force_mod
      : categoryNames[category];

  const hasFM = populated.includes("FM");
  const fmLabel = categoryName("FM");

  return (
    <div className={`mappool-public ${styles.sheet}`}>
      {showCategoryLinks && populated.length > 1 && (
        <nav
          className="mappool-category-links"
          aria-label={tr("{value0}: map categories", { value0: pool.name })}
        >
          {populated.map((category) => (
            <a key={category} href={`#${prefix}-maps-${category}`}>
              {category}{" "}
              <span>
                {
                  pool.entries.filter((entry) => entry.category === category)
                    .length
                }
              </span>
            </a>
          ))}
        </nav>
      )}

      {groups.map(({ category }, index) => {
        const groupId = `${prefix}-maps-${category}${preserveEntryOrder ? `-${index}` : ""}`;
        return (
          <Heading
            key={`${groupId}-title`}
            id={`${groupId}-title`}
            className="sr-only"
          >
            {category} {categoryName(category)}
          </Heading>
        );
      })}

      <div className={styles.frame}>
        <div
          className="table-scroll"
          role="region"
          aria-label={tr("{value0}: beatmaps", { value0: pool.name })}
          tabIndex={0}
        >
          <table className="mappool-sheet">
            <caption className="sr-only">
              {groups
                .map(
                  ({ category }) =>
                    `${pool.name}: ${category} / ${categoryName(category)}`,
                )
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
              <col className={`mappool-extra ${styles.colCombo}`} />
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
                  {tr(getDifficulty ? "SR" : "Base SR")}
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
                <th className={`mappool-extra ${styles.num}`} scope="col">
                  {tr("Max combo")}
                </th>
                <th scope="col" className="mappool-actions-cell">
                  <span className="sr-only">{tr("Actions")}</span>
                </th>
              </tr>
            </thead>
            {groups.map(({ category, entries }, index) => {
              const groupId = `${prefix}-maps-${category}${preserveEntryOrder ? `-${index}` : ""}`;
              return (
                <tbody
                  key={groupId}
                  id={groupId}
                  className={styles.group}
                  data-category={category}
                >
                  {entries.map((entry) => (
                    <MappoolRow
                      key={entry.id}
                      entry={entry}
                      actions={replayAction?.(entry)}
                      fmMode={pool.fmMode}
                      onSelect={onSelect}
                      display={getDifficulty?.(entry)}
                    />
                  ))}
                </tbody>
              );
            })}
          </table>
        </div>

        {hasFM && (
          <p className={`mappool-fm-note muted small ${styles.fmNoteBar}`}>
            {fmLabel}:{" "}
            {pool.fmRestrictions ||
              tr("Detailed mod restrictions have not been published.")}
          </p>
        )}
      </div>
    </div>
  );
}
