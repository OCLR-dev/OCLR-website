import { EmptyState, PageHeading } from "@/components/ui";
import { InfoHint } from "@/components/info-hint";
import type {
  BeatmapRankCardData,
  BeatmapStatKey,
} from "@/components/beatmap-rank-card";
import { BeatmapLeaderboardCards } from "@/components/beatmap-leaderboard-cards";
import {
  LeaderboardViewProvider,
  LeaderboardViewToggle,
} from "@/components/leaderboard-view";
import { RankingContext } from "@/components/ranking-context";
import { SeasonFilter } from "@/components/season-filter";
import { getAppTranslations } from "@/i18n/server";
import type { BeatmapLeaderboardRow } from "@/lib/ranking-snapshot-model";
import { beatmapLeaderboard } from "@/lib/saved-rankings";
import { scheduleCommittedRankingRefresh } from "@/lib/next-revalidation";
import { mixColor } from "@/lib/rank-colors";
import { remotePage } from "@/lib/remote-page";
import { seasonSlug } from "@/lib/season-filter";
import { beatmapSeasonOptions } from "@/lib/season-filter-data";
import { statRankPositions } from "@/lib/stat-rank-positions";

import styles from "../ranking-page.module.css";

/** Value used to rank each box colour; percentages are displayed as 0-100. */
const STAT_ACCESSORS: Record<
  BeatmapStatKey,
  (row: BeatmapLeaderboardRow) => number | null
> = {
  picks: (row) => row.picks,
  bans: (row) => row.bans,
  plays: (row) => row.plays,
  averageAccuracy: (row) =>
    row.averageAccuracy === null ? null : row.averageAccuracy * 100,
  averageCombo: (row) => row.averageCombo,
};

/**
 * Ten ranked shades per sign. Positive offsets rank from the smallest to the
 * largest (pale to red), negative offsets from the smallest magnitude to the
 * largest (pale to green); equal offsets share one shade. The mix runs in
 * 2.2 gamma space like the star scale.
 */
function offsetPalettes(offsets: number[]) {
  const build = (sorted: number[], target: string) => {
    const palette = new Map<number, string>();
    for (let start = 0; start < sorted.length;) {
      let end = start;
      while (end + 1 < sorted.length && sorted[end + 1] === sorted[start])
        end++;
      const position =
        sorted.length === 1 ? 0.5 : (start + end) / 2 / (sorted.length - 1);
      const tier = Math.min(9, Math.floor(position * 10 + 1e-9));
      const color = mixColor("#ffffff", target, (tier + 1) / 10);
      for (let index = start; index <= end; index++)
        palette.set(sorted[index], color);
      start = end + 1;
    }
    return palette;
  };
  return {
    positive: build(
      offsets.filter((value) => value > 0).sort((left, right) => left - right),
      "#d32f2f",
    ),
    negative: build(
      offsets.filter((value) => value < 0).sort((left, right) => right - left),
      "#2e7d32",
    ),
  };
}

/** Build the card props for every ranked beatmap. */
function rankCards(rows: BeatmapLeaderboardRow[]): BeatmapRankCardData[] {
  const statMaps = {} as Record<BeatmapStatKey, Map<number, number>>;
  for (const key of Object.keys(STAT_ACCESSORS) as BeatmapStatKey[]) {
    statMaps[key] = statRankPositions(
      rows,
      (row) => row.beatmapId,
      STAT_ACCESSORS[key],
    );
  }
  const offsets = rows
    .map((row) => row.fittedOffset)
    .filter(
      (value): value is number => value !== null && Number.isFinite(value),
    );
  const palettes = offsetPalettes(offsets);
  return rows.map((row, index) => {
    const statPositions = {} as Record<BeatmapStatKey, number | null>;
    for (const key of Object.keys(STAT_ACCESSORS) as BeatmapStatKey[]) {
      statPositions[key] = statMaps[key].get(row.beatmapId) ?? null;
    }
    const offset = row.fittedOffset;
    const color =
      offset === null
        ? "#aaaaaa"
        : offset === 0
          ? "#ffffff"
          : ((offset > 0 ? palettes.positive : palettes.negative).get(offset) ??
            "#ffffff");
    return {
      rank: index + 1,
      beatmapId: row.beatmapId,
      beatmapSetId: row.beatmapSetId,
      title: row.title,
      artist: row.artist ?? null,
      difficulty: row.difficulty,
      slot: row.slot,
      season: row.season,
      editionName: row.editionName,
      appearance: row.appearance,
      round: row.round,
      archive: row.archive,
      roundId: row.roundId,
      stars: row.stars,
      fittedStars: row.fittedStars,
      fittedOffset: row.fittedOffset,
      offsetColor: color,
      picks: row.picks,
      bans: row.bans,
      plays: row.plays,
      averageAccuracy: row.averageAccuracy,
      averageCombo: row.averageCombo,
      statPositions,
    };
  });
}

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return {
    title: tr("Beatmap leaderboard"),
    description: tr(
      "Beatmap difficulty, picks, bans, plays and score averages built from published mappools and match statistics.",
    ),
  };
}

