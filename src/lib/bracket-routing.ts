import type { BracketDisplay, ResolvedBracket } from "./bracket-model";

type Group = ResolvedBracket["groups"][number];
export type BracketEdge = {
  id: string;
  sourceId: string;
  targetId: string;
  sourceSlot: number | null;
  targetSlot: number;
  kind: "winner" | "loser" | "appearance";
  champion?: boolean;
};

/** Split a saved tournament round into display columns when it contains multiple
 * linked knockout rounds. Schedule, scoring rules and mappool IDs stay intact. */
export function progressionColumns(
  rounds: BracketDisplay["groups"][number]["rounds"],
) {
  const entries = new Map(
    rounds.flatMap((round, column) =>
      round.matches.map(
        (match) => [match.id, { match, round, column }] as const,
      ),
    ),
  );
  const sources = (id: string) =>
    entries
      .get(id)!
      .match.slots.flatMap((slot) =>
        slot.sourceMatchId &&
        (slot.kind === "winner" || slot.kind === "loser") &&
        entries.has(slot.sourceMatchId)
          ? [slot.sourceMatchId]
          : [],
      );
  if (
    ![...entries].some(([id, entry]) =>
      sources(id).some((source) => entries.get(source)!.column >= entry.column),
    )
  )
    return rounds;
  const hasBackwardsRoundEdge = [...entries].some(([id, entry]) =>
    sources(id).some((source) => entries.get(source)!.column > entry.column),
  );

  // Preserve saved round boundaries so matches from distinct rounds never share
  // one column header (for example S11 W3 in Final vs L5/L6 in Semi Final).
  if (!hasBackwardsRoundEdge) {
    const placed = new Map<string, number>();
    const result: (typeof rounds)[number][] = [];
    let nextColumn = 0;

    for (const round of rounds) {
      const remaining = new Set(round.matches.map((match) => match.id));
      const roundColumns = new Map<number, (typeof rounds)[number]>();
      let maxColumn = nextColumn - 1;

      while (remaining.size) {
        const ready = [...remaining].filter((id) =>
          sources(id).every((source) => placed.has(source)),
        );
        if (!ready.length) return rounds;
        for (const id of ready) {
          const { match } = entries.get(id)!;
          const index = Math.max(
            nextColumn,
            ...sources(id).map((source) => placed.get(source)! + 1),
          );
          const next = roundColumns.get(index) ?? {
            id: `progression-${index}`,
            label: round.label,
            matches: [],
          };
          next.matches.push(match);
          roundColumns.set(index, next);
          placed.set(id, index);
          if (index > maxColumn) maxColumn = index;
          remaining.delete(id);
        }
      }

      for (const [, column] of [...roundColumns].sort(([a], [b]) => a - b)) {
        result.push(column);
      }
      if (maxColumn >= nextColumn) nextColumn = maxColumn + 1;
    }

    return result;
  }

  const placed = new Map<string, number>();
  const remaining = new Set(entries.keys());
  const columns = new Map<
    string,
    { index: number; roundOrder: number; column: (typeof rounds)[number] }
  >();
  while (remaining.size) {
    const ready = [...remaining].filter((id) =>
      sources(id).every((source) => placed.has(source)),
    );
    if (!ready.length) return rounds;
    for (const id of ready) {
      const { round, column: roundOrder, match } = entries.get(id)!;
      const index = Math.max(
        roundOrder,
        ...sources(id).map((source) => placed.get(source)! + 1),
      );
      const key = `${index}:${roundOrder}`;
      const existing = columns.get(key) ?? {
        index,
        roundOrder,
        column: {
          id: `progression-${index}-${roundOrder}`,
          label: round.label,
          matches: [],
        },
      };
      existing.column.matches.push(match);
      columns.set(key, existing);
      placed.set(id, index);
      remaining.delete(id);
    }
  }
  return [...columns.values()]
    .sort((a, b) => a.index - b.index || a.roundOrder - b.roundOrder)
    .map((entry) => entry.column);
}

/** Only explicit outcomes are advancement edges. Archives use the existing
 * kind=team wire format for appearance references; keep these behind an opt-in. */
export function bracketRouting(group: Group, showAppearances = false) {
  const matches = new Map(
    group.rounds.flatMap((r, column) =>
      r.matches.map((match) => [match.id, { match, column }] as const),
    ),
  );
  const edges: BracketEdge[] = [];
  for (const { match: target, column: targetColumn } of matches.values()) {
    target.slots.forEach((slot, targetSlot) => {
      const source = slot.sourceMatchId
        ? matches.get(slot.sourceMatchId)
        : null;
      if (!source || source.column >= targetColumn) return;
      const kind =
        slot.kind === "winner" || slot.kind === "loser"
          ? slot.kind
          : "appearance";
      if (kind === "appearance" && !showAppearances) return;
      let sourceSlot: number | null = null;
      if (kind === "appearance") {
        const position = source.match.slots.findIndex(
          (s) => slot.teamId && s.teamId === slot.teamId,
        );
        if (position < 0) return;
        sourceSlot = position;
      } else if (
        source.match.status === "completed" &&
        source.match.winnerSlot !== null
      ) {
        sourceSlot =
          kind === "winner"
            ? source.match.winnerSlot
            : 1 - source.match.winnerSlot;
        const team = source.match.slots[sourceSlot].teamId;
        if (team && slot.teamId && team !== slot.teamId) return;
      }
      edges.push({
        id: `${target.id}:${targetSlot}`,
        sourceId: source.match.id,
        targetId: target.id,
        sourceSlot,
        targetSlot,
        kind,
      });
    });
  }
  return { edges };
}
