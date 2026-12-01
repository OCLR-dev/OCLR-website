import {
  mapResult,
  minimumCountedScore,
  type MapPlay,
} from "./player-map-performance-model";

/** Public identity and saved pp only; no profile/provider lookup is needed. */
export type PlayerRelationshipIdentity = {
  osuId: number;
  username: string;
  pp: number | null;
  ppEstimated: boolean;
};

export type PlayerRelationshipRow = PlayerRelationshipIdentity & {
  /** Distinct maps on which both players actually appeared. Includes ties. */
  times: number;
  /** Map results for the viewed player's team, never personal score comparisons. */
  wins: number;
  losses: number;
};

/** Untruncated, serializable inputs: select editions before summarizing. */
export type PlayerRelationshipEdition = {
  editionSlug: string;
  editionName: string;
  teammates: PlayerRelationshipRow[];
  opponents: PlayerRelationshipRow[];
  unavailable: boolean;
};

export type PlayerRelationships = {
  teammates: PlayerRelationshipRow[];
  opponents: PlayerRelationshipRow[];
  dominate: PlayerRelationshipRow[];
  dominatedBy: PlayerRelationshipRow[];
};

/**
 * Score rows are the participation evidence, not the season roster. A roster
 * replacement can therefore be a teammate on one map and an opponent on another.
 * Directory membership gates identities, but never removes scores from team totals.
 */
export function mapPlayerRelationships(
  plays: readonly MapPlay[],
  osuId: number,
  directory: readonly PlayerRelationshipIdentity[],
): Pick<PlayerRelationshipEdition, "teammates" | "opponents"> {
  return (
    aggregatePlayerRelationships(plays, directory, new Set([osuId])).get(
      osuId,
    ) ?? {
      teammates: [],
      opponents: [],
    }
  );
}

export type PlayerRelationshipPairs = Pick<
  PlayerRelationshipEdition,
  "teammates" | "opponents"
>;

/** Group reviewed maps once for the complete public directory. */
export function mapAllPlayerRelationships(
  plays: readonly MapPlay[],
  directory: readonly PlayerRelationshipIdentity[],
): Map<number, PlayerRelationshipPairs> {
  return aggregatePlayerRelationships(plays, directory);
}

function aggregatePlayerRelationships(
  plays: readonly MapPlay[],
  directory: readonly PlayerRelationshipIdentity[],
  subjects?: ReadonlySet<number>,
): Map<number, PlayerRelationshipPairs> {
  const identities = new Map(directory.map((person) => [person.osuId, person]));
  const counts = new Map<
    number,
    {
      teammates: Map<number, PlayerRelationshipRow>;
      opponents: Map<number, PlayerRelationshipRow>;
    }
  >();
  for (const id of identities.keys())
    if (!subjects || subjects.has(id))
      counts.set(id, { teammates: new Map(), opponents: new Map() });
  const games = new Map<string, Map<number, MapPlay>>();
  for (const play of plays) {
    const raw = play.rawScore ?? play.score;
    if (!Number.isFinite(raw) || raw < minimumCountedScore || !play.teamId)
      continue;
    // A game ID can occur in different fixtures in imported/synthetic data.
    const key = JSON.stringify([play.fixtureId, play.gameId]);
    let game = games.get(key);
    if (!game) games.set(key, (game = new Map()));
    // Repeated score rows must never inflate participation or team totals.
    if (!game.has(play.osuId)) game.set(play.osuId, play);
  }

  for (const players of games.values()) {
    const game = [...players.values()];
    const results = new Map<string, ReturnType<typeof mapResult>>();
    for (const own of game) {
      const ownCounts = counts.get(own.osuId);
      if (!ownCounts) continue;
      if (!results.has(own.teamId))
        results.set(own.teamId, mapResult(game, own.teamId));
      const result = results.get(own.teamId);
      for (const other of game) {
        const identity = identities.get(other.osuId);
        if (other.osuId === own.osuId || !identity) continue;
        const rows =
          other.teamId === own.teamId
            ? ownCounts.teammates
            : ownCounts.opponents;
        let row = rows.get(other.osuId);
        if (!row) {
          row = { ...identity, times: 0, wins: 0, losses: 0 };
          rows.set(other.osuId, row);
        }
        row.times++;
        if (result === "win") row.wins++;
        if (result === "loss") row.losses++;
      }
    }
  }
  const byUid = (a: PlayerRelationshipRow, b: PlayerRelationshipRow) =>
    a.osuId - b.osuId;
  return new Map(
    [...counts].map(([id, rows]) => [
      id,
      {
        teammates: [...rows.teammates.values()].sort(byUid),
        opponents: [...rows.opponents.values()].sort(byUid),
      },
    ]),
  );
}