async function BeatmapContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const tr = await getAppTranslations();
  const query = await searchParams;
  const data = await beatmapLeaderboard();
  if (data.state === "pending") scheduleCommittedRankingRefresh();
  const seasonOptions = beatmapSeasonOptions(data.maps);
  const requested = typeof query.season === "string" ? query.season : null;
  const selected =
    requested && seasonOptions.some((option) => option.slug === requested)
      ? requested
      : null;
  const maps = selected
    ? data.maps.filter((row) => seasonSlug(row.season) === selected)
    : data.maps;
  const cards = rankCards(maps);
  return (
    <LeaderboardViewProvider>
      <div className={`container page ${styles.page} ${styles.performance}`}>
        <RankingContext current="beatmap" />
        <PageHeading
          title={tr("Beatmap leaderboard")}
          info={
            <>
              <InfoHint label={tr("Explanation")}>
                <p className="muted small">
                  {tr(
                    "Each row groups one beatmap across the published editions that contained it. Difficulty uses the newest published star rating.",
                  )}
                </p>
                <p className="muted small">
                  {tr(
                    "Picks and bans count the map's appearances in published fixtures. Plays count every counted score on the map, and the averages only include scores that recorded that value.",
                  )}
                </p>
                <p className="muted small">
                  {tr(
                    "Fitted difficulty blends the star ranking with a guidance-score ranking, then reads the result back off the pool's star distribution. The offset is the fitted value minus the star rating; its colour ranks the positive and the negative offsets into ten shades each.",
                  )}
                </p>
              </InfoHint>
              {data.state === "ready" && data.maps.length > 0 && (
                <LeaderboardViewToggle className={styles.headingView} />
              )}
            </>
          }
        >
          <span className={`small ${styles.summary}`}>
            <span>
              {tr(
                "Beatmap difficulty, picks, bans, plays and score averages built from published mappools and match statistics.",
              )}
            </span>
            {data.state === "ready" && (
              <span className={styles.summaryStats}>
                {tr("{value0} maps · {value1} editions", {
                  value0: data.maps.length,
                  value1: data.editions,
                })}
                {data.unavailableEditions.length > 0 &&
                  ` · ${tr("{value0} editions unavailable", {
                    value0: data.unavailableEditions.length,
                  })}`}
              </span>
            )}
          </span>
        </PageHeading>
        {data.state === "pending" ? (
          <EmptyState title={tr("Leaderboard calculation pending")}>
            {tr(
              "The leaderboard is calculated in the background. Please check again shortly.",
            )}
          </EmptyState>
        ) : data.maps.length ? (
          <>
            <SeasonFilter
              options={seasonOptions}
              totalCount={data.maps.length}
              selected={selected}
              basePath="/ranking/beatmap"
              countUnit="maps"
            />
            {cards.length ? (
              <BeatmapLeaderboardCards
                maps={cards}
                defaultSort={{ key: "picks", dir: "desc" }}
                ariaLabel={tr("Beatmap leaderboard")}
              />
            ) : (
              <EmptyState title={tr("No beatmap statistics yet")}>
                {tr(
                  "The beatmap ranking appears after a season publishes its mappools and match statistics.",
                )}
              </EmptyState>
            )}
          </>
        ) : (
          <EmptyState title={tr("No beatmap statistics yet")}>
            {tr(
              "The beatmap ranking appears after a season publishes its mappools and match statistics.",
            )}
          </EmptyState>
        )}
      </div>
    </LeaderboardViewProvider>
  );
}

export default function BeatmapLeaderboardPage(
  props: Parameters<typeof BeatmapContent>[0],
) {
  return remotePage(() => BeatmapContent(props));
}
