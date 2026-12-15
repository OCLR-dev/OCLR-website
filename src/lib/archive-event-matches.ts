import { archiveMatchPool } from "./archive-match-pool";
import { archiveMatchLabel } from "./archive-match-label";
import { formatDate } from "./editions";
import {
  archiveWinner,
  recordedArchiveMatch,
  type HistoricalArchive,
} from "./historical-archive";
import type { EventMatch } from "./event-preview";
import type { BracketDisplay } from "./bracket-model";
import type { GroupMembership } from "./group-tone";
import { archiveMatchStaffLabel } from "./archive-staff";
import { archiveStreamerChannel } from "./streamer-channels";

export function archiveScheduleGroups(
  archive: HistoricalArchive,
  bracket: BracketDisplay | null,
): GroupMembership[] {
  const groups = new Map<string, Set<string>>();
  function add(name: string, teamId: string) {
    const teamIds = groups.get(name) ?? new Set<string>();
    teamIds.add(teamId);
    groups.set(name, teamIds);
  }
  for (const row of archive.standings) {
    if (row.scope !== "final") add(row.group, row.teamId);
  }
  if (
    groups.size < 2 &&
    !archive.standings.some((row) => row.scope === "group") &&
    !bracket?.groups.some(
      (group) => group.layout === "grid" && groups.has(group.label),
    )
  ) {
    groups.clear();
    // The early archives retain their original A/B groups in the reviewed bracket.
    for (const group of bracket?.groups ?? []) {
      const name = /^小组赛 ([AB])组$/.exec(group.label)?.[1];
      if (!name || group.layout !== "grid") continue;
      for (const round of group.rounds)
        for (const match of round.matches)
          for (const { teamId } of match.slots) if (teamId) add(name, teamId);
    }
  }
  return [...groups].map(([name, teamIds]) => ({
    key: name,
    name,
    rows: [...teamIds].map((id) => ({ team: { id } })),
  }));
}

/** Adapt recorded evidence without inferring stages, pools or bracket edges. */
export function archiveEventMatches(
  archive: HistoricalArchive,
  matches: HistoricalArchive["matches"],
  href: (section: string, id?: string) => string,
  timeZone: string,
  locale: string,
  poolName: (name: string, id?: string) => string = (name) => name,
): EventMatch[] {
  return matches.map((m) => {
    const pool = archiveMatchPool(archive, m);
    const red = archive.teams.find((team) => team.id === m.teamA)!;
    const blue = archive.teams.find((team) => team.id === m.teamB)!;
    return {
      id: m.id,
      label: archiveMatchLabel(archive, m),
      round: m.stage,
      stage: m.stage,
      pool: pool ? poolName(pool.name, pool.id) : "—",
      poolHref: pool ? href("mappools", pool.id) : undefined,
      time: m.scheduledAt ? formatDate(m.scheduledAt, timeZone, locale) : "—",
      scheduledAt: m.scheduledAt ?? undefined,
      timeZone,
      ...((m.roomOpenedAt ?? m.review?.startedAt)
        ? {
            roomOpenedAt: formatDate(
              (m.roomOpenedAt ?? m.review?.startedAt)!,
              timeZone,
              locale,
            ),
          }
        : {}),
      red: red.name,
      blue: blue.name,
      sides: [
        {
          team: { id: red.id, name: red.name },
          label: red.name,
          sourceId: null,
          outcome: null,
        },
        {
          team: { id: blue.id, name: blue.name },
          label: blue.name,
          sourceId: null,
          outcome: null,
        },
      ],
      redHref: href("teams", m.teamA),
      blueHref: href("teams", m.teamB),
      score: m.score,
      ...(m.review?.status === "pending"
        ? { reviewScore: m.review.workingScore }
        : {}),
      winner: archiveWinner(m),
      forfeit: m.forfeitWinner !== undefined,
      recorded: recordedArchiveMatch(m),
      redBan: m.bansA ?? undefined,
      blueBan: m.bansB ?? undefined,
      mps: m.mpUrls,
      vod: m.vodUrl ?? undefined,
      referee: m.referee ?? undefined,
      streamer: m.streamer ?? undefined,
      commentators:
        archiveMatchStaffLabel(archive, "commentators", m.commentators) ??
        undefined,
      streamerUrl: archiveStreamerChannel(
        archive.editionSlug,
        m.id,
        m.streamer,
      ),
      href: href("matches", m.id),
    };
  });
}
