import { playoffFormat, playoffStandings, type PlayoffVersion } from "./playoff-format";
import { archiveTeamPlacement } from "./archive-placement";
import {
  archiveWinner,
  recordedArchiveMatch,
  type HistoricalArchive,
} from "./historical-archive";
import {
  finalStandingsFinish,
  knockoutFinishBands,
  type SeriesResult,
} from "./player-competition-model";

/** Display bands use a plain hyphen, matching the rank column. */
function placementLabel(start: number, end: number) {
  return start === end ? String(start) : `${start}-${end}`;
}

function normalized(label: string) {
  return label.replace(/[–—]/g, "-");
}

function archiveSeries(archive: HistoricalArchive): SeriesResult[] {
  return archive.matches.filter(recordedArchiveMatch).map((match) => {
    const winner = archiveWinner(match);
    return {
      label: match.label,
      round: match.round,
      at: match.scheduledAt ?? match.roomOpenedAt ?? match.review?.startedAt ?? null,
      winnerTeamId:
        winner === null ? null : winner === 0 ? match.teamA : match.teamB,
      loserTeamId:
        winner === null ? null : winner === 0 ? match.teamB : match.teamA,
    };
  });
}

/**
 * Final placement labels for archived teams. Explicit final tables win, then
 * legacy final standings, then a bracket-derived ladder. Teams with no
 * trustworthy placement stay absent and display as 0.
 */
export function archiveTeamPlacements(
  archive: HistoricalArchive,
): Map<string, string> {
  const teamIds = archive.teams.map((team) => team.id);
  const placements = new Map<string, string>();
  for (const teamId of teamIds) {
    const explicit = archiveTeamPlacement(archive, teamId);
    if (explicit) {
      placements.set(
        teamId,
        placementLabel(explicit.start, explicit.end),
      );
      continue;
    }
    const final = finalStandingsFinish(
      archive.standings,
      [teamId],
      teamIds.length,
    );
    if (final) placements.set(teamId, normalized(final.label));
  }
  const bands = knockoutFinishBands(archiveSeries(archive), teamIds);
  if (bands)
    for (const [teamId, finish] of bands)
      if (!placements.has(teamId))
        placements.set(teamId, normalized(finish.label));
  return placements;
}

type LiveFixture = {
  id?: string;
  label?: string;
  stage: string;
  roundName: string;
  roundId: string;
  scheduledAt: string | null;
  status: string;
  home: { team: { id: string } | null };
  away: { team: { id: string } | null };
  result: { draw: boolean; winnerTeamId: string | null } | null;
};

/**
 * Placement labels for a live edition. A complete knockout ladder is required;
 * an ongoing or irregular season leaves the missing teams at 0.
 */
export function liveTeamPlacements(
  fixtures: readonly LiveFixture[],
  teamIds: readonly string[],
  slug?: string,
  playoffs?: PlayoffVersion,
): Map<string, string> {
  if (slug && playoffFormat(slug, playoffs)) {
    const matches = fixtures.filter(
      (f): f is LiveFixture & { id: string; label: string } => !!f.id && !!f.label,
    );
    return new Map(
      playoffStandings(slug, matches, playoffs).map((p) => [
        p.teamId,
        placementLabel(p.start, p.end),
      ]),
    );
  }
  const series: SeriesResult[] = fixtures.flatMap((fixture) => {
    const result = fixture.result;
    if (!result || fixture.stage === "exhibition" || fixture.status === "cancelled")
      return [];
    const sides = [fixture.home.team?.id, fixture.away.team?.id];
    const winner = result.draw ? null : result.winnerTeamId;
    return [
      {
        label: `${fixture.stage} ${fixture.roundName}`.trim(),
        roundId: fixture.roundId,
        at: fixture.scheduledAt,
        winnerTeamId: winner,
        loserTeamId: winner
          ? (sides.find((team) => team && team !== winner) ?? null)
          : null,
      },
    ];
  });
  const bands = knockoutFinishBands(series, [...teamIds]);
  return bands
    ? new Map(
        [...bands].map(([teamId, finish]) => [teamId, normalized(finish.label)]),
      )
    : new Map();
}
