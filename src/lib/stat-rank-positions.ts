/**
 * Give each finite value a position from 0 to 1 by ascending dense rank.
 * Equal values share a position; a single distinct value is centered.
 */
export function statRankPositions<Row>(
  rows: readonly Row[],
  idFor: (row: Row) => number,
  valueFor: (row: Row) => number | null,
): Map<number, number> {
  const entries = rows
    .map((row) => ({ id: idFor(row), value: valueFor(row) }))
    .filter(
      (entry): entry is { id: number; value: number } =>
        entry.value !== null && Number.isFinite(entry.value),
    )
    .sort((left, right) => left.value - right.value || left.id - right.id);
  const positions = new Map<number, number>();
  let rank = 0;
  let previous: number | undefined;
  for (const entry of entries) {
    if (previous === undefined || entry.value !== previous) rank += 1;
    previous = entry.value;
    positions.set(entry.id, rank);
  }
  for (const [id, rawRank] of positions) {
    positions.set(id, rank > 1 ? (rawRank - 1) / (rank - 1) : 0.5);
  }
  return positions;
}
