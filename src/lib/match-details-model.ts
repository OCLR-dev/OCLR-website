import { hasStatisticsAdjudication } from "./statistics-snapshot";
import type { MatchGame, MatchScore, ReviewedResult } from "./match-model";
import type { HistoricalArchive } from "./historical-archive";
import {
  statisticsScores,
  type StatisticsSnapshot,
} from "./archive-statistics-model";
import type { ExplicitReadData } from "./explicit-read-contracts";
import { statisticsScore } from "./statistics-score";
import { slotLabel } from "./mappool-model";
import { applyScoreSupplements } from "./match-score-supplement";

export type MatchDetailScore = {
  osuId: number;
  username: string;
  teamId: string | null;
  lobbyTeam: MatchScore["team"];
  slot: number | null;
  total: number | null;
  effectiveTotal: number | null;
  statisticsTotal?: number | null;
  statisticsMultiplier?: number;
  accuracy: number | null;
  combo: number | null;
  passed: boolean | null;
  mods: string[];
  modsKnown: boolean;
  supplemented?: true;
  hits: NonNullable<MatchScore["hitCounts"]> | null;
  included: boolean;
  mapping: "roster" | "substitution" | "provider" | null;
  providerScores: {
    score: number | null;
    legacy: number | null;
    total: number | null;
  };
};
export type MatchDetailGame = {
  exMode?: boolean;
  offline?: true;
  sourceLabel?: string;
  mpId: number;
  gameId: number;
  revision: string;
  beatmapId: number | null;
  beatmap: MatchGame["beatmap"];
  poolSlot?: { poolId: string; poolName: string; slot: string; anchor: string };
  startTime: string | null;
  endTime: string | null;
  mode: string | null;
  teamType: string | null;
  scoringType: string | null;
  mods: string[];
  modsKnown: boolean;
  included: boolean;
  rosterMapping: boolean;
  excludedReason?: NonNullable<
    StatisticsSnapshot["excludedGames"]
  >[number]["reason"];
  scores: MatchDetailScore[];
  withheldScores: number;
  rawTotals: [number | null, number | null];
  effectiveTotals: [number | null, number | null];
};

