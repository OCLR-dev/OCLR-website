import { and, eq, or } from "drizzle-orm";
import type { db } from "@/db";
import {
  editionEvents,
  editionRevisions,
  editionState,
  fixtures,
  matchResults,
  resultAuditEvents,
  tournamentRounds,
  tournamentStages,
} from "@/db/schema";
import { HttpError } from "./http-error";
import {
  playoffFormat,
  playoffStandings,
  type PlayoffFormat,
  type PlayoffVersion,
} from "./playoff-format";
import type { Edition } from "./editions";
import { seasonSettings } from "./season-settings";
import { readTournament } from "./tournament-reads";
import { publicCompetition } from "./public-competition";
import { SYSTEM_RESULT_APPROVER } from "./match-model";

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];
type Fixture = typeof fixtures.$inferSelect;
type Node = Pick<
  Fixture,
  "id" | "homeSourceId" | "awaySourceId" | "scheduledAt"
>;

// Validate both sides of a move, including ancestors across undated matches.
// Future start times are plans. Only approved results unlock actual play.
export function validatePlayoffTime(
  rows: readonly Node[],
  id: string,
  at: Date | null,
) {
  if (!at) return;
  const byId = new Map(rows.map((f) => [f.id, f]));
  function reaches(start: string, target: string) {
    const pending = [start],
      seen = new Set<string>();
    while (pending.length) {
      const next = pending.pop()!;
      if (next === target) return true;
      if (seen.has(next)) continue;
      seen.add(next);
      const node = byId.get(next);
      if (node?.homeSourceId) pending.push(node.homeSourceId);
      if (node?.awaySourceId) pending.push(node.awaySourceId);
    }
    return false;
  }
  if (
    rows.some(
      (f) =>
        f.id !== id &&
        f.scheduledAt &&
        ((f.scheduledAt >= at && reaches(id, f.id)) ||
          (f.scheduledAt <= at && reaches(f.id, id))),
    )
  )
    throw new HttpError(
      409,
      "Schedule the match after its sources and before its dependents.",
    );
}

export function validatePlayoffFixture(
  format: PlayoffFormat,
  rows: Fixture[],
  candidate: Fixture,
  previous?: Fixture,
) {
  const game = format.games.find((g) => g.label === candidate.label);
  const others = rows.filter((f) => f.id !== candidate.id);
  if (
    !game ||
    others.some((f) => f.label === candidate.label) ||
    (previous && previous.label !== candidate.label)
  )
    throw new HttpError(
      409,
      "Use a unique match identifier from the playoff draw.",
    );
  const pool = candidate.mappoolId;
  if (
    !pool ||
    others.some((f) => {
      const peer = format.games.find((g) => g.label === f.label);
      if (!peer) return false;
      return peer.pool === game.pool
        ? f.roundId !== candidate.roundId || f.mappoolId !== pool
        : f.roundId === candidate.roundId || f.mappoolId === pool;
    })
  )
    throw new HttpError(
      409,
      "Use the same round and mappool for all matches in this playoff stage.",
    );
  for (const side of ["home", "away"] as const) {
    const slot = game[side],
      id = candidate[side === "home" ? "homeSourceId" : "awaySourceId"];
    const outcome =
      candidate[side === "home" ? "homeSourceOutcome" : "awaySourceOutcome"];
    if (
      typeof slot === "number"
        ? id !== null
        : others.find((f) => f.id === id)?.label !== slot.match ||
          outcome !== slot.outcome
    )
      throw new HttpError(
        409,
        "Use the winner and loser sources in the playoff draw.",
      );
  }
  validatePlayoffTime(
    [...others, candidate],
    candidate.id,
    candidate.scheduledAt,
  );
}

/** Caller holds the edition row lock shared by all fixture writers.
 * Each saved game uses the edition's immutable, versioned graph. */
export async function assertPlayoffTemplateChange(
  tx: Tx,
  before: Edition,
  next: Edition,
) {
  if (seasonSettings(before).playoffs === seasonSettings(next).playoffs) return;
  const [existing] = await tx
    .select({ id: fixtures.id })
    .from(fixtures)
    .innerJoin(tournamentRounds, eq(fixtures.roundId, tournamentRounds.id))
    .innerJoin(
      tournamentStages,
      eq(tournamentRounds.stageId, tournamentStages.id),
    )
    .where(
      and(
        eq(fixtures.editionSlug, before.slug),
        eq(tournamentStages.kind, "knockout"),
      ),
    )
    .limit(1);
  if (existing)
    throw new HttpError(
      409,
      "The playoff format is locked while knockout fixtures exist.",
    );
}

type DrawEntry = Pick<
  Fixture,
  "roundId" | "label" | "homeSourceId" | "awaySourceId"
>;

// Existing records may predate this draw. A manually filled team must
// never let a non-draw match or a final without its sources start.
export async function assertPlayoffEntry(
  tx: Tx,
  slug: string,
  fixture: DrawEntry,
  playoffs: PlayoffVersion,
) {
  const format = playoffFormat(slug, playoffs);
  if (!format) return;
  const game = format.games.find((g) => g.label === fixture.label);
  if (
    game &&
    (typeof game.home === "number") === !fixture.homeSourceId &&
    (typeof game.away === "number") === !fixture.awaySourceId
  )
    return;
  const [round] = await tx
    .select({ kind: tournamentStages.kind })
    .from(tournamentRounds)
    .innerJoin(
      tournamentStages,
      eq(tournamentStages.id, tournamentRounds.stageId),
    )
    .where(
      and(
        eq(tournamentRounds.editionSlug, slug),
        eq(tournamentRounds.id, fixture.roundId),
      ),
    );
  if (round?.kind === "knockout")
    throw new HttpError(
      409,
      game
        ? "Use the winner and loser sources in the playoff draw."
        : "Use a unique match identifier from the playoff draw.",
    );
}

