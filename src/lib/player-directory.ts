import type { PublicPlayer } from "./read-api-contract";
import { csv } from "./csv";
import { teamsInPickOrder } from "./draft-order";

/** Client-safe projection: callers supply only edition-public facts. */
export type DirectoryPlayer = {
  id: number;
  name: string;
  aliases?: string[];
  teams: { id: string; name: string }[];
  roles: string[];
  freeAgent?: boolean;
  rank: number | null;
  pp: number | null;
  otr?: number;
  sip?: number;
  etx?: number;
};

export function publicDirectoryPlayer(
  player: PublicPlayer,
  aliases = player.previousUsernames,
): DirectoryPlayer {
  return {
    id: player.osuId,
    name: player.username,
    aliases,
    teams: [
      ...new Map(
        [...(player.team ? [player.team] : []), ...player.coachedTeams].map(
          (team) => [team.id, team],
        ),
      ).values(),
    ],
    roles: [
      ...new Set([
        player.role,
        ...(player.participation !== "historical" &&
        player.participation !== "coach"
          ? ["player"]
          : []),
        ...(player.captain ? ["captain"] : []),
        ...(player.coachedTeams.length ? ["coach"] : []),
      ]),
    ],
    freeAgent: player.role === "free_agent",
    rank: player.statistics.globalRank,
    pp: player.statistics.pp,
    sip: player.importedRatings?.sip,
    etx: player.importedRatings?.etx?.value,
  };
}

/** An explicit provider miss takes precedence over the imported fallback. */
export function publicDirectoryEtx(
  player: PublicPlayer,
  cached?: { value: number; provisional?: boolean; outdated?: boolean } | null,
) {
  return cached === undefined ? player.importedRatings?.etx : cached;
}

export const directorySorts = [
  "default",
  "name-asc",
  "name-desc",
  "rank-asc",
  "rank-desc",
  "otr-desc",
  "otr-asc",
  "sip-desc",
  "sip-asc",
  "etx-desc",
  "etx-asc",
] as const;
export const directoryMetrics = ["rank", "pp", "otr", "sip", "etx"] as const;
export type DirectoryMetric = (typeof directoryMetrics)[number];
export type DirectoryRangeKey = `${DirectoryMetric}${"Min" | "Max"}`;
export const directoryKeys = [
  "q",
  "team",
  "role",
  "sort",
  "group",
  "rankMin",
  "rankMax",
  "ppMin",
  "ppMax",
  "otrMin",
  "otrMax",
  "sipMin",
  "sipMax",
  "etxMin",
  "etxMax",
] as const;
export type DirectoryState = Record<(typeof directoryKeys)[number], string>;

export function directoryState(
  params: Pick<URLSearchParams, "get">,
  {
    grouping = true,
    teamFilters = true,
  }: { grouping?: boolean; teamFilters?: boolean } = {},
): DirectoryState {
  // Keep shared links from the former PP sorting options usable.
  const requestedSort = params.get("sort") ?? "default";
  const sort =
    requestedSort === "pp-desc"
      ? "rank-asc"
      : requestedSort === "pp-asc"
        ? "rank-desc"
        : requestedSort;
  return Object.fromEntries(
    directoryKeys.map((key) => [
      key,
      key === "sort"
        ? sort
        : key === "group"
          ? ((grouping ? params.get(key) : null) ?? "list")
          : !teamFilters && (key === "team" || key === "role")
            ? ""
            : (params.get(key) ?? ""),
    ]),
  ) as DirectoryState;
}

export function directoryErrors(state: DirectoryState) {
  const errors: (DirectoryMetric | "sort" | "filter")[] = [];
  for (const metric of directoryMetrics) {
    const min = state[`${metric}Min`],
      max = state[`${metric}Max`];
    const format = metric === "sip" ? /^-?\d+(?:\.\d+)?$/ : /^\d+(?:\.\d+)?$/;
    const valid = (value: string) =>
      value === "" ||
      (format.test(value) &&
        Number.isFinite(Number(value)) &&
        (metric === "sip" || Number(value) >= (metric === "rank" ? 1 : 0)) &&
        (metric !== "rank" || Number.isSafeInteger(Number(value))));
    if (
      !valid(min) ||
      !valid(max) ||
      (min !== "" && max !== "" && Number(min) > Number(max))
    )
      errors.push(metric);
  }
  if (!directorySorts.includes(state.sort as (typeof directorySorts)[number]))
    errors.push("sort");
  if (!["list", "team"].includes(state.group)) errors.push("filter");
  return errors;
}

