import { z } from "zod";
export type DraftOrderMode = "snake" | "forward" | "custom";
export const maxDraftTurns = 4096;

function maxPicks(positions: number[]) {
  const counts = new Map<number, number>();
  for (const position of positions)
    counts.set(position, (counts.get(position) ?? 0) + 1);
  return Math.max(...counts.values());
}
const count = z.number().int().positive().max(maxDraftTurns);
export const draftPresetSchema = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.enum(["snake", "forward"]), rounds: count }),
  z
    .strictObject({
      mode: z.literal("custom"),
      teamCount: count,
      positions: z.array(count).min(1).max(maxDraftTurns),
      // The longest individual order is the minimum number of open roster slots.
      rounds: count,
    })
    .refine(
      ({ positions, teamCount, rounds }) =>
        positions.every((p) => p <= teamCount) &&
        maxPicks(positions) === rounds,
    ),
]);
export type DraftPreset = z.infer<typeof draftPresetSchema>;

/** Snake and custom sequences can revisit a team. Its first turn sets its place. */
export function teamsInPickOrder<T>(
  teams: T[],
  sequence: string[],
  teamId: (team: T) => string,
) {
  const positions = new Map(
    [...new Set(sequence)].map((id, index) => [id, index]),
  );
  return teams.toSorted(
    (a, b) =>
      (positions.get(teamId(a)) ?? positions.size) -
      (positions.get(teamId(b)) ?? positions.size),
  );
}

export function generateTurnSequence(
  teamIds: string[],
  rounds: number,
  strategy: Exclude<DraftOrderMode, "custom">,
): string[] {
  if (
    !teamIds.length ||
    teamIds.some((id) => !id.trim()) ||
    new Set(teamIds).size !== teamIds.length
  )
    throw new Error("Use a nonempty order of distinct teams.");
  if (
    !Number.isSafeInteger(rounds) ||
    rounds < 1 ||
    rounds * teamIds.length > maxDraftTurns
  )
    throw new Error(
      `Choose whole rounds totaling at most ${maxDraftTurns} picks.`,
    );
  if (strategy !== "snake" && strategy !== "forward")
    throw new Error("Choose Snake or Repeat forward.");
  return Array.from({ length: rounds }, (_, i) =>
    strategy === "snake" && i % 2 ? [...teamIds].reverse() : [...teamIds],
  ).flat();
}
// The explicit sequence remains authoritative. Ambiguous or irregular saved orders are Custom.
export function detectDraftOrder(
  teamIds: string[],
  sequence: string[],
): DraftOrderMode {
  if (!teamIds.length || !sequence.length || sequence.length % teamIds.length)
    return "custom";
  const rounds = sequence.length / teamIds.length;
  const same = (mode: "snake" | "forward") =>
    generateTurnSequence(teamIds, rounds, mode).every(
      (id, i) => id === sequence[i],
    );
  const snake = same("snake"),
    forward = same("forward");
  return snake === forward ? "custom" : snake ? "snake" : "forward";
}
// Unsaved drafts preselect Snake (#280); a saved sequence keeps its detected mode.
export function initialDraftOrderMode(
  teamIds: string[],
  saved: string[],
): DraftOrderMode {
  return saved.length ? detectDraftOrder(teamIds, saved) : "snake";
}
export function turnSequenceProblem(
  sequence: string[],
  teams: { id: string; capacity: number | null; members: number }[],
  poolSize?: number,
): string | null {
  if (!teams.length) return "Configure captain teams first.";
  if (!sequence.length) return "Add at least one pick to the sequence.";
  if (sequence.length > maxDraftTurns)
    return `Use at most ${maxDraftTurns} picks.`;
  if (sequence.some((id) => !teams.some((t) => t.id === id)))
    return "Every turn must reference a current edition team.";
  if (poolSize !== undefined && sequence.length > poolSize)
    return "The configured turns exceed the eligible pool.";
  if (
    teams.some(
      (t) =>
        t.capacity !== null &&
        t.members + sequence.filter((id) => id === t.id).length > t.capacity,
    )
  )
    return "The turn sequence exceeds an approved team capacity (including the captain).";
  return null;
}

/** Save/start validate references, not nominal readiness; picks enforce actual capacity. */
export function turnSequenceStructureProblem(
  sequence: string[],
  teams: { id: string }[],
) {
  return turnSequenceProblem(
    sequence,
    teams.map((t) => ({ ...t, capacity: null, members: 0 })),
  );
}

// Source captain order includes teams with no picks. Never infer positions from
// the first occurrence in a sequence: the first pick can belong to any team.
export function draftPresetForCopy(
  turns: string[],
  fallback: DraftPreset | undefined,
  teams: string[],
): DraftPreset | undefined {
  if (!turns.length) return fallback;
  if (
    turns.length > maxDraftTurns ||
    teams.length > maxDraftTurns ||
    !teams.length
  )
    return;
  const order = new Map(teams.map((id, index) => [id, index + 1]));
  if (
    order.size !== teams.length ||
    teams.some((id) => !id.trim()) ||
    turns.some((id) => !order.has(id))
  )
    return;
  const mode = detectDraftOrder(teams, turns);
  if (mode !== "custom") return { mode, rounds: turns.length / teams.length };
  // A single round could be Snake or Repeat forward. Preserve exactly the
  // observed order without guessing how a future second round should run.
  const positions = turns.map((id) => order.get(id)!);
  return {
    mode,
    positions,
    teamCount: teams.length,
    rounds: maxPicks(positions),
  };
}

export function copiedTurnSequence(preset: DraftPreset, teamIds: string[]) {
  if (preset.mode !== "custom")
    return generateTurnSequence(teamIds, preset.rounds, preset.mode);
  if (
    teamIds.length !== preset.teamCount ||
    new Set(teamIds).size !== teamIds.length
  )
    throw new Error(
      "The copied order requires the same number of captain teams.",
    );
  return preset.positions.map((position) => teamIds[position - 1]);
}

export function copiedOrderProblem(
  preset: DraftPreset | undefined,
  sequence: string[],
  teams: Parameters<typeof turnSequenceProblem>[1],
  poolSize: number,
) {
  if (!preset)
    return "The copied order is unavailable. Refresh and check the captain order.";
  let expected: string[];
  try {
    expected = copiedTurnSequence(
      preset,
      teams.map((t) => t.id),
    );
  } catch (error) {
    return (error as Error).message;
  }
  if (
    expected.length !== sequence.length ||
    expected.some((id, i) => id !== sequence[i])
  )
    return "The copied order is unavailable. Refresh and check the captain order.";
  return turnSequenceProblem(sequence, teams, poolSize);
}
