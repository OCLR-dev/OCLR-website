import { createHash } from "node:crypto";
import { z } from "zod";
import { HttpError } from "./http-error";
import {
  matchSourceSchema,
  type MatchGame,
  type MatchScore,
  type MatchSource,
  type MatchSourceProvenance,
} from "./match-model";

const text = z.string().trim().min(1).max(500);
const key = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const integer = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const timestamp = z.iso.datetime({ offset: true });
const note = z.string().trim().min(1).max(6000);

const scoreSchema = z.looseObject({
  osuId: id.nullable(),
  player: text.nullable().optional(),
  currentName: text.nullable().optional(),
  team: text,
  color: z.enum(["blue", "red"]).nullable().optional(),
  mods: z.array(z.string().max(16)).max(64).default([]),
  score: integer,
  combo: integer.nullable().optional(),
  accuracy: z.number().min(0).max(1).nullable().optional(),
  rank: text.optional(),
  passed: z.boolean().nullable().optional(),
  hitCounts: z
    .looseObject({
      great: integer.nullable().optional(),
      ok: integer.nullable().optional(),
      meh: integer.nullable().optional(),
      miss: integer.nullable().optional(),
    })
    .optional(),
  participated: z.boolean().optional(),
});

const gameSchema = z.looseObject({
  index: id.max(500),
  kind: z.enum(["match", "warmup"]),
  seriesMap: id.nullable().optional(),
  room: id.nullable().optional(),
  gameId: id.nullable().optional(),
  slot: z.string().max(16).nullable().optional(),
  startTime: timestamp.nullable().optional(),
  endTime: timestamp.nullable().optional(),
  beatmapId: id,
  artist: text.optional(),
  title: text.optional(),
  difficulty: text.optional(),
  mapper: text.optional(),
  mods: z.array(z.string().max(16)).max(64).optional(),
  teamType: text.nullable().optional(),
  scoringType: text.nullable().optional(),
  winner: z.enum(["blue", "red"]).nullable().optional(),
  winningTeam: z.string().max(80).nullable().optional(),
  dataStatus: z.enum(["complete", "partial", "winner-only"]).default("partial"),
  scores: z.array(scoreSchema).max(64).default([]),
});

/** Organizer record format used by the S2 stream/montage reconstructions. */
export const offlineMatchRecordSchema = z.looseObject({
  format: z.literal("oclr-match-record"),
  version: z.union([z.literal(1), z.literal(2)]),
  edition: key,
  fixtureId: key,
  match: z.looseObject({
    id: id.nullable().optional(),
    url: z.string().max(2000).nullable().optional(),
    title: text.optional(),
    access: text.optional(),
    note: note.optional(),
    roomCreatedAt: timestamp.nullable().optional(),
    roomDisbandedAt: timestamp.nullable().optional(),
  }),
  source: z.looseObject({
    kind: text,
    title: text.optional(),
    file: text.optional(),
    capturedOn: z.iso.date(),
    note: note.optional(),
  }),
  teams: z.object({ blue: key, red: key }).strict(),
  teamNames: z.record(z.string(), text).optional(),
  series: z.looseObject({
    score: z.record(z.string(), integer),
    mapsKnown: integer,
    mapsPending: integer,
    note: note.optional(),
    rooms: z.array(id).max(10).optional(),
  }),
  games: z.array(gameSchema).min(1).max(500),
});
export type OfflineMatchRecord = z.infer<typeof offlineMatchRecordSchema>;

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

/**
 * Synthetic IDs stay above real osu! game IDs and increase with the record's
 * game order, so public archive sorting keeps the organizer's sequence.
 */
function syntheticGameId(base: number, index: number, used: Set<number>) {
  let candidate = base + index;
  while (used.has(candidate)) candidate += 10_000;
  return candidate;
}

function scoreSide(
  score: z.infer<typeof scoreSchema>,
  teams: OfflineMatchRecord["teams"],
): MatchScore["team"] {
  if (score.color === "blue" || score.color === "red") return score.color;
  if (score.team === teams.blue) return "blue";
  if (score.team === teams.red) return "red";
  if (score.team === "blue" || score.team === "red") return score.team;
  return null;
}