export function directoryOptions(
  players: DirectoryPlayer[],
  teamOrder: string[] = [],
) {
  const teams = [
    ...new Map(players.flatMap((p) => p.teams).map((t) => [t.id, t])).values(),
  ];
  return {
    teams: teamsInPickOrder(teams, teamOrder, (team) => team.id),
    roles: [...new Set(players.flatMap((p) => p.roles))],
    freeAgent: players.some((p) => p.freeAgent),
    rank: players.some((p) => directoryMetricValue(p.rank, "rank") !== null),
    pp: players.some((p) => directoryMetricValue(p.pp, "pp") !== null),
    otr: players.some((p) => directoryMetricValue(p.otr, "otr") !== null),
    sip: players.some((p) => directoryMetricValue(p.sip, "sip") !== null),
    etx: players.some((p) => directoryMetricValue(p.etx, "etx") !== null),
  };
}

export function directoryMetricValue(
  value: number | null | undefined,
  key: DirectoryMetric,
) {
  return value != null &&
    Number.isFinite(value) &&
    (key === "sip" || value >= (key === "rank" ? 1 : 0))
    ? value
    : null;
}

export function directoryPlayersCsv(players: DirectoryPlayer[]) {
  const order = directoryState(new URLSearchParams({ sort: "name-asc" }));
  const rows = selectDirectoryPlayers(players, order);
  return csv([
    ["Username", "Global rank (osu!standard)", "PP", "o!TR", "SIP", "ETX"],
    ...rows.map((player) => [
      player.name,
      directoryMetricValue(player.rank, "rank") ?? "",
      directoryMetricValue(player.pp, "pp") ?? "",
      directoryMetricValue(player.otr, "otr") ?? "",
      directoryMetricValue(player.sip, "sip") ?? "",
      directoryMetricValue(player.etx, "etx") ?? "",
    ]),
  ]);
}

export function selectDirectoryPlayers<T extends DirectoryPlayer>(
  players: T[],
  state: DirectoryState,
  teamOrder: string[] = [],
  { teamFilters = true }: { teamFilters?: boolean } = {},
): T[] {
  if (directoryErrors(state).length) return [];
  // Merge repeated public facts defensively; UID remains the sole identity.
  const unique = new Map<number, T>();
  for (const p of players) {
    const previous = unique.get(p.id);
    unique.set(
      p.id,
      previous
        ? {
            ...previous,
            aliases: [
              ...new Set([
                ...(previous.aliases ?? []),
                p.name,
                ...(p.aliases ?? []),
              ]),
            ],
            teams: [
              ...new Map(
                [...previous.teams, ...p.teams].map((t) => [t.id, t]),
              ).values(),
            ],
            roles: [...new Set([...previous.roles, ...p.roles])],
            freeAgent: previous.freeAgent || p.freeAgent,
          }
        : p,
    );
  }
  const q = state.q.trim().toLowerCase();
  const rows = [...unique.values()].filter((p) => {
    const teamNames = teamFilters ? p.teams.map((team) => team.name) : [];
    if (
      ![p.name, p.id, ...(p.aliases ?? []), ...teamNames]
        .join(" ")
        .toLowerCase()
        .includes(q)
    )
      return false;
    if (
      state.team &&
      (state.team === "free_agent"
        ? !p.freeAgent
        : !p.teams.some((t) => t.id === state.team))
    )
      return false;
    if (state.role && !p.roles.includes(state.role)) return false;
    for (const key of directoryMetrics) {
      const value = directoryMetricValue(p[key], key),
        min = state[`${key}Min`],
        max = state[`${key}Max`];
      if (
        (min !== "" || max !== "") &&
        (value === null ||
          (min !== "" && value < Number(min)) ||
          (max !== "" && value > Number(max)))
      )
        return false;
    }
    return true;
  });
  if (state.sort !== "default")
    rows.sort((a, b) => {
      const [key, direction] = state.sort.split("-");
      if (key === "name")
        return (
          a.name.toLowerCase().localeCompare(b.name.toLowerCase(), "en") *
            (direction === "asc" ? 1 : -1) || a.id - b.id
        );
      const metric = key as DirectoryMetric;
      const x = directoryMetricValue(a[metric], metric);
      const y = directoryMetricValue(b[metric], metric);
      if (x === null || y === null)
        return x === y ? a.id - b.id : x === null ? 1 : -1;
      return (x - y) * (direction === "asc" ? 1 : -1) || a.id - b.id;
    });
  if (state.group === "team") {
    // Keep teams missing from the published order together, ahead of teamless players.
    const order = [...teamOrder];
    for (const player of unique.values()) {
      if (player.teams[0]) order.push(player.teams[0].id);
    }
    return teamsInPickOrder(rows, order, (player) => player.teams[0]?.id ?? "");
  }
  return rows;
}
