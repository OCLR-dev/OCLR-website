import { playoffFormat, playoffStandings } from "./playoff-format";
import { getPublicEdition } from "./content";
import { seasonAppearanceFor, seasonNumber } from "./player-timeline";
import { archiveWinner, recordedArchiveMatch } from "./historical-archive";
import {
  tournamentPlacements,
  finalStandingsFinish,
  knockoutFinishBands,
  competitionStage,
  isFinalStandings,
  summarizePlayerCompetition,
  type CompetitionEditionRecord,
  type CompetitionMatchRecord,
  type PlayerCompetitionRecord,
} from "./player-competition-model";
import type { PublishedPlayer } from "./players";
import { publishedTeam } from "./team-reads";
import { publicCompetition } from "./public-competition";
import { archiveKeyVisual } from "./archive-key-visual";

/** The fields the participated-tournament strip needs from a public edition. */
export type ParticipatedTournamentEdition = {
  editionSlug: string;
  editionName: string;
  defaultAppearance: CompetitionEditionRecord["defaultAppearance"];
  season: string | null;
  /** The edition's cover art: its own branding, else the archived key visual. */
  artwork: string | null;
};

/**
 * Every edition this person appears in, newest season first. Published edition
 * metadata supplies the theme; a participation whose edition is no longer
 * public still keeps its authored name as a readable fallback.
 */
export function participatedTournamentEditions(
  participation: readonly PublishedPlayer[],
  editions: readonly {
    slug: string;
    name: string;
    season?: string | null;
    defaultAppearance?: CompetitionEditionRecord["defaultAppearance"];
    branding?: { logo?: string | null } | null;
    archive?: { sourceUrl: string } | null;
  }[],
): ParticipatedTournamentEdition[] {
  const published = new Map(editions.map((edition) => [edition.slug, edition]));
  const names = new Map<string, string>();
  for (const person of participation)
    names.set(person.editionSlug, person.editionName);
  return [...names]
    .map(([slug, name]) => {
      const edition = published.get(slug);
      return {
        editionSlug: slug,
        editionName: edition?.name ?? name,
        defaultAppearance:
          edition?.defaultAppearance ??
          seasonAppearanceFor(edition?.season ?? null),
        season: edition?.season ?? null,
        // Same precedence as the tournament directory card: an authored logo,
        // then the archived key visual that belongs to that edition alone.
        artwork:
          edition?.branding?.logo ||
          (edition?.archive
            ? (archiveKeyVisual(edition.archive, null)?.src ?? null)
            : null),
      };
    })
    .sort((a, b) => {
      const left = seasonNumber(a.season);
      const right = seasonNumber(b.season);
      if (left !== right) {
        if (left === null) return 1;
        if (right === null) return -1;
        return right - left;
      }
      return a.editionSlug.localeCompare(b.editionSlug, "en");
    });
}

/**
 * DEMO: reads only the public tournament/archive projections that a visitor can
 * already open. Private applications, unapproved proposals and unpublished
 * statistics never reach these totals.
 */
export async function playerCompetitionRecord(
  participation: PublishedPlayer[],
): Promise<PlayerCompetitionRecord> {
  const groups = new Map<string, PublishedPlayer[]>();
  for (const player of participation)
    groups.set(player.editionSlug, [
      ...(groups.get(player.editionSlug) ?? []),
      player,
    ]);
  const editions = await Promise.all(
    [...groups].map(([slug, people]) => editionRecord(slug, people)),
  );
  return summarizePlayerCompetition(editions);
}

