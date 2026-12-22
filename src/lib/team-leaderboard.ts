import type { publicArchiveStatistics } from "./archive-statistics-reads";
import { draftBoardTiers } from "./award-tiers";
import { releasedDraftData } from "./draft-reads";
import type { Edition } from "./editions";
import { archiveWinner, recordedArchiveMatch } from "./historical-archive";
import { HttpError } from "./http-error";
import { normalizedAccuracy, rateRawScores, teamRawRatings } from "./mra-v4";
import { basePlayerClass } from "./player-class";
import { minimumCountedScore } from "./player-map-performance-model";
import { publicCompetition } from "./public-competition";
import type { TeamRankingSnapshot } from "./ranking-snapshot-model";
import { publicSeasonSeries } from "./ratings";
import { seriesRatingGame, type SeriesGame } from "./season-series-model";
import { archiveSeasonSeries } from "./season-series-source";
import { archiveTeamPlacements, liveTeamPlacements } from "./team-placement";
import { publishedTeams } from "./team-reads";
import { midrankIndices } from "./yumu-rating";

type Row = TeamRankingSnapshot["teams"][number];
type Member = Row["members"][number];
type Side = Pick<Row, "id" | "name" | "avatarKey" | "captainId" | "members">;
type Match = { id: string; sides: string[]; winner: string | null };
type Season = {
  slug: string;
  season: string;
  teams: Side[];
  matches: Match[];
  games: SeriesGame[];
  placements: Map<string, string>;
};

function archiveTeams(archive: NonNullable<Edition["archive"]>): Side[] {
  return archive.teams.flatMap(({ id, name }) => {
    const members = new Map<number, Member>();
    let captainId: number | null = null;
    for (const player of archive.players) {
      if (player.teamId !== id || !["captain", "player"].includes(player.role))
        continue;
      const { osuId, username, tier } = player;
      if (player.role === "captain") captainId = osuId;
      members.set(osuId, {
        osuId,
        username,
        tier,
        ...(player.sourceRole === "VICE" ? { vice: true } : {}),
      });
    }
    for (const replacement of archive.rosterReplacements ?? []) {
      if (replacement.teamId !== id) continue;
      for (const { osuId, username } of replacement.people)
        if (osuId && !members.has(osuId))
          members.set(osuId, { osuId, username, tier: replacement.tier });
    }
    return captainId
      ? [
          {
            id,
            name,
            captainId,
            avatarKey: null,
            members: [...members.values()],
          },
        ]
      : [];
  });
}

async function liveTeams(slug: string): Promise<Side[]> {
  const draft = await releasedDraftData(slug, true);
  const tiers = draft && draftBoardTiers(draft.snapshot, draft.turnSequence);
  const teams = await publishedTeams(slug);
  return teams.flatMap(
    ({ id, name, avatarKey, captainId, captainName, members }) => {
      if (!members) return [];
      const players = members
        .filter((p) => p.osuId !== captainId)
        .map(({ osuId, username }) => ({
          osuId,
          username,
          tier: tiers?.get(osuId) ?? null,
        }));
      return [
        {
          id,
          name,
          avatarKey,
          captainId,
          members: [
            { osuId: captainId, username: captainName, tier: 0 },
            ...players,
          ],
        },
      ];
    },
  );
}

export type StatisticsTeamMember = {
  osuId: number;
  username: string;
  tier: number | null;
  vice?: boolean;
};

export type StatisticsTeamRoster = {
  avatarKey: string | null;
  members: StatisticsTeamMember[];
};