function normalizeGame(
  record: OfflineMatchRecord,
  game: z.infer<typeof gameSchema>,
  syntheticBase: number,
  usedGameIds: Set<number>,
  identityByName: Map<string, number | null>,
): MatchGame {
  const gameId =
    game.gameId ?? syntheticGameId(syntheticBase, game.index, usedGameIds);
  usedGameIds.add(gameId);
  const problems: string[] = [];
  if (game.kind === "warmup")
    problems.push("Warmup games are retained for context only.");
  const scores = game.scores
    .filter((score) => score.participated !== false)
    .map((score): MatchScore => {
      const team = scoreSide(score, record.teams);
      const scoreProblems: string[] = [];
      if (!team) scoreProblems.push("Lobby team is unavailable.");
      const name = score.currentName ?? score.player;
      // Resolve a missing UID only through an exact, unambiguous identity already
      // recorded in the same organizer record. Never invent or fuzzy-match a player.
      const osuId =
        score.osuId ?? (name ? (identityByName.get(name) ?? null) : null);
      if (!osuId) scoreProblems.push("Player osu! ID is missing or invalid.");
      return {
        osuId,
        total: score.score,
        team,
        slot: null,
        passed: score.passed ?? null,
        mods: score.mods,
        accuracy: score.accuracy ?? null,
        combo: score.combo ?? null,
        ...(score.hitCounts
          ? {
              hitCounts: {
                great: score.hitCounts.great ?? null,
                ok: score.hitCounts.ok ?? null,
                meh: score.hitCounts.meh ?? null,
                miss: score.hitCounts.miss ?? null,
              },
            }
          : {}),
        // Never relabel captured organizer fields as provider response fields.
        providerFields: {},
        problems: scoreProblems,
      };
    });
  if (!scores.length || game.dataStatus === "winner-only")
    problems.push("Game score records are missing or unsupported.");
  // Never invent a per-game clock: the match-level time is kept separately.
  const startTime = game.startTime ?? null;
  const endTime = game.endTime ?? null;
  return {
    id: gameId,
    beatmapId: game.beatmapId,
    startTime,
    endTime,
    mode: "osu",
    teamType: game.teamType ?? "team-vs",
    scoringType: game.scoringType ?? "score",
    mods: game.mods ?? [],
    scores,
    problems,
    beatmap: {
      setId: null,
      title: game.title ?? null,
      artist: game.artist ?? null,
      difficulty: game.difficulty ?? null,
    },
  };
}

export type OfflineMatchSourceInput = {
  record: unknown;
  editionSlug: string;
  fixtureId: string;
  mpId: number;
  coveredMpIds: number[];
  fixtureStartTime?: string | null;
  evidenceUrl?: string;
  note?: string;
};

/**
 * Convert an organizer record into the statistics source shape. The returned
 * source is explicitly marked offline; no provider endpoint, API version, event
 * list or game ID is invented.
 */
