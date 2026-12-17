import {
  eventMappoolRows,
  type EventPoolFixture,
} from "./archive-mappool-statistics";
import type { EventScore } from "./event-statistics";
import {
  eventGameKey,
  eventMapKey,
  eventTeamGameKey,
  eventTeamGames,
} from "./event-statistics-model";
import { mappoolSlotOrder, slotLabel } from "./mappool-model";
import { displayMods } from "./mod-colors";
import type { publicMappools } from "./mappool-reads";

export type StatisticsPool = Awaited<ReturnType<typeof publicMappools>>[number];

const slotCollator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

export function slotCategory(slot: string): string {
  const cleaned = slot.trim().toUpperCase().replace(/\d+$/, "");
  return cleaned || "NM";
}

export function compareSlots(a: string, b: string): number {
  const catA = slotCategory(a);
  const catB = slotCategory(b);
  const orderA = mappoolSlotOrder.indexOf(
    catA as (typeof mappoolSlotOrder)[number],
  );
  const orderB = mappoolSlotOrder.indexOf(
    catB as (typeof mappoolSlotOrder)[number],
  );
  const rankA = orderA === -1 ? 99 : orderA;
  const rankB = orderB === -1 ? 99 : orderB;
  if (rankA !== rankB) return rankA - rankB;
  return slotCollator.compare(a, b);
}

export function parsePlayMods(mods: string): string[] {
  const raw = mods.trim() ? mods.trim().split(/\s+/) : [];
  return displayMods(raw).map((mod) => mod.toUpperCase());
}

export function computeTeamMods(plays: readonly EventScore[]): string[] {
  const byPlayer = plays.map((play) =>
    [...new Set(parsePlayMods(play.mods).filter((mod) => mod !== "NM"))].sort(),
  );
  if (!byPlayer.length) return [];
  const first = byPlayer[0].join("+");
  if (byPlayer.every((mods) => mods.join("+") === first)) return byPlayer[0];
  return ["FM"];
}

function averageNumbers(values: readonly (number | null)[]): number | null {
  let sum = 0;
  let count = 0;
  for (const value of values) {
    if (value !== null && Number.isFinite(value)) {
      sum += value;
      count += 1;
    }
  }
  return count ? sum / count : null;
}

export type BeatmapArtLookup = {
  setId: number | null;
  artist: string | null;
  title: string;
  difficulty: string | null;
  downloadMirror?: string | null;
};

export function buildBeatmapArtMap(
  pools: readonly StatisticsPool[],
): Map<number, BeatmapArtLookup> {
  const map = new Map<number, BeatmapArtLookup>();
  for (const pool of pools) {
    for (const entry of pool.entries) {
      if (!map.has(entry.beatmapId)) {
        map.set(entry.beatmapId, {
          setId: entry.metadata.setId,
          artist: entry.metadata.artist,
          title: entry.metadata.title,
          difficulty: entry.metadata.difficulty,
          downloadMirror: entry.downloadMirror,
        });
      }
    }
  }
  return map;
}

/* =========================================================
   1. #mappools — Mappool Score Summary Rows (Option C)
   ========================================================= */

export type MappoolScoreRow = {
  key: string;
  slot: string;
  category: string;
  beatmapId: number | null;
  setId: number | null;
  artist: string | null;
  title: string;
  difficulty: string | null;
  roundLabel: string;
  playCount: number;
  bestPlayer: {
    osuId: number;
    username: string;
    team: string;
    score: number;
    accuracy: number | null;
    mods: string[];
    mp: number | null;
  } | null;
  avgPlayerScore: number | null;
  avgAccuracy: number | null;
  bestTeam: {
    teamId: string;
    name: string;
    score: number;
    mp: number | null;
  } | null;
  avgTeamScore: number | null;
};

export type MappoolScoreSection = {
  id: string;
  name: string;
  stage: string;
  matchCount: number;
  playersPerTeam: number | null;
  rows: MappoolScoreRow[];
};