/** Roster order used by the team cards: captain, vice captain, then T1..Tn. */
export async function statisticsTeamRosters(
  slug: string,
  archive?: Edition["archive"],
): Promise<Record<string, StatisticsTeamRoster>> {
  const teams = archive ? archiveTeams(archive) : await liveTeams(slug);
  return Object.fromEntries(
    teams.map((team) => [
      team.id,
      {
        avatarKey: team.avatarKey,
        members: [...team.members]
          .sort(
            (a, b) =>
              Number(b.osuId === team.captainId) -
                Number(a.osuId === team.captainId) ||
              Number(!!b.vice) - Number(!!a.vice) ||
              (a.tier ?? Infinity) - (b.tier ?? Infinity) ||
              a.osuId - b.osuId,
          )
          .map(({ osuId, username, tier, vice }) => ({
            osuId,
            username,
            tier,
            ...(vice ? { vice } : {}),
          })),
      },
    ]),
  );
}

function mean(values: number[]) {
  return values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null;
}

function rate(won: number, lost: number) {
  return won + lost ? won / (won + lost) : null;
}

/** One fixture has one vote in each average, even with multiple rooms,
 * different lineups, missing measurements or a longer series. */
export function rankTeams(seasons: Season[]): Row[] {
  const rows: Row[] = [];
  const samples = new Map<Row, { rras: number[] }>();
  for (const { slug, season, teams, matches, games, placements } of seasons) {
    const byMatch = Map.groupBy(games, (game) => game.fixtureId);
    const byTeam = new Map(
      teams.map((team) => [
        team.id,
        {
          team,
          wins: 0,
          losses: 0,
          appearances: 0,
          mapsWon: 0,
          mapsLost: 0,
          accuracy: [] as number[],
          combo: [] as number[],
          rras: [] as number[],
        },
      ]),
    );
    for (const { id, sides, winner } of matches) {
      if (
        sides.length !== 2 ||
        sides[0] === sides[1] ||
        !sides.every((side) => byTeam.has(side))
      )
        continue;
      const maps = (byMatch.get(id) ?? []).filter(
        (game) =>
          game.teamIds.length === 2 &&
          sides.every((side) => game.teamIds.includes(side)),
      );
      const ratings = maps.map((game) =>
        teamRawRatings(seriesRatingGame(game)),
      );
      for (const side of sides) {
        const row = byTeam.get(side)!;
        row.appearances++;
        if (winner === side) row.wins++;
        else if (winner !== null) row.losses++;
        const accuracy: number[] = [];
        const combo: number[] = [];
        for (const [index, game] of maps.entries()) {
          if (game.winnerTeamId === side) row.mapsWon++;
          else if (game.winnerTeamId !== null) row.mapsLost++;
          const raw = ratings[index].get(side);
          if (raw !== undefined) row.rras.push(raw);
          for (const score of game.scores) {
            if (
              score.teamId !== side ||
              (score.rawTotal ?? score.total) < minimumCountedScore
            )
              continue;
            const acc = normalizedAccuracy(score.accuracy ?? null);
            if (acc !== null) accuracy.push(acc);
            if (score.combo != null && score.combo >= 0)
              combo.push(score.combo);
          }
        }
        const acc = mean(accuracy);
        const streak = mean(combo);
        if (acc !== null) row.accuracy.push(acc);
        if (streak !== null) row.combo.push(streak);
      }
    }
    for (const {
      team,
      wins,
      losses,
      appearances,
      mapsWon,
      mapsLost,
      accuracy,
      combo,
      rras,
    } of byTeam.values()) {
      if (!appearances) continue;
      // Captain first, then the marked vice captain, then T1..Tn; an
      // unmarked member without a tier stays after the drafted players.
      const members = [...team.members].sort(
        (a, b) =>
          Number(b.osuId === team.captainId) -
            Number(a.osuId === team.captainId) ||
          Number(!!b.vice) - Number(!!a.vice) ||
          (a.tier ?? Infinity) - (b.tier ?? Infinity) ||
          a.osuId - b.osuId,
      );
      const row: Row = {
        ...team,
        members,
        slug,
        season,
        placement: placements.get(team.id) ?? null,
        classCategory: null,
        mra: null,
        wins,
        losses,
        appearances,
        winRate: rate(wins, losses),
        mapsWon,
        mapsLost,
        mapWinRate: rate(mapsWon, mapsLost),
        averageAccuracy: mean(accuracy),
        averageCombo: mean(combo),
      };
      rows.push(row);
      if (rras.length) samples.set(row, { rras });
    }
  }
  const rated = [...rateRawScores(samples)];
  for (const [row, rating] of rated) row.mra = rating.mra;
  // Treat each team as one classified player. Teams have no RWS, so only the
  // v1 ERA/DRA category applies; its colour is reused by the leaderboard.
  const classified = rated.map(([row, rating]) => ({
    row,
    rating,
    eraIndex: null as number | null,
    draIndex: null as number | null,
  }));
  midrankIndices(
    classified,
    (a, b) => b.rating.era - a.rating.era,
    (entry, index) => {
      entry.eraIndex = index;
    },
  );
  midrankIndices(
    classified,
    (a, b) => b.rating.dra - a.rating.dra,
    (entry, index) => {
      entry.draIndex = index;
    },
  );
  for (const entry of classified)
    entry.row.classCategory =
      entry.eraIndex === null || entry.draIndex === null
        ? null
        : basePlayerClass(entry.eraIndex, entry.draIndex);
  for (const row of rows)
    if (row.mra === null) row.classCategory = "UN";
  return rows.sort(
    (a, b) =>
      (b.mra ?? -1) - (a.mra ?? -1) ||
      b.wins - a.wins ||
      a.slug.localeCompare(b.slug) ||
      a.id.localeCompare(b.id),
  );
}