async function editionRecord(
  slug: string,
  people: PublishedPlayer[],
): Promise<CompetitionEditionRecord> {
  // Coaches are not part of the playing roster; their seasons still appear below.
  const roster = people.filter(
    (p) => p.participation !== "coach" && p.role !== "coach",
  );
  const teams = new Map<string, { id: string; name: string }>();
  for (const person of roster)
    if (person.team) teams.set(person.team.id, person.team);
  const first = roster[0] ?? people[0];
  const placementPeople = roster.length ? roster : people;
  const base: CompetitionEditionRecord = {
    editionSlug: slug,
    editionName: first.editionName,
    defaultAppearance: null,
    season: null,
    team: teams.values().next().value ?? null,
    coachedTeams: [
      ...new Map(
        people.flatMap((p) => p.coachedTeams ?? []).map((t) => [t.id, t]),
      ).values(),
    ],
    role: first.role ?? null,
    sourceRole: first.sourceRole ?? null,
    tier: first.tier ?? null,
    captain: first.captain,
    placing: placementPeople.find((p) => p.placing != null)?.placing ?? null,
    placingRange:
      placementPeople.find((p) => p.placingRange != null)?.placingRange ?? null,
    groupRank: null,
    finish: null,
    champion: false,
    runnerUp: false,
    thirdPlace: false,
    matches: [],
    unavailable: false,
  };
  try {
    // The edition's stored season orders the player's tournaments newest first.
    const edition = await getPublicEdition(slug);
    base.season = edition?.season ?? null;
    base.defaultAppearance =
      edition?.defaultAppearance ??
      (edition?.season ? seasonAppearanceFor(edition.season) : null);
    if (base.team) {
      const teamId = base.team.id;
      try {
        const team = await publishedTeam(slug, teamId);
        // `members` is null until staff finalize and publish the roster.
        if (team?.members)
          base.roster = team.members.map((member) => ({
            osuId: member.osuId,
            username: member.username,
            captain: member.osuId === team.captainId,
          }));
      } catch {
        // A missing roster only drops the avatars; the record stays readable.
      }
      // Archived seasons never create live teams or accounts, so their roster
      // comes from the archive instead. Coaches are not part of it.
      if (!base.roster && edition?.archive) {
        const archived = edition.archive.players.filter(
          (person) =>
            person.teamId === teamId &&
            (person.role === "captain" || person.role === "player"),
        );
        if (archived.length)
          base.roster = archived.map((person) => ({
            osuId: person.osuId,
            username: person.username,
            captain: person.role === "captain",
          }));
      }
    }
    if (!teams.size) return base;
    if (edition?.archive) {
      const recorded = edition.archive.matches.filter(recordedArchiveMatch);
      const matches: CompetitionMatchRecord[] = [];
      for (const match of recorded) {
        // A roster replacement can attach one player to more than one team in
        // the same edition, so every recorded team is considered.
        const side = teams.has(match.teamA)
          ? 0
          : teams.has(match.teamB)
            ? 1
            : -1;
        if (side !== 0 && side !== 1) continue;
        const winner = archiveWinner(match);
        matches.push({
          outcome: winner === null ? "draw" : winner === side ? "win" : "loss",
          stage: competitionStage(match.stage, match.round),
          mapsWon: match.score ? match.score[side] : null,
          mapsLost: match.score ? match.score[side === 0 ? 1 : 0] : null,
          forfeit: match.forfeitWinner !== undefined,
          at:
            match.scheduledAt ??
            match.roomOpenedAt ??
            match.review?.startedAt ??
            null,
        });
      }
      const standing = edition.archive.standings.find(
        (row) =>
          teams.has(row.teamId) &&
          (row.rank !== null ||
            (row.placement?.start === row.placement?.end &&
              row.placement !== undefined)) &&
          (row.scope === "group" ||
            (row.scope === undefined &&
              !isFinalStandings(edition.archive!.standings))),
      );
      const series = recorded.map((match) => {
        const winner = archiveWinner(match);
        return {
          label: match.stage,
          round: match.round,
          at:
            match.scheduledAt ??
            match.roomOpenedAt ??
            match.review?.startedAt ??
            null,
          winnerTeamId:
            winner === null ? null : winner === 0 ? match.teamA : match.teamB,
          loserTeamId:
            winner === null ? null : winner === 0 ? match.teamB : match.teamA,
        };
      });
      // Standings ranks are group-scoped, so podium places come from the
      // deciding knockout series rather than from rank 1.
      const placements = tournamentPlacements(series);
      // Prefer an archived final table; otherwise derive the ladder only when
      // the bracket is regular enough to name every elimination round.
      const teamIds = edition.archive.teams.map((team) => team.id);
      const candidates = [
        ...(base.team ? [base.team.id] : []),
        ...teams.keys(),
      ];
      const bands = knockoutFinishBands(series, teamIds);
      const finish =
        (base.placingRange
          ? {
              label:
                base.placingRange.start === base.placingRange.end
                  ? String(base.placingRange.start)
                  : `${base.placingRange.start}–${base.placingRange.end}`,
              derived: !base.placingRange.official,
            }
          : null) ??
        finalStandingsFinish(
          edition.archive.standings,
          candidates,
          edition.archive.teams.length,
        ) ??
        candidates.map((team) => bands?.get(team)).find(Boolean) ??
        null;
      return {
        ...base,
        groupRank:
          standing && (standing.rank ?? standing.placement?.start) != null
            ? {
                group: standing.group || null,
                rank: standing.rank ?? standing.placement!.start,
              }
            : null,
        finish,
        champion: base.placingRange
          ? base.placingRange.start === 1 && base.placingRange.end === 1
          : placements.champion !== null && teams.has(placements.champion),
        runnerUp: base.placingRange
          ? base.placingRange.start === 2 && base.placingRange.end === 2
          : placements.runnerUp !== null && teams.has(placements.runnerUp),
        thirdPlace: base.placingRange
          ? base.placingRange.start === 3 &&
            (base.placingRange.end === 3 ||
              (base.placingRange.end === 4 && base.placingRange.tied))
          : placements.third.some((team) => teams.has(team)),
        matches,
      };
    }
    const competition = await publicCompetition(slug);
    const matches: CompetitionMatchRecord[] = [];
    for (const fixture of competition?.fixtures ?? []) {
      const result = fixture.result;
      if (!result || fixture.stage === "exhibition") continue;
      const side = teams.has(fixture.home.team?.id ?? "")
        ? "home"
        : teams.has(fixture.away.team?.id ?? "")
          ? "away"
          : null;
      if (!side) continue;
      const teamId =
        side === "home" ? fixture.home.team?.id : fixture.away.team?.id;
      const outcome = result.draw
        ? "draw"
        : result.winnerTeamId === teamId
          ? "win"
          : result.winnerTeamId
            ? "loss"
            : null;
      if (!outcome) continue;
      matches.push({
        outcome,
        stage: fixture.stage,
        mapsWon: side === "home" ? result.homeWins : result.awayWins,
        mapsLost: side === "home" ? result.awayWins : result.homeWins,
        forfeit: false,
        at: fixture.scheduledAt,
      });
    }
    if (playoffFormat(slug, competition?.playoffs)) {
      const place = playoffStandings(
        slug,
        competition?.fixtures ?? [],
        competition?.playoffs,
      ).find((p) => teams.has(p.teamId));
      return {
        ...base,
        finish: place
          ? {
              label:
                place.start === place.end
                  ? String(place.start)
                  : `${place.start}–${place.end}`,
              derived: true,
            }
          : null,
        champion: place?.start === 1,
        runnerUp: place?.start === 2,
        thirdPlace: place?.start === 3,
        matches,
      };
    }
    // Live fixtures expose structural stages; labels only add the round name.
    const placements = tournamentPlacements(
      (competition?.fixtures ?? []).flatMap((fixture) => {
        const result = fixture.result;
        if (
          fixture.stage === "exhibition" ||
          (!result && fixture.status === "cancelled")
        )
          return [];
        const winner = !result || result.draw ? null : result.winnerTeamId;
        const sides = [fixture.home.team?.id, fixture.away.team?.id];
        return [
          {
            label: `${fixture.stage} ${fixture.roundName}`.trim(),
            roundId: fixture.roundId,
            at: fixture.scheduledAt,
            winnerTeamId: winner ?? null,
            loserTeamId: winner
              ? (sides.find((team) => team && team !== winner) ?? null)
              : null,
          },
        ];
      }),
    );
    return {
      ...base,
      champion: placements.champion !== null && teams.has(placements.champion),
      runnerUp: placements.runnerUp !== null && teams.has(placements.runnerUp),
      thirdPlace: placements.third.some((team) => teams.has(team)),
      matches,
    };
  } catch {
    // The profile stays readable when one public projection is unavailable.
    return { ...base, unavailable: true };
  }
}