export function buildMappoolScoreSections({
  pools,
  scores,
  poolFixtures,
  round = "",
  team = "",
}: {
  pools: readonly StatisticsPool[];
  scores: readonly EventScore[];
  poolFixtures?: EventPoolFixture[];
  round?: string;
  team?: string;
}): MappoolScoreSection[] {
  if (pools.length) {
    return pools.map((pool) => {
      const poolBeatmapIds = new Set(pool.entries.map((e) => e.beatmapId));
      const poolScores = scores.filter(
        (s) =>
          s.mapId !== null &&
          poolBeatmapIds.has(s.mapId) &&
          (!pool.roundId || !s.roundId || s.roundId === pool.roundId) &&
          (!team || s.teamId === team),
      );
      const matchCount = new Set(poolScores.map((s) => s.fixture)).size;
      const ordered = mappoolSlotOrder.flatMap((category) =>
        pool.entries.filter((entry) => entry.category === category),
      );
      const rows: MappoolScoreRow[] = ordered.map((entry) => {
        const slot = slotLabel(entry.category, entry.position);
        const plays = poolScores.filter((s) => s.mapId === entry.beatmapId);
        const uniqueGames = new Set(plays.map(eventGameKey)).size;
        const best = [...plays].sort(
          (a, b) =>
            b.score - a.score ||
            a.osuId - b.osuId ||
            eventGameKey(a).localeCompare(eventGameKey(b)),
        )[0];
        const teamGames = eventTeamGames(plays);
        const topTeam = teamGames[0] ?? null;
        return {
          key: `${pool.id}:${entry.id}`,
          slot,
          category: entry.category,
          beatmapId: entry.beatmapId,
          setId: entry.metadata.setId,
          artist: entry.metadata.artist,
          title: entry.metadata.title,
          difficulty: entry.metadata.difficulty,
          roundLabel: pool.name,
          playCount: uniqueGames,
          bestPlayer: best
            ? {
                osuId: best.osuId,
                username: best.player,
                team: best.team,
                score: best.score,
                accuracy: best.accuracy,
                mods: parsePlayMods(best.mods),
                mp: best.mp,
              }
            : null,
          avgPlayerScore: averageNumbers(plays.map((p) => p.score)),
          avgAccuracy: averageNumbers(plays.map((p) => p.accuracy)),
          bestTeam: topTeam
            ? {
                teamId: topTeam.teamId,
                name: topTeam.name,
                score: topTeam.total,
                mp: topTeam.mp,
              }
            : null,
          avgTeamScore: averageNumbers(teamGames.map((g) => g.total)),
        };
      });
      return {
        id: pool.id,
        name: pool.name,
        stage: pool.stage,
        matchCount,
        playersPerTeam: pool.playersPerTeam ?? null,
        rows,
      };
    });
  }

  // Fallback for historical archive / preview editions without live pool objects
  const archiveRows = eventMappoolRows(
    [...scores],
    poolFixtures,
    round,
    team,
    "",
  );
  const byRound = new Map<string, typeof archiveRows>();
  for (const item of archiveRows) {
    const list = byRound.get(item.map.round) ?? [];
    list.push(item);
    byRound.set(item.map.round, list);
  }
  return [...byRound.entries()].map(([roundName, items]) => {
    const sorted = [...items].sort((a, b) =>
      compareSlots(a.map.slot, b.map.slot),
    );
    const matchCount = new Set(
      sorted.flatMap((i) => i.plays.map((p) => p.fixture)),
    ).size;
    return {
      id: `round:${roundName}`,
      name: roundName,
      stage: roundName,
      matchCount,
      playersPerTeam: null,
      rows: sorted.map(({ key, map, plays }) => {
        const best = [...plays].sort(
          (a, b) =>
            b.score - a.score ||
            a.osuId - b.osuId ||
            eventGameKey(a).localeCompare(eventGameKey(b)),
        )[0];
        const teamGames = eventTeamGames(plays);
        const topTeam = teamGames[0] ?? null;
        return {
          key,
          slot: map.slot,
          category: slotCategory(map.slot),
          beatmapId: map.mapId,
          setId: null,
          artist: null,
          title: map.title,
          difficulty: null,
          roundLabel: map.round,
          playCount: new Set(plays.map(eventGameKey)).size,
          bestPlayer: best
            ? {
                osuId: best.osuId,
                username: best.player,
                team: best.team,
                score: best.score,
                accuracy: best.accuracy,
                mods: parsePlayMods(best.mods),
                mp: best.mp,
              }
            : null,
          avgPlayerScore: averageNumbers(plays.map((p) => p.score)),
          avgAccuracy: averageNumbers(plays.map((p) => p.accuracy)),
          bestTeam: topTeam
            ? {
                teamId: topTeam.teamId,
                name: topTeam.name,
                score: topTeam.total,
                mp: topTeam.mp,
              }
            : null,
          avgTeamScore: averageNumbers(teamGames.map((g) => g.total)),
        };
      }),
    };
  });
}