export async function requirePlayoffSources(
  tx: Tx,
  slug: string,
  fixture: DrawEntry & Pick<Fixture, "id" | "homeTeamId" | "awayTeamId">,
  version?: PlayoffVersion,
) {
  const playoffs =
    version ??
    seasonSettings((await readTournament(slug, tx))?.edition ?? { slug })
      .playoffs;
  if (!playoffFormat(slug, playoffs)) return;
  await assertPlayoffEntry(tx, slug, fixture, playoffs);
  if (!fixture.homeSourceId && !fixture.awaySourceId) return;
  const live = (await publicCompetition(slug, tx))?.fixtures.find(
    (f) => f.id === fixture.id,
  );
  if (
    !live?.confirmed ||
    live.home.team?.id !== fixture.homeTeamId ||
    live.away.team?.id !== fixture.awayTeamId ||
    live.home.sourceId !== fixture.homeSourceId ||
    live.away.sourceId !== fixture.awaySourceId
  )
    throw new HttpError(
      409,
      "Publish the prerequisite results and confirm both playoff participants first.",
    );
}

// The caller holds the edition and result locks. The same approved public
// projection drives Pick'em, the bracket and progression. Never replace a
// manually entered side, including after a corrected parent result.
export async function applyPlayoffResult(
  tx: Tx,
  slug: string,
  id: string,
  actorId: number,
  playoffs: PlayoffVersion,
) {
  const format = playoffFormat(slug, playoffs);
  if (!format) return;
  const live = (await publicCompetition(slug, tx))?.fixtures ?? [];
  const match = live.find((f) => f.id === id);
  if (match?.stage !== "knockout") return;
  const winner = match.result?.winnerTeamId;
  const loser = [match.home.team?.id, match.away.team?.id].find(
    (t) => t && t !== winner,
  );
  if (!winner || !loser || match.result?.draw)
    throw new HttpError(
      409,
      "A playoff match needs a decisive published result.",
    );
  if (match.label === format.final) {
    const places = playoffStandings(slug, live, playoffs);
    if (!places.length)
      throw new HttpError(
        409,
        "Complete and publish the playoff draw before finalizing the tournament.",
      );
    const [state] = await tx
      .select()
      .from(editionState)
      .where(eq(editionState.slug, slug))
      .for("update");
    const before = state.configuration;
    if (!before || before.archive || before.status === "completed") return;
    const configuration = {
      ...before,
      status: "completed" as const,
      registration: before.registration
        ? { ...before.registration, enabled: false }
        : before.registration,
    };
    const version = state.configurationVersion + 1;
    await tx
      .insert(editionRevisions)
      .values({ editionSlug: slug, version, configuration });
    await tx
      .update(editionState)
      .set({
        configuration,
        configurationVersion: version,
        configurationUpdatedAt: new Date(),
      })
      .where(eq(editionState.slug, slug));
    await tx.insert(editionEvents).values({
      editionSlug: slug,
      actorId: actorId === SYSTEM_RESULT_APPROVER ? null : actorId,
      kind: "tournament_playoff_completed",
      detail: {
        entity: { type: "tournament", id: slug },
        fixtureId: id,
        champion: winner,
        runnerUp: loser,
        before: {
          revision: state.configurationVersion,
          status: before.status,
        },
        after: { revision: version, status: configuration.status },
      },
    });
    return;
  }
  const downstream = await tx
    .select()
    .from(fixtures)
    .where(
      and(
        eq(fixtures.editionSlug, slug),
        or(eq(fixtures.homeSourceId, id), eq(fixtures.awaySourceId, id)),
      ),
    )
    .for("update");
  for (const before of downstream) {
    if (before.status !== "scheduled") continue;
    const target = format.games.find((g) => g.label === before.label);
    if (!target) continue;
    const advance = (side: "home" | "away") => {
      const slot = target[side];
      const current = side === "home" ? before.homeTeamId : before.awayTeamId;
      const source =
        side === "home" ? before.homeSourceId : before.awaySourceId;
      const outcome =
        side === "home" ? before.homeSourceOutcome : before.awaySourceOutcome;
      if (
        current ||
        source !== id ||
        typeof slot === "number" ||
        slot.match !== match.label ||
        slot.outcome !== outcome
      )
        return current;
      return outcome === "winner" ? winner : loser;
    };
    const homeTeamId = advance("home"),
      awayTeamId = advance("away");
    if (
      (homeTeamId === before.homeTeamId && awayTeamId === before.awayTeamId) ||
      homeTeamId === awayTeamId
    )
      continue;
    const [existing] = await tx
      .select({ id: matchResults.fixtureId })
      .from(matchResults)
      .where(eq(matchResults.fixtureId, before.id));
    if (existing) continue;
    const [after] = await tx
      .update(fixtures)
      .set({
        homeTeamId,
        awayTeamId,
        version: before.version + 1,
        updatedAt: new Date(),
      })
      .where(eq(fixtures.id, before.id))
      .returning();
    await tx.insert(resultAuditEvents).values({
      fixtureId: before.id,
      actorId,
      action: "fixture_amend",
      detail: {
        entity: { type: "fixture", id: before.id },
        before,
        after,
        sourceFixtureId: id,
      },
    });
  }
}
