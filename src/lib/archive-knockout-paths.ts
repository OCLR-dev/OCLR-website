import type { ResolvedMatch } from "./bracket-model";

export type ArchiveKnockoutInputs = Readonly<
  Record<string, readonly (readonly [string, "winner" | "loser"])[]>
>;

/** Reconstruct references only when all recorded teams and outcomes agree. */
export function completeArchiveKnockoutPaths(
  matches: readonly ResolvedMatch[],
  matchIds: readonly string[],
  inputs: ArchiveKnockoutInputs,
): boolean {
  const byId = new Map(matches.map((match) => [match.id, match]));
  if (
    matches.length !== matchIds.length ||
    byId.size !== matchIds.length ||
    matchIds.some((id) => !byId.has(id) || byId.get(id)!.winnerSlot === null)
  )
    return false;

  const updates: { target: ResolvedMatch; slot: number; source: string }[] = [];
  for (const [id, sources] of Object.entries(inputs)) {
    const target = byId.get(id)!;
    const slots = new Set<number>();
    for (const [origin, outcome] of sources) {
      const source = byId.get(origin)!;
      const team =
        source.slots[
          outcome === "winner" ? source.winnerSlot! : 1 - source.winnerSlot!
        ].teamId;
      const slot = target.slots.findIndex(
        (candidate) => candidate.teamId === team,
      );
      if (!team || slot < 0 || slots.has(slot)) return false;
      slots.add(slot);
      updates.push({ target, slot, source: origin });
    }
  }

  for (const match of matches)
    for (const slot of match.slots) slot.sourceMatchId = null;
  for (const { target, slot, source } of updates)
    target.slots[slot].sourceMatchId = source;
  return true;
}
