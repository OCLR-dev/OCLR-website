import { createHash, randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  fixtures,
  mappools,
  matchResults,
  refereeEvents,
  resultAuditEvents,
  tournamentRounds,
  tournamentStages,
} from "@/db/schema";
import type { z } from "zod";
import { assertOperationalEdition } from "./archive-guard";
import type { User } from "./auth/sessions";
import { assertCapability } from "./auth/staff";
import {
  groupConfigurationSchema,
  type GroupConfiguration,
} from "./competition-model";
import {
  type fixtureCommandInput,
  knockoutPreviewInput,
  type KnockoutPreview,
} from "./fixture-write-contracts";
import { HttpError } from "./http-error";
import {
  knockoutMatches,
  knockoutWaveCount,
  type GroupSeed,
  type KnockoutMatch,
} from "./knockout-model";
import { seasonSettings } from "./season-settings";
import { playoffFormat, playoffMatches } from "./playoff-format";
import { validatePlayoffCalendar } from "./playoff-calendar";
import { validatePlayoffFixture } from "./playoff-operations";
import { fixtureHasApprovedResult } from "./fixture-result-status";
import { fixtureStatusAt } from "./fixture-status";
import {
  prepareFixtureChange,
  queueFixtureChange,
} from "./discord-fixture-changes";
import { publicCompetition } from "./public-competition";
import { readTournament } from "./tournament-reads";

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];
type Command<Action extends string> = Extract<
  z.infer<typeof fixtureCommandInput>,
  { action: Action }
>;
type Fields = Omit<z.infer<typeof knockoutPreviewInput>, "action">;

async function publishedGroups(tx: Tx, slug: string, stageId: string) {
  const [stage] = await tx
    .select()
    .from(tournamentStages)
    .where(
      and(
        eq(tournamentStages.editionSlug, slug),
        eq(tournamentStages.id, stageId),
        eq(tournamentStages.kind, "group"),
      ),
    );
  const groups = groupConfigurationSchema.safeParse(stage?.groupConfiguration);
  if (!stage?.groupsPublishedAt || !groups.success)
    throw new HttpError(400, "Choose a published Group Stage.");
  return { stage, configuration: groups.data };
}

async function finalRanks(
  tx: Tx,
  slug: string,
  stageId: string,
  configuration: GroupConfiguration,
) {
  const competition = await publicCompetition(slug, tx);
  const stageFixtures = await tx
    .select({
      id: fixtures.id,
      home: fixtures.homeTeamId,
      away: fixtures.awayTeamId,
      status: fixtures.status,
    })
    .from(fixtures)
    .innerJoin(tournamentRounds, eq(tournamentRounds.id, fixtures.roundId))
    .where(
      and(
        eq(fixtures.editionSlug, slug),
        eq(tournamentRounds.stageId, stageId),
      ),
    );
  const publishedResults = new Set(
    competition?.fixtures.filter((f) => f.result).map((f) => f.id),
  );
  const completed = new Map<string, Map<number, string>>();
  for (const group of configuration.groups) {
    const members = new Set(group.teamIds);
    const standing = competition?.groups.filter(
      (g) =>
        g.key === group.key &&
        g.version === configuration.version &&
        g.rows.length === members.size &&
        g.rows.every((row) => members.has(row.team.id)),
    );
    if (standing?.length !== 1 || standing[0].rankingPending) continue;
    const games = stageFixtures.filter(
      (f) =>
        f.status !== "cancelled" &&
        f.home &&
        f.away &&
        members.has(f.home) &&
        members.has(f.away),
    );
    const played = new Set(games.map((f) => [f.home, f.away].sort().join("/")));
    if (
      played.size !== (members.size * (members.size - 1)) / 2 ||
      games.some((f) => !publishedResults.has(f.id))
    )
      continue;
    const seeds = new Map<number, string>();
    for (const rank of [1, 2, 3]) {
      const qualified = standing[0].rows.filter((row) => row.rank === rank);
      if (qualified.length === 1) seeds.set(rank, qualified[0].team.id);
    }
    if (seeds.size === 3) completed.set(group.key, seeds);
  }
  return completed;
}