/* =========================================================
   2. #beatmap-player — All Plays Leaderboard
   ========================================================= */

export type BeatmapPlayerRow = {
  key: string;
  slot: string;
  category: string;
  mapKey: string;
  beatmapId: number | null;
  setId: number | null;
  artist: string | null;
  title: string;
  difficulty: string | null;
  osuId: number;
  player: string;
  teamId: string;
  team: string;
  score: number;
  rawScore: number;
  scoreMultiplier: number;
  accuracy: number | null;
  combo: number | null;
  mods: string[];
  mp: number | null;
  fixture: string;
  fixtureLabel: string | null;
  isPb: boolean;
};

export function buildBeatmapPlayerRows(
  plays: readonly EventScore[],
  artMap: ReadonlyMap<number, BeatmapArtLookup>,
): BeatmapPlayerRow[] {
  // Determine each player's highest score per beatmap key so PB-only toggle works accurately
  const bestByMapAndPlayer = new Map<string, string>();
  const bestScoreByMapAndPlayer = new Map<string, number>();
  for (const play of plays) {
    const mapKey = eventMapKey(play);
    const pbKey = `${mapKey}::${play.osuId}`;
    const playId = `${eventGameKey(play)}::${play.osuId}`;
    const prev = bestScoreByMapAndPlayer.get(pbKey);
    if (prev === undefined || play.score > prev) {
      bestScoreByMapAndPlayer.set(pbKey, play.score);
      bestByMapAndPlayer.set(pbKey, playId);
    }
  }

  return plays.map((play, index) => {
    const mapKey = eventMapKey(play);
    const pbKey = `${mapKey}::${play.osuId}`;
    const playId = `${eventGameKey(play)}::${play.osuId}`;
    const art = play.mapId !== null ? artMap.get(play.mapId) : undefined;
    return {
      key: `${playId}::${index}`,
      slot: play.slot,
      category: slotCategory(play.slot),
      mapKey,
      beatmapId: play.mapId,
      setId: art?.setId ?? null,
      artist: art?.artist ?? null,
      title: art?.title ?? play.title,
      difficulty: art?.difficulty ?? null,
      osuId: play.osuId,
      player: play.player,
      teamId: play.teamId,
      team: play.team,
      score: play.score,
      rawScore: play.rawScore ?? play.score,
      scoreMultiplier: play.scoreMultiplier ?? 1,
      accuracy: play.accuracy,
      combo: play.combo,
      mods: parsePlayMods(play.mods),
      mp: play.mp,
      fixture: play.fixture,
      fixtureLabel: play.fixtureLabel ?? null,
      isPb: bestByMapAndPlayer.get(pbKey) === playId,
    };
  });
}

/* =========================================================
   3. #beatmap-team — 1 Row = 1 Team Game (+ Expandable Roster)
   ========================================================= */

export type BeatmapTeamRosterItem = {
  osuId: number;
  player: string;
  score: number;
  accuracy: number | null;
  combo: number | null;
  mods: string[];
};

export type BeatmapTeamRow = {
  key: string;
  slot: string;
  category: string;
  beatmapId: number | null;
  setId: number | null;
  artist: string | null;
  title: string;
  difficulty: string | null;
  teamId: string;
  team: string;
  opponent: string | null;
  total: number;
  opponentTotal: number | null;
  margin: number | null;
  outcome: "win" | "loss" | "draw" | null;
  avgAccuracy: number | null;
  playerCount: number;
  exMode: boolean;
  teamMods: string[];
  mp: number | null;
  fixture: string;
  fixtureLabel: string | null;
  roster: BeatmapTeamRosterItem[];
};