const usablePp = (row: PlayerRelationshipIdentity) =>
  row.pp !== null && Number.isFinite(row.pp) && row.pp >= 0 ? row.pp : null;

function comparePp(a: PlayerRelationshipRow, b: PlayerRelationshipRow) {
  return (usablePp(b) ?? -1) - (usablePp(a) ?? -1) || a.osuId - b.osuId;
}

/** Prefer official pp to an estimate; select metadata independently of input order. */
function compareIdentity(
  a: PlayerRelationshipIdentity,
  b: PlayerRelationshipIdentity,
) {
  const priority = (row: PlayerRelationshipIdentity) =>
    (usablePp(row) ?? 0) <= 0 ? 0 : row.ppEstimated ? 1 : 2;
  return (
    priority(b) - priority(a) ||
    (usablePp(b) ?? -1) - (usablePp(a) ?? -1) ||
    a.username.localeCompare(b.username, "en")
  );
}

function mergeRelationships(rows: readonly PlayerRelationshipRow[]) {
  const merged = new Map<number, PlayerRelationshipRow>();
  for (const row of rows) {
    const previous = merged.get(row.osuId);
    if (!previous) {
      merged.set(row.osuId, { ...row, pp: usablePp(row) });
      continue;
    }
    const identity = compareIdentity(previous, row) <= 0 ? previous : row;
    merged.set(row.osuId, {
      ...identity,
      pp: usablePp(identity),
      times: previous.times + row.times,
      wins: previous.wins + row.wins,
      losses: previous.losses + row.losses,
    });
  }
  return [...merged.values()];
}

/**
 * Apply thresholds and top-five limits only AFTER combining the selected seasons.
 * Frequent lists sort by appearances, then pp and UID. Rival lists sort by their
 * directional margin, then wins (also for dominatedBy), pp and finally UID.
 * Tied/unknown maps count as appearances but cannot create a 0–0 rivalry.
 */
export function summarizePlayerRelationships(
  editions: readonly PlayerRelationshipEdition[],
): PlayerRelationships {
  const available = editions.filter((edition) => !edition.unavailable);
  const teammates = mergeRelationships(available.flatMap((e) => e.teammates));
  const opponents = mergeRelationships(available.flatMap((e) => e.opponents));
  const frequent = (rows: PlayerRelationshipRow[]) =>
    [...rows].sort((a, b) => b.times - a.times || comparePp(a, b)).slice(0, 5);
  const rivalry = (direction: 1 | -1) =>
    opponents
      .filter(
        (row) =>
          row.wins + row.losses > 0 &&
          (direction === 1
            ? row.wins >= row.losses * 2
            : row.losses >= row.wins * 2),
      )
      .sort(
        (a, b) =>
          direction * (b.wins - b.losses - (a.wins - a.losses)) ||
          b.wins - a.wins ||
          comparePp(a, b),
      )
      .slice(0, 5);
  return {
    teammates: frequent(teammates),
    opponents: frequent(opponents),
    dominate: rivalry(1),
    dominatedBy: rivalry(-1),
  };
}