async function plan(
  tx: Tx,
  slug: string,
  input: Fields,
): Promise<KnockoutPreview> {
  const { stage, configuration } = await publishedGroups(
    tx,
    slug,
    input.stageId,
  );
  const groups = new Map(
    configuration.groups.map((group) => [group.key, group]),
  );
  const selected = input.pairs.flat();
  if (
    selected.length !== groups.size ||
    new Set(selected).size !== selected.length ||
    selected.some((key) => (groups.get(key)?.teamIds.length ?? 0) < 3)
  )
    throw new HttpError(
      400,
      "Pair each group once. Each group needs at least three teams.",
    );
  const edition = await readTournament(slug, tx);
  if (!edition) throw new HttpError(404, "Tournament not found.");
  const playoffs = seasonSettings(edition.edition).playoffs;
  const format = playoffFormat(slug, playoffs);
  if (format) {
    if (
      groups.size !== format.groups ||
      input.roundIds.length !== format.pools.length ||
      !input.poolIds ||
      new Set(input.roundIds).size !== format.pools.length
    )
      throw new HttpError(
        400,
        "Choose four published groups and three distinct knockout rounds with their pools.",
      );
  } else if (
    input.poolIds ||
    input.roundIds.length !== knockoutWaveCount(input.pairs.length)
  )
    throw new HttpError(400, "Choose a round for each knockout wave.");

  const rounds = await tx
    .select({ round: tournamentRounds })
    .from(tournamentRounds)
    .innerJoin(
      tournamentStages,
      eq(tournamentStages.id, tournamentRounds.stageId),
    )
    .where(
      and(
        eq(tournamentRounds.editionSlug, slug),
        eq(tournamentStages.kind, "knockout"),
      ),
    );
  const chosen = input.roundIds.map(
    (id) => rounds.find(({ round }) => round.id === id)?.round,
  );
  const first = chosen[0];
  if (
    !first ||
    chosen.some(
      (round, i) =>
        !round ||
        round.stageId !== first.stageId ||
        (i > 0 && round.position < chosen[i - 1]!.position),
    )
  )
    throw new HttpError(
      400,
      "Choose knockout rounds in order from the same stage.",
    );
  if (format) {
    const pools = await tx
      .select({ id: mappools.id, roundId: mappools.roundId })
      .from(mappools)
      .where(eq(mappools.editionSlug, slug));
    if (
      chosen.some(
        (r, i) =>
          !pools.some(
            (pool) => pool.id === input.poolIds![i] && pool.roundId === r!.id,
          ),
      )
    )
      throw new HttpError(
        400,
        "Choose a mappool from this fixture's edition and round.",
      );
  }
  const targets = new Set(
    rounds
      .filter(({ round }) => format || round.stageId === first.stageId)
      .map(({ round }) => round.id),
  );
  const existing = await tx
    .select({
      roundId: fixtures.roundId,
      scheduledAt: fixtures.scheduledAt,
      status: fixtures.status,
    })
    .from(fixtures)
    .where(eq(fixtures.editionSlug, slug));
  if (existing.some((fixture) => targets.has(fixture.roundId)))
    throw new HttpError(409, "This knockout stage already has fixtures.");

  const times = new Map(
    input.schedule?.matches.map((m) => [m.label, m.scheduledAt]),
  );
  if (input.schedule) {
    if (
      !format ||
      times.size !== format.games.length ||
      times.size !== input.schedule.matches.length ||
      format.games.some((g) => !times.has(g.label))
    )
      throw new HttpError(
        400,
        "Provide one start time for every playoff match.",
      );
    checkScheduleZone(edition.edition.timeZone, input.schedule.timeZone);
    validatePlayoffCalendar(
      format,
      times,
      existing.flatMap((f) =>
        f.status !== "cancelled" && f.scheduledAt ? [f.scheduledAt] : [],
      ),
    );
  }
  const ranks = await finalRanks(tx, slug, stage.id, configuration);
  const positions = new Map<string, number>();
  const slot = (value: KnockoutMatch["home"]) =>
    "match" in value
      ? value
      : {
          ...value,
          teamId:
            ranks.size === groups.size
              ? (ranks.get(value.groupKey)?.get(value.rank) ?? null)
              : null,
        };
  const draw = input.pairs.map(
    ([a, b]) => [groups.get(a)!, groups.get(b)!] as const,
  );
  const graph = format
    ? playoffMatches(format, stage.id, draw)
    : knockoutMatches(stage.id, draw);
  const matches = graph.map((m) => {
    const pool = format?.games.find((game) => game.label === m.label)?.pool;
    const roundId = input.roundIds[pool ?? m.wave];
    const assignment =
      pool === undefined ? {} : { mappoolId: input.poolIds![pool] };
    const position = (positions.get(roundId) ?? 0) + 1;
    positions.set(roundId, position);
    return {
      ...m,
      ...assignment,
      ...(times.has(m.label) ? { scheduledAt: times.get(m.label) } : {}),
      roundId,
      position,
      home: slot(m.home),
      away: slot(m.away),
    };
  });
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify({
        slug,
        playoffs,
        stage: stage.version,
        chosen,
        matches,
        timeZone: input.schedule?.timeZone,
      }),
    )
    .digest("hex");
  return { fingerprint, matches };
}