export function uniqueBeatmap<T extends { beatmapId: number | null }>(
  entries: readonly T[],
  beatmapId: number | null,
): T | undefined {
  if (beatmapId === null) return undefined;
  const matches = entries.filter((entry) => entry.beatmapId === beatmapId);
  return matches.length === 1 ? matches[0] : undefined;
}
export type MatchDetails = {
  sources: {
    mpId: number;
    revision: string;
    complete: boolean;
    offline?: true;
    label?: string;
  }[];
  games: MatchDetailGame[];
  teamIds: [string, string];
  failedScorePolicy: "include" | "zero" | null;
  technicalAdjudication: boolean;
  rating: ExplicitReadData<"matchRatingWorkspace"> | null;
};
/** Statistical adjustments do not replace reviewed contributions or match wins. */
export function withStatisticsScores(
  details: MatchDetails,
  ezScoreMultiplier = 1,
): MatchDetails {
  if (ezScoreMultiplier === 1) return details;
  return {
    ...details,
    games: details.games.map((game) => ({
      ...game,
      scores: game.scores.map((score) => ({
        ...score,
        statisticsMultiplier: [...game.mods, ...score.mods].includes("EZ")
          ? ezScoreMultiplier
          : 1,
        statisticsTotal:
          score.included && score.effectiveTotal !== null
            ? statisticsScore(
                score.effectiveTotal,
                [...game.mods, ...score.mods],
                ezScoreMultiplier,
              ).score
            : null,
      })),
    })),
  };
}
export function detailScore(
  s: MatchScore,
  username: string,
  teamId: string | null,
  included: boolean,
  zeroFailed: boolean,
  mapping: MatchDetailScore["mapping"],
  mode?: MatchGame["mode"],
): MatchDetailScore {
  const value = (key: string) =>
    typeof s.providerFields[key] === "number"
      ? (s.providerFields[key] as number)
      : null;
  const hits = s.hitCounts ? { ...s.hitCounts } : null;
  // osu! omits zero judgements from modern legacy MP score statistics.
  if (
    mode === "osu" &&
    s.providerFields.type === "legacy_match_score" &&
    hits &&
    Object.values(hits).some((count) => count !== null && count > 0)
  ) {
    hits.great ??= 0;
    hits.ok ??= 0;
    hits.meh ??= 0;
    hits.miss ??= 0;
  }
  return {
    osuId: s.osuId!,
    username,
    teamId,
    lobbyTeam: s.team,
    slot: s.slot,
    total: s.total,
    effectiveTotal: included
      ? zeroFailed && s.passed === false
        ? 0
        : s.total
      : null,
    accuracy: s.accuracy,
    combo: s.combo,
    passed: s.passed,
    mods: [...s.mods],
    modsKnown: !s.problems.includes("Player mod data is unavailable."),
    hits,
    included,
    mapping,
    providerScores: {
      score: value("score"),
      legacy: value("legacy_total_score"),
      total: value("total_score"),
    },
  };
}
export function detailGame(
  g: MatchGame,
  mpId: number,
  revision: string,
  included: boolean,
  scores: MatchDetailScore[],
  teamIds: [string, string],
  rosterMapping = false,
): MatchDetailGame {
  const totals = (effective: boolean): [number | null, number | null] =>
    teamIds.map((id) => {
      const rows = scores.filter(
        (s) => s.teamId === id && (!effective || s.included),
      );
      // A missing/private/unmapped score makes a total unknown, never a fabricated zero.
      if (
        !rows.length ||
        (!effective && scores.length !== g.scores.length) ||
        scores.some((s) => s.teamId === null && (!effective || s.included)) ||
        (effective && !included)
      )
        return null;
      const values = rows.map((s) => (effective ? s.effectiveTotal : s.total));
      return values.some((v) => v === null)
        ? null
        : values.reduce<number>((n, v) => n + v!, 0);
    }) as [number | null, number | null];
  return {
    mpId,
    gameId: g.id,
    revision,
    beatmapId: g.beatmapId,
    beatmap: g.beatmap,
    startTime: g.startTime,
    endTime: g.endTime,
    mode: g.mode,
    teamType: g.teamType,
    scoringType: g.scoringType,
    mods: [...g.mods],
    modsKnown: !g.problems.includes("Game mod data is unavailable."),
    included,
    rosterMapping,
    scores,
    withheldScores: g.scores.length - scores.length,
    rawTotals: totals(false),
    effectiveTotals: totals(true),
  };
}
export function sortDetailGames(games: MatchDetailGame[]) {
  const time = (value: string | null) =>
    value === null ? Infinity : Date.parse(value);
  return games.sort(
    (a, b) =>
      time(a.startTime) - time(b.startTime) ||
      a.gameId - b.gameId ||
      a.mpId - b.mpId,
  );
}
export function reviewedMatchDetails(
  proposal: ReviewedResult,
  games: MatchGame[],
  mpId: number,
  revision: number,
  identities: Map<number, string>,
  publicPool?: {
    id: string;
    name: string;
    entries: readonly {
      id: string;
      beatmapId: number;
      category: string;
      position: number;
    }[];
  },
  useLobbySides = false,
): MatchDetails {
  const snapshot = proposal.poolSnapshot;
  const projected = games.map((game) => {
    const supplements = proposal.scoreSupplement?.scores;
    const g = applyScoreSupplements(game, supplements);
    const reviewed = proposal.games.find((r) => r.gameId === g.id);
    const decision = proposal.decisions.find((d) => d.gameId === g.id);
    const scores = g.scores.flatMap((s) => {
      const username = s.osuId === null ? undefined : identities.get(s.osuId);
      if (username === undefined) return [];
      const attribution = reviewed?.attribution?.find(
        (a) => a.osuId === s.osuId,
      );
      const roster = proposal.rosterSnapshot.filter((r) =>
        r.osuIds.includes(s.osuId!),
      );
      const substitution = proposal.rulesSnapshot?.allowSubstitutions
        ? decision?.substitutions.find((a) => a.osuId === s.osuId)
        : undefined;
      const lobbyTeamId =
        useLobbySides && (s.team === "red" || s.team === "blue")
          ? proposal.teamIds[s.team === "red" ? 0 : 1]
          : null;
      const teamId =
        lobbyTeamId ??
        attribution?.teamId ??
        (roster.length === 1 ? roster[0].teamId : substitution?.teamId) ??
        null;
      const result = detailScore(
        s,
        username,
        teamId,
        !!reviewed,
        proposal.rulesSnapshot?.failedScorePolicy === "zero",
        lobbyTeamId
          ? "provider"
          : (attribution?.evidence ??
              (roster.length === 1
                ? "roster"
                : substitution
                  ? "substitution"
                  : null)),
        g.mode,
      );
      if (
        supplements?.some((row) => row.gameId === g.id && row.osuId === s.osuId)
      )
        result.supplemented = true;
      return [result];
    });
    const result = detailGame(
      g,
      mpId,
      String(revision),
      !!reviewed,
      scores,
      proposal.teamIds,
    );
    if (reviewed?.exMode) result.exMode = true;
    if (reviewed)
      result.effectiveTotals = [reviewed.homeScore, reviewed.awayScore];
    if (publicPool && snapshot?.poolId === publicPool.id) {
      const saved = uniqueBeatmap(snapshot.entries, g.beatmapId);
      const published = uniqueBeatmap(publicPool.entries, g.beatmapId);
      if (
        saved &&
        published?.category === saved.category &&
        published.position === saved.position
      )
        result.poolSlot = {
          poolId: publicPool.id,
          poolName: publicPool.name,
          slot: slotLabel(saved.category, saved.position),
          anchor: `map-${published.id}`,
        };
    }
    return result;
  });
  return {
    sources: [{ mpId, revision: String(revision), complete: true }],
    games: sortDetailGames(projected),
    teamIds: proposal.teamIds,
    failedScorePolicy: proposal.rulesSnapshot?.failedScorePolicy ?? "include",
    technicalAdjudication: false,
    rating: null,
  };
}
export function archiveMatchDetails(
  archive: HistoricalArchive,
  fixtureId: string,
  snapshots: { snapshot: StatisticsSnapshot; revision: string }[],
): MatchDetails {
  const fixture = archive.matches.find((f) => f.id === fixtureId)!;
  const teamIds: [string, string] = [fixture.teamA, fixture.teamB];
  const games = snapshots.flatMap(({ snapshot: s, revision }) => {
    const pool = archive.pools.find((p) => p.id === s.poolId);
    return s.source.games.map((g) => {
      const included = s.included.includes(g.id);
      const retained = statisticsScores(g, s.excludedScores);
      const scores = g.scores.flatMap((score) => {
        const p = archive.players.find((p) => p.osuId === score.osuId);
        if (!p) return [];
        return [
          detailScore(
            score,
            p.username,
            p.teamId && teamIds.includes(p.teamId) ? p.teamId : null,
            included && retained.includes(score),
            false,
            "roster",
            g.mode,
          ),
        ];
      });
      const map = pool && uniqueBeatmap(pool.maps, g.beatmapId);
      const provenance = s.source.provenance;
      return {
        ...detailGame(
          g,
          s.source.match.id,
          revision,
          included,
          scores,
          teamIds,
          s.rosterTeamGames?.includes(g.id),
        ),
        ...(provenance
          ? { offline: true as const, sourceLabel: provenance.title }
          : {}),
        ...(pool && map
          ? {
              poolSlot: {
                poolId: pool.id,
                poolName: pool.name,
                slot: map.slot,
                anchor: `map-${map.slot}`,
              },
            }
          : {}),
        ...(included
          ? {}
          : {
              excludedReason:
                s.excludedGames?.find((e) => e.gameId === g.id)?.reason ??
                ("unknown" as const),
            }),
      };
    });
  });
  return {
    sources: snapshots.map(({ snapshot: s, revision }) => ({
      mpId: s.source.match.id,
      revision,
      complete: s.source.complete,
      ...(s.source.provenance
        ? {
            offline: true as const,
            label: s.source.provenance.title,
          }
        : {}),
    })),
    games: sortDetailGames(games),
    teamIds,
    failedScorePolicy: "include",
    technicalAdjudication: snapshots.some((s) =>
      hasStatisticsAdjudication(s.snapshot),
    ),
    rating: null,
  };
}