export function buildBeatmapTeamRows(
  eligibleScores: readonly EventScore[],
  artMap: ReadonlyMap<number, BeatmapArtLookup>,
  teamFilter = "",
): BeatmapTeamRow[] {
  const byTeamGame = new Map<string, EventScore[]>();
  for (const score of eligibleScores) {
    const key = eventTeamGameKey(score);
    const list = byTeamGame.get(key);
    if (list) list.push(score);
    else byTeamGame.set(key, [score]);
  }

  const perGameTeams = new Map<
    string,
    { teamId: string; team: string; total: number }[]
  >();
  const intermediate = [...byTeamGame.entries()].map(([key, plays]) => {
    const gameKey = eventGameKey(plays[0]);
    const total = plays.reduce((sum, p) => sum + p.score, 0);
    const teamName = plays.map((p) => p.team).sort()[0];
    const entry = { teamId: plays[0].teamId, team: teamName, total };
    const sides = perGameTeams.get(gameKey) ?? [];
    sides.push(entry);
    perGameTeams.set(gameKey, sides);
    return { key, gameKey, plays, total, teamName };
  });

  return intermediate
    .filter(({ plays }) => !teamFilter || plays[0].teamId === teamFilter)
    .map(({ key, gameKey, plays, total, teamName }) => {
      const sample = plays[0];
      const sides = perGameTeams.get(gameKey) ?? [];
      const opponentSides = sides.filter((s) => s.teamId !== sample.teamId);
      const opponent =
        opponentSides.length === 1 ? opponentSides[0] : null;
      const margin = opponent ? total - opponent.total : null;
      const outcome: BeatmapTeamRow["outcome"] =
        margin === null
          ? null
          : margin > 0
            ? "win"
            : margin < 0
              ? "loss"
              : "draw";
      const art =
        sample.mapId !== null ? artMap.get(sample.mapId) : undefined;
      const roster: BeatmapTeamRosterItem[] = [...plays]
        .sort((a, b) => b.score - a.score || a.osuId - b.osuId)
        .map((p) => ({
          osuId: p.osuId,
          player: p.player,
          score: p.score,
          accuracy: p.accuracy,
          combo: p.combo,
          mods: parsePlayMods(p.mods),
        }));
      return {
        key,
        slot: sample.slot,
        category: slotCategory(sample.slot),
        beatmapId: sample.mapId,
        setId: art?.setId ?? null,
        artist: art?.artist ?? null,
        title: art?.title ?? sample.title,
        difficulty: art?.difficulty ?? null,
        teamId: sample.teamId,
        team: teamName,
        opponent: opponent?.team ?? null,
        total,
        opponentTotal: opponent?.total ?? null,
        margin,
        outcome,
        avgAccuracy: averageNumbers(plays.map((p) => p.accuracy)),
        playerCount: plays.length,
        exMode: plays.some((p) => p.exMode === true),
        teamMods: computeTeamMods(plays),
        mp: sample.mp,
        fixture: sample.fixture,
        fixtureLabel: sample.fixtureLabel ?? null,
        roster,
      };
    });
}

/* =========================================================
   4 & 5. #team-placements & #player-placements Matrix
   ========================================================= */

export type PlacementMatrixMap = {
  key: string;
  slot: string;
  category: string;
  title: string;
  beatmapId: number | null;
  round: string;
};

export type PlacementMatrixCell = {
  rank: number;
  score: number;
  totalCompetitors: number;
};

export type PlacementMatrixRow = {
  id: string;
  osuId: number | null;
  name: string;
  team: string | null;
  avgPlacement: number | null;
  avgScore: number | null;
  mapsPlayed: number;
  firstPlaceCount: number;
  cells: Record<string, PlacementMatrixCell | null>;
};

export type PlacementMatrixData = {
  maps: PlacementMatrixMap[];
  categories: string[];
  rows: PlacementMatrixRow[];
  totalParticipants: number;
};

