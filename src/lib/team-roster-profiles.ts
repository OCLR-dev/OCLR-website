import { remoteMode } from "./data-source";
import type { ExplicitReadData } from "./explicit-read-contracts";
import { frontendPlayers } from "./frontend-data";
import { cachedDirectoryStatistics } from "./osu-profiles";

type PublishedTeam = ExplicitReadData<"publishedTeams">[number];

export type TeamRosterProfile = {
  countryCode: string | null;
  globalRank: number | null;
  pp: number | null;
};

export type TeamRosterProfiles = Partial<Record<number, TeamRosterProfile>>;

/** Enrich only the identities already released by the public team read. */
export async function publishedTeamRosterProfiles(
  slug: string,
  teams: readonly PublishedTeam[],
): Promise<TeamRosterProfiles> {
  const profiles: TeamRosterProfiles = {};
  function profile(id: number) {
    return (profiles[id] ??= { countryCode: null, globalRank: null, pp: null });
  }

  for (const team of teams) {
    profile(team.captainId);
    for (const member of team.members ?? []) {
      const saved = profile(member.osuId);
      saved.countryCode ??= member.countryCode;
    }
    if (team.members) for (const coach of team.coaches) profile(coach.osuId);
  }
  const ids = Object.keys(profiles).map(Number);
  if (!ids.length) return profiles;

  try {
    if (remoteMode()) {
      const { rows } = await frontendPlayers(slug);
      for (const { osuId, statistics } of rows) {
        const saved = profiles[osuId];
        if (!saved) continue;
        saved.globalRank = statistics.globalRank;
        saved.pp = statistics.pp;
      }
    } else {
      const { countries, statistics } = await cachedDirectoryStatistics(ids);
      for (const id of ids) {
        const saved = statistics.get(id);
        const player = profile(id);
        player.countryCode = countries.get(id) ?? null;
        player.globalRank = saved?.globalRank ?? null;
        player.pp = saved?.pp ?? null;
      }
    }
  } catch {
    // Optional profile statistics must not prevent access to released rosters.
  }
  return profiles;
}
