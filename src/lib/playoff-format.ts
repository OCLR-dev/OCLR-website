import type { AppTranslator } from "@/i18n/translate";
import { fourGroupPlayoffsV1 } from "./four-group-playoffs";
import { seasonSettings } from "./season-settings";
import type {
  fourGroupPairings,
  GroupSeed,
  KnockoutMatch,
} from "./knockout-model";

export type Slot = number | { match: string; outcome: "winner" | "loser" };
type PlayoffGame = {
  label: string;
  lane: KnockoutMatch["lane"];
  round: string;
  pool: number;
  scheduleLabel?: string;
  home: Slot;
  away: Slot;
  elimination?: readonly [number, number];
};
type PlayoffWeekend = readonly [
  saturday: readonly string[],
  sunday: readonly string[],
];
export type PlayoffFormat = {
  summary: (tr: AppTranslator) => string;
  pools: readonly string[];
  games: readonly PlayoffGame[];
  // Display-only suggestions in preference order. Each day lists match IDs in play order.
  schedules: readonly (readonly PlayoffWeekend[])[];
  final: string;
  groups: number;
  defaultPairing: keyof typeof fourGroupPairings;
};
export type PlayoffVersion = ReturnType<typeof seasonSettings>["playoffs"];
const formats: Record<PlayoffVersion, PlayoffFormat | undefined> = {
  standard: undefined,
  "four-groups-v1": fourGroupPlayoffsV1,
};
export function playoffFormat(
  slug: string,
  version?: PlayoffVersion,
): PlayoffFormat | undefined {
  return formats[version ?? seasonSettings({ slug }).playoffs];
}

// Only configured match IDs participate in a closed draw. Preserve any
// legacy records for administrative review without opening a second final.
export function inPlayoffDraw(
  slug: string,
  label: string,
  version?: PlayoffVersion,
) {
  const format = playoffFormat(slug, version);
  return !format || format.games.some((game) => game.label === label);
}

export function playoffMatches(
  format: PlayoffFormat,
  stageId: string,
  pairs: readonly (readonly [
    { key: string; name: string },
    { key: string; name: string },
  ])[],
): KnockoutMatch[] {
  const ordered = pairs.flat();
  const seeds = ([1, 2, 3] as const).flatMap((rank) =>
    ordered.map(({ key, name }): GroupSeed => ({
      stageId,
      groupKey: key,
      groupName: name,
      rank,
    })),
  );
  const waves = new Map<string, number>();
  const resolve = (slot: Slot) =>
    typeof slot === "number" ? seeds[slot - 1] : slot;
  const depth = (slot: Slot) =>
    typeof slot === "number" ? 0 : waves.get(slot.match)! + 1;
  return format.games.map(({ label, lane, home, away }) => {
    const wave = Math.max(depth(home), depth(away));
    waves.set(label, wave);
    return { label, lane, wave, home: resolve(home), away: resolve(away) };
  });
}

type Played = {
  id: string;
  label: string;
  stage: string;
  status: string;
  home: {
    team: { id: string; name?: string } | null;
    sourceId?: string | null;
    outcome?: string | null;
  };
  away: Played["home"];
  result: { draw: boolean; winnerTeamId: string | null } | null;
};
export type PlayoffPlace = {
  teamId: string;
  name: string;
  start: number;
  end: number;
};
// Use the approved public graph. A missing or withdrawn source invalidates
// the ladder rather than awarding a title from stale assignments.
export function playoffStandings(
  slug: string,
  fixtures: readonly Played[],
  version?: PlayoffVersion,
): PlayoffPlace[] {
  const format = playoffFormat(slug, version);
  if (!format) return [];
  const matches = fixtures.filter((f) => f.stage === "knockout");
  const byLabel = new Map(matches.map((f) => [f.label, f]));
  const entrants = new Set<string>();
  const places: PlayoffPlace[] = [];
  for (const game of format.games) {
    const f = byLabel.get(game.label);
    if (
      !f ||
      !f.result ||
      f.result.draw ||
      f.status === "cancelled" ||
      !f.home.team ||
      !f.away.team ||
      f.home.team.id === f.away.team.id
    )
      return [];
    for (const side of ["home", "away"] as const) {
      const source = game[side];
      const slot = f[side];
      if (typeof source === "number") {
        if (slot.sourceId || entrants.has(slot.team!.id)) return [];
        entrants.add(slot.team!.id);
      } else {
        const parent = byLabel.get(source.match);
        if (
          !parent ||
          slot.sourceId !== parent.id ||
          slot.outcome !== source.outcome
        )
          return [];
        const winner = parent.result?.winnerTeamId;
        const expected =
          source.outcome === "winner"
            ? winner
            : [parent.home.team?.id, parent.away.team?.id].find(
                (id) => id !== winner,
              );
        if (slot.team!.id !== expected) return [];
      }
    }
    const teams = [f.home.team, f.away.team];
    const winner = teams.find((t) => t.id === f.result?.winnerTeamId);
    if (!winner) return [];
    const loser = teams.find((t) => t !== winner)!;
    if (game.elimination)
      places.push({
        teamId: loser.id,
        name: loser.name ?? loser.id,
        start: game.elimination[0],
        end: game.elimination[1],
      });
    if (game.label === format.final)
      places.push({
        teamId: winner.id,
        name: winner.name ?? winner.id,
        start: 1,
        end: 1,
      });
  }
  return matches.length === format.games.length &&
    new Set(places.map((p) => p.teamId)).size === entrants.size
    ? places.sort((a, b) => a.start - b.start)
    : [];
}
