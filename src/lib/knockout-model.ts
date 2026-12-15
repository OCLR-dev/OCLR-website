export type GroupSeed = {
  stageId: string;
  groupKey: string;
  groupName: string;
  rank: 1 | 2 | 3;
};

export type FixtureGroupSeeds = { home: GroupSeed; away: GroupSeed };
type Source = { match: string; outcome: "winner" | "loser" };
type Slot = GroupSeed | Source;
type Match = {
  label: string;
  lane: "upper" | "lower" | "final";
  home: Slot;
  away: Slot;
};
export type KnockoutMatch = Match & { wave: number };

export const fourGroupPairings = {
  ABCD: [
    [0, 1],
    [2, 3],
  ],
  ACBD: [
    [0, 2],
    [1, 3],
  ],
  ADBC: [
    [0, 3],
    [1, 2],
  ],
} as const;

export function knockoutWaveCount(pairCount: number) {
  return pairCount === 2 ? 6 : 4;
}

/** The two groups in each pair share an upper opener and cross-seed 2v3 below. */
export function knockoutMatches(
  stageId: string,
  pairs: readonly (readonly [
    { key: string; name: string },
    { key: string; name: string },
  ])[],
): KnockoutMatch[] {
  const matches: KnockoutMatch[] = [];
  const waveByLabel = new Map<string, number>();
  function add(
    lane: Match["lane"],
    label: string,
    home: Slot,
    away: Slot,
  ): string {
    const depth = (slot: Slot) =>
      "match" in slot ? waveByLabel.get(slot.match)! + 1 : 0;
    const wave = Math.max(depth(home), depth(away));
    matches.push({ label, lane, wave, home, away });
    waveByLabel.set(label, wave);
    return label;
  }
  const winner = (match: string): Source => ({ match, outcome: "winner" });
  const loser = (match: string): Source => ({ match, outcome: "loser" });
  let lowerNumber = 0;
  const lower = (home: Slot, away: Slot) =>
    add("lower", `L${++lowerNumber}`, home, away);
  const branches = pairs.map(([a, b], i) => {
    const seed = (group: typeof a, rank: GroupSeed["rank"]): GroupSeed => ({
      stageId,
      groupKey: group.key,
      groupName: group.name,
      rank,
    });
    return {
      upper: add("upper", `W${i + 1}`, seed(a, 1), seed(b, 1)),
      left: lower(seed(a, 2), seed(b, 3)),
      right: lower(seed(b, 2), seed(a, 3)),
    };
  });
  const survivors = branches.map(({ left, right }) =>
    lower(winner(left), winner(right)),
  );
  const first = branches[0].upper;
  let upperFinal = first;
  let lowerFinal: string;
  if (branches.length === 2) {
    const second = branches[1].upper;
    upperFinal = add("upper", "W3", winner(first), winner(second));
    // Send each upper semifinal loser to the other pair's lower branch.
    const left = lower(winner(survivors[0]), loser(second));
    const right = lower(winner(survivors[1]), loser(first));
    lowerFinal = lower(winner(left), winner(right));
    lowerFinal = lower(winner(lowerFinal), loser(upperFinal));
  } else {
    lowerFinal = lower(winner(survivors[0]), loser(first));
  }
  add("final", "GF", winner(upperFinal), winner(lowerFinal));
  return matches.sort((a, b) => a.wave - b.wave);
}