export function buildPlacementMatrix({
  eligibleScores,
  mode,
  teamFilter = "",
  categoryFilter = "",
  minMaps = 0,
}: {
  eligibleScores: readonly EventScore[];
  mode: "team" | "player";
  teamFilter?: string;
  categoryFilter?: string;
  minMaps?: number;
}): PlacementMatrixData {
  // Group all played maps in the eligible scope
  const mapGroups = new Map<
    string,
    { meta: PlacementMatrixMap; plays: EventScore[] }
  >();
  for (const score of eligibleScores) {
    const key = eventMapKey(score);
    const existing = mapGroups.get(key);
    if (existing) {
      existing.plays.push(score);
    } else {
      mapGroups.set(key, {
        meta: {
          key,
          slot: score.slot,
          category: slotCategory(score.slot),
          title: score.title,
          beatmapId: score.mapId,
          round: score.round,
        },
        plays: [score],
      });
    }
  }

  const allMaps = [...mapGroups.values()].sort(
    (a, b) =>
      compareSlots(a.meta.slot, b.meta.slot) ||
      a.meta.title.localeCompare(b.meta.title),
  );
  const categories = mappoolSlotOrder.filter((cat) =>
    allMaps.some((m) => m.meta.category === cat),
  );
  const scopedMaps = categoryFilter
    ? allMaps.filter((m) => m.meta.category === categoryFilter)
    : allMaps;

  // Compute full-population rank per map so filtering by team keeps true rank
  const placementsByMap = new Map<
    string,
    { ranks: Map<string, PlacementMatrixCell>; totalCompetitors: number }
  >();

  for (const { meta, plays } of scopedMaps) {
    const best = new Map<string, number>();
    if (mode === "team") {
      for (const game of eventTeamGames(plays)) {
        const prev = best.get(game.teamId);
        if (prev === undefined || game.total > prev) {
          best.set(game.teamId, game.total);
        }
      }
    } else {
      for (const play of plays) {
        const id = String(play.osuId);
        const prev = best.get(id);
        if (prev === undefined || play.score > prev) {
          best.set(id, play.score);
        }
      }
    }
    const sorted = [...best.entries()].sort((a, b) => b[1] - a[1]);
    const ranks = new Map<string, PlacementMatrixCell>();
    let rank = 0;
    sorted.forEach(([id, score], index) => {
      if (index === 0 || score !== sorted[index - 1][1]) rank = index + 1;
      ranks.set(id, { rank, score, totalCompetitors: sorted.length });
    });
    placementsByMap.set(meta.key, {
      ranks,
      totalCompetitors: sorted.length,
    });
  }

  // Group participant plays within the category-scoped maps
  const scopedMapKeys = new Set(scopedMaps.map((m) => m.meta.key));
  const participants = new Map<string, EventScore[]>();
  for (const score of eligibleScores) {
    if (!scopedMapKeys.has(eventMapKey(score))) continue;
    const id = mode === "team" ? score.teamId : String(score.osuId);
    const list = participants.get(id);
    if (list) list.push(score);
    else participants.set(id, [score]);
  }

  const allRows: PlacementMatrixRow[] = [...participants.entries()]
    .filter(([, plays]) => !teamFilter || plays.some((p) => p.teamId === teamFilter))
    .map(([id, plays]) => {
      const name =
        mode === "team"
          ? plays.map((p) => p.team).sort()[0]
          : plays.map((p) => p.player).sort()[0];
      const team = mode === "player" ? plays.map((p) => p.team).sort()[0] : null;
      const cells: Record<string, PlacementMatrixCell | null> = {};
      const ranks: number[] = [];
      let firstPlaceCount = 0;
      for (const { meta } of scopedMaps) {
        const cell = placementsByMap.get(meta.key)?.ranks.get(id) ?? null;
        cells[meta.key] = cell;
        if (cell) {
          ranks.push(cell.rank);
          if (cell.rank === 1) firstPlaceCount += 1;
        }
      }
      const avgPlacement = ranks.length
        ? ranks.reduce((sum, r) => sum + r, 0) / ranks.length
        : null;
      const avgScore =
        mode === "team"
          ? averageNumbers(
              eventTeamGames(plays).map((game) => game.total),
            )
          : averageNumbers(plays.map((p) => p.score));
      return {
        id,
        osuId: mode === "player" ? plays[0].osuId : null,
        name,
        team,
        avgPlacement,
        avgScore,
        mapsPlayed: ranks.length,
        firstPlaceCount,
        cells,
      };
    });

  const filteredRows = allRows.filter((row) => row.mapsPlayed >= minMaps);

  return {
    maps: scopedMaps.map((m) => m.meta),
    categories,
    rows: filteredRows,
    totalParticipants: allRows.length,
  };
}