export async function previewKnockout(
  actor: User,
  slug: string,
  input: unknown,
) {
  const parsed = knockoutPreviewInput.safeParse(input);
  if (!parsed.success)
    throw new HttpError(400, "Choose group pairs and knockout rounds.");
  return db().transaction(
    async (tx) => {
      await assertCapability(actor, "manage_fixtures", slug, tx);
      await assertOperationalEdition(slug, tx);
      return plan(tx, slug, parsed.data);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function createKnockout(
  tx: Tx,
  actor: User,
  slug: string,
  input: Command<"create_knockout">,
) {
  const preview = await plan(tx, slug, input);
  if (preview.fingerprint !== input.expectedFingerprint)
    throw new HttpError(409, "The knockout plan changed. Preview it again.");
  const edition = await readTournament(slug, tx);
  if (!edition) throw new HttpError(404, "Tournament not found.");
  const ids = new Map(
    preview.matches.map(({ label }) => [label, randomUUID()]),
  );
  function seed(
    slot: Extract<KnockoutPreview["matches"][number]["home"], { rank: number }>,
  ): GroupSeed {
    const { stageId, groupKey, groupName, rank } = slot;
    return { stageId, groupKey, groupName, rank };
  }
  const created = await tx
    .insert(fixtures)
    .values(
      preview.matches.map((match) => {
        const { home, away } = match;
        return {
          id: ids.get(match.label),
          editionSlug: slug,
          label: match.label,
          roundId: match.roundId,
          mappoolId: match.mappoolId ?? null,
          position: match.position,
          scheduledAt: match.scheduledAt ? new Date(match.scheduledAt) : null,
          timeZone: edition.edition.timeZone,
          homeTeamId: "teamId" in home ? home.teamId : null,
          awayTeamId: "teamId" in away ? away.teamId : null,
          homeSourceId: "match" in home ? ids.get(home.match) : null,
          homeSourceOutcome: "match" in home ? home.outcome : null,
          awaySourceId: "match" in away ? ids.get(away.match) : null,
          awaySourceOutcome: "match" in away ? away.outcome : null,
          groupSeeds:
            "teamId" in home && "teamId" in away
              ? { home: seed(home), away: seed(away) }
              : null,
        };
      }),
    )
    .returning();
  await tx.insert(resultAuditEvents).values(
    created.map((after) => ({
      fixtureId: after.id,
      actorId: actor.osuId,
      action: "fixture_create",
      detail: {
        entity: { type: "fixture", id: after.id },
        before: null,
        after,
        refereeIds: [],
      },
    })),
  );
}

export async function resolveKnockoutSeeds(
  tx: Tx,
  actor: User,
  slug: string,
  knockoutStageId: string,
) {
  const candidates = (
    await tx
      .select({ fixture: fixtures })
      .from(fixtures)
      .innerJoin(tournamentRounds, eq(tournamentRounds.id, fixtures.roundId))
      .innerJoin(
        tournamentStages,
        eq(tournamentStages.id, tournamentRounds.stageId),
      )
      .where(
        and(
          eq(fixtures.editionSlug, slug),
          eq(tournamentStages.id, knockoutStageId),
          eq(tournamentStages.kind, "knockout"),
        ),
      )
  )
    .map(({ fixture }) => fixture)
    .filter(
      (f) =>
        f.groupSeeds &&
        f.status === "scheduled" &&
        !f.homeTeamId &&
        !f.awayTeamId &&
        !f.homeSourceId &&
        !f.awaySourceId,
    );
  if (!candidates.length) return;
  const sourceId = candidates[0].groupSeeds!.home.stageId;
  const { configuration } = await publishedGroups(tx, slug, sourceId);
  const ranks = await finalRanks(tx, slug, sourceId, configuration);
  const team = (seed: GroupSeed) =>
    seed.stageId === sourceId
      ? ranks.get(seed.groupKey)?.get(seed.rank)
      : undefined;
  for (const before of candidates) {
    const homeTeamId = team(before.groupSeeds!.home);
    const awayTeamId = team(before.groupSeeds!.away);
    if (!homeTeamId || !awayTeamId || homeTeamId === awayTeamId)
      throw new HttpError(
        409,
        "Publish all group results and resolve tied qualifying ranks first.",
      );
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
      actorId: actor.osuId,
      action: "fixture_amend",
      detail: { entity: { type: "fixture", id: before.id }, before, after },
    });
  }
}

function checkScheduleZone(saved: string, timeZone: string) {
  if (saved !== timeZone)
    throw new HttpError(409, "The knockout plan changed. Preview it again.");
}

// fixtureCommand holds the edition lock. Validate the entire proposed graph
// before updating any row, including the sources left at their saved times.
export async function scheduleKnockout(
  tx: Tx,
  actor: User,
  slug: string,
  input: Command<"schedule_knockout">,
) {
  const edition = await readTournament(slug, tx);
  if (!edition) throw new HttpError(404, "Tournament not found.");
  const playoffs = seasonSettings(edition.edition).playoffs;
  const format = playoffFormat(slug, playoffs);
  if (!format) throw new HttpError(400, "Choose a configured playoff draw.");
  checkScheduleZone(edition.edition.timeZone, input.timeZone);
  const rows = await tx
    .select({
      fixture: fixtures,
      kind: tournamentStages.kind,
      result: matchResults.fixtureId,
      approved: fixtureHasApprovedResult,
      hasPlay: sql<boolean>`exists (
        select 1 from ${refereeEvents} where ${refereeEvents.fixtureId} = ${fixtures.id}
        and ${refereeEvents.payload}->>'type' not in ('settings_saved','policy_configured','dependencies_reconfirmed')
      )`,
    })
    .from(fixtures)
    .innerJoin(tournamentRounds, eq(tournamentRounds.id, fixtures.roundId))
    .innerJoin(
      tournamentStages,
      eq(tournamentStages.id, tournamentRounds.stageId),
    )
    .leftJoin(matchResults, eq(matchResults.fixtureId, fixtures.id))
    .where(eq(fixtures.editionSlug, slug))
    .for("update", { of: fixtures });
  const now = Date.now();
  const changed = new Map<string, Date>();
  for (const { fixtureId, expectedVersion, scheduledAt } of input.targets) {
    const row = rows.find(
      (r) => r.fixture.id === fixtureId && r.kind === "knockout",
    );
    if (!row || row.fixture.version !== expectedVersion)
      throw new HttpError(409, "Fixture changed. Refresh before continuing.");
    if (
      row.result ||
      row.hasPlay ||
      fixtureStatusAt(row.fixture, now, row.approved) !== "scheduled"
    )
      throw new HttpError(
        409,
        "Only upcoming matches without results can be scheduled.",
      );
    if (row.fixture.scheduledAt?.getTime() !== Date.parse(scheduledAt))
      changed.set(fixtureId, new Date(scheduledAt));
  }
  const proposed = rows
    .filter((r) => r.kind === "knockout")
    .map(({ fixture }) => ({
      ...fixture,
      scheduledAt: changed.get(fixture.id) ?? fixture.scheduledAt,
    }));
  for (const f of proposed)
    if (changed.has(f.id)) validatePlayoffFixture(format, proposed, f);
  validatePlayoffCalendar(
    format,
    new Map(
      proposed.flatMap((f) =>
        f.status !== "cancelled" && f.scheduledAt
          ? [[f.label, f.scheduledAt.toISOString()] as const]
          : [],
      ),
    ),
    rows.flatMap(({ kind, fixture: f }) =>
      kind !== "knockout" && f.status !== "cancelled" && f.scheduledAt
        ? [f.scheduledAt]
        : [],
    ),
    new Set(proposed.filter((f) => changed.has(f.id)).map((f) => f.label)),
  );
  for (const { fixture: before } of rows) {
    const scheduledAt = changed.get(before.id);
    if (!scheduledAt) continue;
    const notice = await prepareFixtureChange(tx, before, {
      scheduledAt,
      status: before.status,
    });
    const [after] = await tx
      .update(fixtures)
      .set({ scheduledAt, updatedAt: new Date(), version: before.version + 1 })
      .where(eq(fixtures.id, before.id))
      .returning();
    if (notice) await queueFixtureChange(tx, after, notice);
    await tx.insert(resultAuditEvents).values({
      fixtureId: before.id,
      actorId: actor.osuId,
      action: "fixture_amend",
      detail: { entity: { type: "fixture", id: before.id }, before, after },
    });
  }
}
