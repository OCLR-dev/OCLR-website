export const GROUP_TONE_COUNT = 8;

export type GroupMembership = {
  key: string;
  name: string;
  rows: { team: { id: string } }[];
};

export type GroupIdentity = {
  key: string;
  name: string;
  label: string;
  tone: number;
};

const SHORT_GROUP_CODE = /^[A-Za-z0-9]{1,3}$/;

export function formatGroupDisplayName(
  name: string,
  formatNamed: (groupName: string) => string,
) {
  const trimmed = name.trim();
  if (!trimmed) return "";
  return SHORT_GROUP_CODE.test(trimmed) ? formatNamed(trimmed) : trimmed;
}

export function buildGroupLookup(
  groups: GroupMembership[],
  formatNamed: (groupName: string) => string,
) {
  const identities: GroupIdentity[] = groups.map((group, index) => ({
    key: group.key,
    name: group.name.trim(),
    label: formatGroupDisplayName(group.name, formatNamed),
    tone: index % GROUP_TONE_COUNT,
  }));

  const teamGroups = new Map<string, GroupIdentity[]>();
  groups.forEach((group, index) => {
    const identity = identities[index];
    for (const row of group.rows) {
      const list = teamGroups.get(row.team.id);
      if (list) list.push(identity);
      else teamGroups.set(row.team.id, [identity]);
    }
  });

  function forTeams(
    homeTeamId?: string | null,
    awayTeamId?: string | null,
  ): GroupIdentity | null {
    if (!homeTeamId || !awayTeamId || homeTeamId === awayTeamId) return null;
    const homeGroups = teamGroups.get(homeTeamId);
    const awayGroups = teamGroups.get(awayTeamId);
    if (!homeGroups || !awayGroups) return null;
    return (
      homeGroups.find((candidate) =>
        awayGroups.some((other) => other.key === candidate.key),
      ) ?? null
    );
  }

  return {
    groups: identities,
    forTeams,
    hasTeam(groupKey: string, teamId?: string) {
      return (
        teamId !== undefined &&
        (teamGroups.get(teamId)?.some((group) => group.key === groupKey) ??
          false)
      );
    },
  };
}