export async function projectTeamLeaderboard(
  editions: readonly Edition[],
  readStatistics: typeof publicArchiveStatistics,
): Promise<TeamRankingSnapshot> {
  const seasons: Season[] = [];
  const unavailableEditions: string[] = [];
  for (const { slug, name, season, archive, ezScoreMultiplier } of editions) {
    const identity = { slug, season: season ?? name };
    if (archive) {
      let games: SeriesGame[] = [];
      try {
        const statistics = await readStatistics(slug);
        games = archiveSeasonSeries(statistics).games.map((game) => ({
          ...game,
          ezScoreMultiplier: ezScoreMultiplier ?? 1.5,
        }));
      } catch (error) {
        if (!(error instanceof HttpError) || error.status !== 404) throw error;
        unavailableEditions.push(slug);
      }
      const matches = archive.matches
        .filter(recordedArchiveMatch)
        .map((match) => {
          const sides = [match.teamA, match.teamB];
          const winner = archiveWinner(match);
          return {
            id: match.id,
            sides,
            winner: winner === null ? null : sides[winner],
          };
        });
      seasons.push({
        ...identity,
        teams: archiveTeams(archive),
        matches,
        games,
        placements: archiveTeamPlacements(archive),
      });
    } else {
      const teams = await liveTeams(slug);
      if (teams.length < 2) continue;
      const competition = await publicCompetition(slug);
      const matches = (competition?.fixtures ?? []).flatMap(
        ({ id, home, away, result, stage, status }) =>
          result &&
          stage !== "exhibition" &&
          status !== "cancelled" &&
          home.team &&
          away.team
            ? [
                {
                  id,
                  sides: [home.team.id, away.team.id],
                  winner: result.draw ? null : result.winnerTeamId,
                },
              ]
            : [],
      );
      if (!matches.length) continue;
      const series = await publicSeasonSeries(slug);
      seasons.push({
        ...identity,
        teams,
        matches,
        games: series?.games ?? [],
        placements: liveTeamPlacements(
          competition?.fixtures ?? [],
          teams.map((team) => team.id),
          slug,
          competition?.playoffs,
        ),
      });
    }
  }
  const teams = rankTeams(seasons);
  return {
    teams,
    editions: new Set(teams.map((team) => team.slug)).size,
    unavailableEditions,
  };
}