export function buildOfflineMatchSource(input: OfflineMatchSourceInput): {
  source: MatchSource;
  provenance: MatchSourceProvenance;
} {
  const parsed = offlineMatchRecordSchema.safeParse(input.record);
  if (!parsed.success)
    throw new HttpError(
      400,
      "The offline record is incomplete or unsupported. Use an organizer match record.",
    );
  const record = parsed.data;
  if (record.edition !== input.editionSlug)
    throw new HttpError(400, "The offline record belongs to another edition.");
  if (record.fixtureId !== input.fixtureId)
    throw new HttpError(400, "The offline record belongs to another match.");
  if (!input.coveredMpIds.includes(input.mpId))
    throw new HttpError(
      400,
      "The offline record must cover the selected MP link.",
    );
  const declaredRooms = new Set<number>([
    ...(record.match.id === null || record.match.id === undefined
      ? []
      : [record.match.id]),
    ...(record.series.rooms ?? []),
    ...record.games.flatMap((game) => (game.room ? [game.room] : [])),
  ]);
  if (
    (declaredRooms.size === 0 && new Set(input.coveredMpIds).size > 1) ||
    (declaredRooms.size > 0 &&
      input.coveredMpIds.some((id) => !declaredRooms.has(id)))
  )
    throw new HttpError(
      400,
      "The offline record does not identify every covered MP link.",
    );
  if (
    [
      record.series.score[record.teams.blue],
      record.series.score[record.teams.red],
    ].some((value) => value === undefined)
  )
    throw new HttpError(400, "The offline record has an invalid series score.");

  const matchStartTime =
    record.match.roomCreatedAt ?? input.fixtureStartTime ?? null;
  const idsByName = new Map<string, Set<number>>();
  for (const game of record.games)
    for (const score of game.scores) {
      const name = score.currentName ?? score.player;
      if (!name || score.osuId === null) continue;
      idsByName.set(
        name,
        new Set([...(idsByName.get(name) ?? []), score.osuId]),
      );
    }
  const identityByName = new Map<string, number | null>(
    [...idsByName].map(([name, ids]) => [
      name,
      ids.size === 1 ? [...ids][0]! : null,
    ]),
  );
  const syntheticBase =
    1_000_000_000_000 +
    (Number.parseInt(
      hash(`${record.edition}:${record.fixtureId}`).slice(0, 10),
      16,
    ) %
      900_000_000_000);
  const usedGameIds = new Set<number>();
  const games = record.games
    .slice()
    .sort((a, b) => a.index - b.index)
    .map((game) =>
      normalizeGame(record, game, syntheticBase, usedGameIds, identityByName),
    );
  const matchEndTime =
    record.match.roomDisbandedAt ??
    games
      .flatMap((game) => (game.endTime ? [game.endTime] : []))
      .sort()
      .at(-1) ??
    null;
  const warnings = new Set<string>([
    "Offline source reconstructed from organizer evidence; this is not an osu! MP response.",
  ]);
  if (
    record.games.some(
      (game) =>
        game.kind === "match" &&
        (!game.scores.length || game.dataStatus === "winner-only"),
    )
  )
    warnings.add("An offline scoring map has no complete scoreboard.");
  if (!matchStartTime)
    warnings.add("The offline record has no recorded match time.");
  const recordHash = hash(JSON.stringify(record));
  const provenance: MatchSourceProvenance = {
    kind: "offline",
    evidence: record.source.kind,
    title: record.source.title ?? record.match.title ?? record.fixtureId,
    capturedOn: record.source.capturedOn,
    ...(input.evidenceUrl ? { evidenceUrl: input.evidenceUrl } : {}),
    ...(record.source.note || record.series.note || input.note
      ? {
          note: [record.source.note, record.series.note, input.note]
            .filter((value): value is string => Boolean(value))
            .join("\n\n")
            .slice(0, 6000),
        }
      : {}),
    recordHash,
    coveredMpIds: [...new Set(input.coveredMpIds)],
  };
  const players = [
    ...new Map(
      record.games
        .flatMap((game) => game.scores)
        .flatMap((score) => {
          const username = score.currentName ?? score.player;
          return score.osuId && username
            ? ([[score.osuId, username]] as const)
            : [];
        }),
    ).entries(),
  ]
    .sort((a, b) => a[0] - b[0])
    .map(([osuId, username]) => ({ osuId, username }));
  const facts = {
    schemaVersion: 1 as const,
    apiVersion: "offline" as const,
    provenance,
    ...(players.length ? { players } : {}),
    match: {
      id: input.mpId,
      title: record.match.title ?? record.source.title ?? record.fixtureId,
      startTime: matchStartTime,
      endTime: matchEndTime,
    },
    firstEventId: 0,
    latestEventId: 0,
    currentGameId: null,
    complete: record.series.mapsPending === 0,
    events: [],
    games,
  };
  const fingerprint = hash(JSON.stringify(facts));
  return {
    source: matchSourceSchema.parse({
      ...facts,
      fetchedAt: new Date().toISOString(),
      fingerprint,
      pages: 1,
      warnings: [...warnings],
    }),
    provenance,
  };
}
