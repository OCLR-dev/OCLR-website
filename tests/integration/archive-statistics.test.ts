import { verifyArchiveRelations } from "../../src/lib/archive-relation-maintenance";
import {
  beforeAll,
  beforeEach,
  afterAll,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import {
  users,
  staffRoles,
  editionEvents,
  historicalStatistics,
} from "../../src/db/schema";
import { tournamentCommand } from "../../src/lib/tournaments";
import {
  readTournament,
  tournamentLinks,
} from "../../src/lib/tournament-reads";
import { seedEditions } from "../fixtures/editions";
import { edition } from "../fixtures/edition";
import { assertTestDatabase } from "../database";
import {
  statisticsArchive,
  statisticsSource,
} from "../fixtures/archive-statistics";
import { extendedRead } from "../../src/lib/extended-read";
import { fetchMatchSource } from "../../src/lib/osu-matches";
import { statisticsArchiveKey } from "../../src/lib/archive-statistics-key";
import { statisticsCommand } from "../../src/lib/archive-statistics";
import {
  statisticsWorkspace,
  publicArchiveStatistics,
} from "../../src/lib/archive-statistics-reads";
import { POST as statisticsRoute } from "../../src/app/api/admin/tournaments/[edition]/statistics/route";
import { changeHistoricalStatisticsWrite } from "../../src/lib/results-publication-write-contracts";
import { extendedSchemas } from "../../src/lib/extended-read-resources";
import { readApiRoute } from "../../src/lib/read-api";
import { archiveSeasonSeries } from "../../src/lib/season-series-source";
import { rateSeasonSeries } from "../../src/lib/season-series-model";
vi.mock("@/data/beatmap-max-combos.json", () => ({
  default: { combos: { "10001": 1000, "10002": 1000 } },
}));
const origin = "https://oclr.example.test";
vi.mock("../../src/lib/auth/user", async (original) => ({
  ...(await original<typeof import("../../src/lib/auth/user")>()),
  requireUser: async () => admin,
}));
vi.mock("../../src/lib/osu-matches", async (original) => ({
  ...(await original<typeof import("../../src/lib/osu-matches")>()),
  fetchMatchSource: vi.fn(),
}));
const url = process.env.TEST_DATABASE_URL;
const admin = { osuId: 391001, username: "Statistics Admin" };
const referee = { osuId: 391002, username: "Statistics Referee" };
const other = { osuId: 391003, username: "Other edition Admin" };
const imported = { action: "import", mpId: 999177, expectedVersion: 0 };
const reviewed = {
  action: "review",
  mpId: 999177,
  expectedVersion: 1,
  poolId: "final",
  included: [1, 2],
};
const publish = {
  action: "publish",
  fixtureId: "one",
  expectedVersions: { "999177": 2 },
  confirmed: true,
};
describe.skipIf(!url)("historical statistics transactions", () => {
  const substitute = {
    action: "add-archive-substitute",
    expectedRevision: 0,
    confirmed: true,
    preserveStatistics: true,
    osuId: 91991,
    username: "Synthetic substitute",
    teamId: "alpha",
    source: "TEAM!L42",
    confirmationSource: "Synthetic organizer confirmation",
  };
  async function finalTierArchive() {
    await seedEditions([
      {
        ...edition,
        slug: "s7",
        status: "completed",
        registration: null,
        published: true,
        archive: {
          ...structuredClone(statisticsArchive),
          formatVersion: 2,
          draftMode: "final-tiers",
          picks: [],
        },
      },
    ]);
  }
  beforeAll(() => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("APP_URL", origin);
    vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
  });
  beforeEach(async () => {
    vi.mocked(fetchMatchSource)
      .mockReset()
      .mockResolvedValue(statisticsSource());
    await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
    await db().insert(users).values([admin, referee, other]);
    await seedEditions([
      {
        ...edition,
        slug: "s7",
        name: "Synthetic S7 statistics",
        status: "completed",
        registration: null,
        published: true,
        archive: structuredClone(statisticsArchive),
      },
      { ...edition, slug: "s8" },
    ]);
    await db()
      .insert(staffRoles)
      .values([
        {
          userId: referee.osuId,
          role: "referee",
          editionSlug: "s7",
          grantedBy: admin.osuId,
        },
        {
          userId: other.osuId,
          role: "admin",
          editionSlug: "s8",
          grantedBy: admin.osuId,
        },
      ]);
  });
  afterAll(async () => {
    await closeDb();
    vi.unstubAllEnvs();
  });
  it("appends an MP on a public archive and retains other releases until the new fixture is reviewed", async () => {
    const archive = structuredClone(statisticsArchive);
    archive.matches.push({ ...archive.matches[0], id: "two", mpUrls: [] });
    await seedEditions([
      {
        ...edition,
        slug: "s7",
        status: "completed",
        registration: null,
        published: true,
        archive,
      },
    ]);
    for (const command of [imported, reviewed, publish])
      await statisticsCommand(admin, "s7", command);
    const before = await publicArchiveStatistics("s7", "one");
    const [saved] = await db().select().from(historicalStatistics);
    const append = {
      action: "append-archive-mp",
      expectedRevision: 0,
      confirmed: true,
      fixtureId: "two",
      match: "https://osu.ppy.sh/mp/999178",
    };
    for (const actor of [other, referee])
      await expect(
        tournamentCommand(actor, "s7", append),
      ).rejects.toMatchObject({ status: 403 });
    for (const override of [
      { fixtureId: "one" },
      { fixtureId: "missing" },
      { match: "https://osu.ppy.sh/mp/999177" },
      { expectedRevision: 1 },
    ])
      await expect(
        tournamentCommand(admin, "s7", { ...append, ...override }),
      ).rejects.toMatchObject({ status: 409 });
    await expect(
      tournamentCommand(admin, "s7", {
        ...append,
        match: "https://example.com/mp/999178",
      }),
    ).rejects.toMatchObject({ status: 400 });

    await tournamentCommand(admin, "s7", append);
    await tournamentCommand(admin, "s7", {
      ...append,
      expectedRevision: 1,
      match: "999178",
    });
    const config = (await readTournament("s7"))!;
    expect(config.revision).toBe(1);
    expect(config.edition.published).toBe(true);
    expect(config.edition.archive?.matches[1]).toEqual({
      ...archive.matches[1],
      mpUrls: ["https://osu.ppy.sh/community/matches/999178"],
    });
    const after = await publicArchiveStatistics("s7", "one");
    expect(after.plays).toEqual(before.plays);
    expect(after.archiveKey).not.toBe(before.archiveKey);
    const [changed] = await db().select().from(historicalStatistics);
    expect(changed).toMatchObject({
      draft: { ...saved.draft, archiveKey: after.archiveKey },
      published: { ...saved.published, archiveKey: after.archiveKey },
      publishedAt: saved.publishedAt,
      version: saved.version + 1,
    });
    expect((await publicArchiveStatistics("s7", "two")).plays).toEqual([]);
    expect(fetchMatchSource).toHaveBeenCalledTimes(1);
    const source = statisticsSource();
    source.match.id = 999178;
    source.games.forEach((game) => {
      game.id += 10;
    });
    vi.mocked(fetchMatchSource).mockResolvedValue(source);
    await statisticsCommand(referee, "s7", { ...imported, mpId: 999178 });
    await statisticsCommand(referee, "s7", {
      ...reviewed,
      mpId: 999178,
      included: [11, 12],
    });
    expect((await publicArchiveStatistics("s7", "two")).plays).toEqual([]);
    await statisticsCommand(admin, "s7", {
      ...publish,
      fixtureId: "two",
      expectedVersions: { "999178": 2 },
    });
    expect((await publicArchiveStatistics("s7", "two")).plays.length).toBe(
      before.plays.length,
    );
    expect((await publicArchiveStatistics("s7", "one")).plays).toEqual(
      before.plays,
    );
  });

  it("never revives a stale snapshot when an old MP link is restored", async () => {
    for (const command of [imported, reviewed, publish])
      await statisticsCommand(admin, "s7", command);
    const [saved] = await db().select().from(historicalStatistics);
    const archive = structuredClone(statisticsArchive);
    archive.matches[0].mpUrls.push(
      "https://osu.ppy.sh/community/matches/999178",
    );
    const historicalKey = statisticsArchiveKey(archive);
    await db()
      .update(historicalStatistics)
      .set({
        draft: { ...saved.draft, archiveKey: historicalKey },
        published: { ...saved.published!, archiveKey: historicalKey },
      });
    const append = {
      action: "append-archive-mp",
      fixtureId: "one",
      match: "999178",
      expectedRevision: 0,
      confirmed: true,
    };
    await expect(tournamentCommand(admin, "s7", append)).rejects.toMatchObject({
      status: 409,
    });
    expect((await readTournament("s7"))?.revision).toBe(0);
    await tournamentCommand(admin, "s7", { ...append, match: "999179" });
    const [unchanged] = await db().select().from(historicalStatistics);
    expect(unchanged.version).toBe(saved.version);
    expect(unchanged.draft.archiveKey).toBe(historicalKey);
    expect(unchanged.published?.archiveKey).toBe(historicalKey);
    expect((await publicArchiveStatistics("s7")).plays).toEqual([]);
  });

  it("rates the same published S8 release from the database and the public statistics endpoint", async () => {
    await seedEditions([
      {
        ...edition,
        slug: "s8",
        status: "completed",
        registration: null,
        archive: { ...structuredClone(statisticsArchive), editionSlug: "s8" },
      },
    ]);
    for (const command of [imported, reviewed, publish])
      await statisticsCommand(admin, "s8", command);
    const local = rateSeasonSeries(
      archiveSeasonSeries(await publicArchiveStatistics("s8")),
    );
    const wire = await readApiRoute(
      new Request(origin + "/api/v1/tournaments/s8/statistics"),
    );
    expect(wire.status).toBe(200);
    const remote = rateSeasonSeries(
      archiveSeasonSeries((await wire.json()).data),
    );
    expect(remote).toEqual(local);
    expect(local).toMatchObject({ gameCount: 2, scoreCount: 8 });
    expect(local.players.length).toBeGreaterThan(0);
  });
  it("recalculates published EZ statistics from unchanged MP snapshots after an audited settings save", async () => {
    const source = statisticsSource();
    source.games[0].scores[0].mods = ["EZ"];
    vi.mocked(fetchMatchSource).mockResolvedValue(source);
    await statisticsCommand(referee, "s7", imported);
    await statisticsCommand(referee, "s7", reviewed);
    await statisticsCommand(admin, "s7", publish);
    expect(await verifyArchiveRelations(db(), "s7")).toMatchObject({
      documents: 3,
    });
    const before = await publicArchiveStatistics("s7", "one");
    const storedBefore = await db().select().from(historicalStatistics);
    const current = (await readTournament("s7"))!;
    const e = current.edition;
    await tournamentCommand(admin, "s7", {
      action: "general",
      expectedRevision: current.revision,
      confirmed: true,
      name: e.name,
      season: e.season,
      summary: e.summary,
      status: e.status,
      timeZone: e.timeZone,
      branding: e.branding,
      // MRA v4 already uses 1.5 when the edition has no saved multiplier.
      ezScoreMultiplier: 2,
    });
    const after = await publicArchiveStatistics("s7", "one");
    const original = before.plays.find((p) => p.mods.includes("EZ"))!;
    const changed = after.plays.find(
      (p) => p.gameId === original.gameId && p.osuId === original.osuId,
    )!;
    expect(changed).toMatchObject({
      rawScore: original.score,
      score: original.score * 2,
      scoreMultiplier: 2,
    });
    expect(after.ezScoreMultiplier).toBe(2);
    expect(after.archiveKey).toBe(before.archiveKey);
    expect(after.fixtures).toEqual(before.fixtures);
    expect((await publicArchiveStatistics("s7", "one")).plays).toEqual(
      after.plays,
    );
    expect(await db().select().from(historicalStatistics)).toEqual(
      storedBefore,
    );
    expect(after.matchDetails[0].details.games[0].effectiveTotals).toEqual(
      before.matchDetails[0].details.games[0].effectiveTotals,
    );
    expect(after.matchDetails[0].details.rating?.fingerprint).not.toBe(
      before.matchDetails[0].details.rating?.fingerprint,
    );
    const playerRating = (report: typeof before) =>
      report.matchDetails[0].details.rating!.players.find(
        (p) => p.userId === original.osuId,
      )!;
    expect(playerRating(after).mra).toBeGreaterThan(playerRating(before).mra);
  });

  it.each(["s1", "s2", "s3", "s4", "s5", "s6"])(
    "%s keeps review, release, scope and saved remote reads consistent",
    async (slug) => {
      const archive = structuredClone(statisticsArchive);
      archive.editionSlug = slug;
      archive.matches.push({
        ...archive.matches[0],
        id: "missing",
        mpUrls: [],
      });
      const configuration = {
        ...edition,
        slug,
        status: "completed",
        registration: null,
        published: true,
        archive,
      };
      await seedEditions([configuration]);
      await db().insert(staffRoles).values({
        userId: referee.osuId,
        role: "referee",
        editionSlug: slug,
        grantedBy: admin.osuId,
      });
      expect(
        tournamentLinks([{ role: "referee", editionSlug: slug }], slug),
      ).toContainEqual(
        expect.objectContaining({
          href: `/admin/tournaments/${slug}/statistics`,
        }),
      );
      expect(
        tournamentLinks([{ role: "referee", editionSlug: "s8" }], slug).some(
          (link) => link.href.endsWith("/statistics"),
        ),
      ).toBe(false);
      await expect(statisticsWorkspace(other, slug)).rejects.toMatchObject({
        status: 403,
      });
      await expect(
        statisticsCommand(other, slug, imported),
      ).rejects.toMatchObject({ status: 403 });
      expect((await publicArchiveStatistics(slug)).fixtures).toHaveLength(2);
      expect(fetchMatchSource).not.toHaveBeenCalled();
      await statisticsCommand(referee, slug, imported);
      await statisticsCommand(referee, slug, reviewed);
      expect((await publicArchiveStatistics(slug)).plays).toEqual([]);
      expect(
        (await publicArchiveStatistics(slug)).poolFixtures?.every(
          (f) => f.maps === null && f.picks === null,
        ),
      ).toBe(true);
      await expect(
        statisticsCommand(referee, slug, publish),
      ).rejects.toMatchObject({ status: 403 });
      const post = (input: unknown) =>
        statisticsRoute(
          new Request(
            origin +
              changeHistoricalStatisticsWrite.path.replace("{edition}", slug),
            {
              method: "POST",
              headers: { origin, "content-type": "application/json" },
              body: JSON.stringify(input),
            },
          ),
          { params: Promise.resolve({ edition: slug }) },
        );
      const stale = await post({ ...reviewed, expectedVersion: 0 });
      expect(stale.status).toBe(409);
      expect(await stale.json()).toEqual({
        error: "Statistics changed. Reload before retrying.",
      });
      const publication = await post(publish);
      expect(publication.status).toBe(200);
      const body = await publication.json();
      expect(
        extendedSchemas[
          changeHistoricalStatisticsWrite.response.readResource
        ].parse(body),
      ).toEqual(body);
      expect(body.summaries[0].publishedAt).toBeTruthy();
      const released = await publicArchiveStatistics(slug, "one");
      expect(released.plays).toHaveLength(8);
      expect(released.poolFixtures).toHaveLength(1);
      expect(released.poolFixtures![0].maps).toHaveLength(2);
      expect(released.poolFixtures![0].picks).toHaveLength(2);
      expect(released.matchDetails).toHaveLength(1);
      const coverage = await publicArchiveStatistics(slug);
      expect(coverage.fixtures.map((f) => f.covered)).toEqual([true, false]);
      const calls = vi.mocked(fetchMatchSource).mock.calls.length;
      expect(
        await extendedRead(
          "publicArchiveStatistics",
          { edition: slug },
          new URLSearchParams({ fixtureId: "one" }),
          null,
        ),
      ).toEqual(released);
      expect(
        await extendedRead(
          "statisticsWorkspace",
          { edition: slug },
          new URLSearchParams({ fixtureId: "one" }),
          {
            kind: "developer-read",
            subject: referee,
            scopes: ["tournaments:read"],
            expiresAt: new Date(Date.now() + 60000).toISOString(),
          },
        ),
      ).toEqual(await statisticsWorkspace(referee, slug, "one"));
      expect(fetchMatchSource).toHaveBeenCalledTimes(calls);
      expect((await readTournament(slug))!.edition.archive).toEqual(archive);
      const events = await db().select().from(editionEvents);
      expect(events.map((e) => e.kind)).toEqual(
        expect.arrayContaining([
          "statistics_import",
          "statistics_review",
          "statistics_publish",
        ]),
      );
      await seedEditions([{ ...configuration, published: false }]);
      await expect(publicArchiveStatistics(slug)).rejects.toMatchObject({
        status: 404,
      });
      expect((await statisticsWorkspace(referee, slug)).summaries).toHaveLength(
        1,
      );
    },
  );
  it("adds a confirmed substitute atomically while preserving reviewed releases and stale drafts", async () => {
    await finalTierArchive();
    await statisticsCommand(referee, "s7", imported);
    await statisticsCommand(referee, "s7", reviewed);
    await statisticsCommand(admin, "s7", publish);
    const before = await publicArchiveStatistics("s7", "one");
    const [row] = await db().select().from(historicalStatistics);
    // An unrelated stale draft must not be blessed by the roster confirmation.
    await db()
      .update(historicalStatistics)
      .set({ draft: { ...row.draft, archiveKey: "b".repeat(64) } });
    await expect(
      tournamentCommand(other, "s7", substitute),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      tournamentCommand(referee, "s7", substitute),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      tournamentCommand(admin, "s7", { ...substitute, osuId: 91001 }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      tournamentCommand(admin, "s7", { ...substitute, tier: 4 }),
    ).rejects.toMatchObject({ status: 400 });
    await tournamentCommand(admin, "s7", substitute);
    const after = await publicArchiveStatistics("s7", "one");
    expect(after.plays).toEqual(before.plays);
    expect(after.fixtures).toEqual(before.fixtures);
    const [saved] = await db().select().from(historicalStatistics);
    expect(saved.publishedAt).toEqual(row.publishedAt);
    expect(saved.published).toEqual({
      ...row.published!,
      archiveKey: after.archiveKey,
    });
    expect(saved.draft).toEqual({
      ...row.draft,
      archiveKey: "b".repeat(64),
    });
    expect(saved.version).toBe(row.version + 1);
    expect((await statisticsWorkspace(admin, "s7")).summaries[0].stale).toBe(
      true,
    );
    const archive = (await readTournament("s7"))!.edition.archive!;
    expect(archive.players.at(-1)).toEqual({
      osuId: 91991,
      username: substitute.username,
      teamId: "alpha",
      role: "player",
      tier: null,
      source: substitute.source,
    });
    expect(archive.matches).toEqual(statisticsArchive.matches);
    expect(archive.sourceFacts!.at(-1)?.source).toBe(
      substitute.confirmationSource,
    );
    expect(await db().select().from(users)).toHaveLength(3);
    const events = await db().select().from(editionEvents);
    expect(
      events.some((e) => e.kind === "statistics_roster_revalidation"),
    ).toBe(true);
    expect(
      events.some((e) => e.kind === "tournament_add-archive-substitute"),
    ).toBe(true);
    await expect(
      tournamentCommand(admin, "s7", substitute),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      statisticsCommand(admin, "s7", { ...publish }),
    ).rejects.toMatchObject({ status: 409 });
  });
  it("rolls back roster, statistics, revision and audit when confirmation invalidates a published exclusion", async () => {
    await finalTierArchive();
    const source = statisticsSource();
    source.games[0].scores.push({
      ...structuredClone(source.games[0].scores[0]),
      osuId: 91991,
      total: 10,
    });
    vi.mocked(fetchMatchSource).mockResolvedValue(source);
    await statisticsCommand(admin, "s7", imported);
    await statisticsCommand(admin, "s7", {
      ...reviewed,
      excludedScores: [{ gameId: 1, osuId: 91991, reason: "non-participant" }],
    });
    await statisticsCommand(admin, "s7", publish);
    const before = await readTournament("s7");
    const rows = await db().select().from(historicalStatistics);
    const events = await db().select().from(editionEvents);
    await expect(
      tournamentCommand(admin, "s7", substitute),
    ).rejects.toMatchObject({ status: 409 });
    expect(await readTournament("s7")).toEqual(before);
    expect(await db().select().from(historicalStatistics)).toEqual(rows);
    expect(await db().select().from(editionEvents)).toEqual(events);
    expect((await publicArchiveStatistics("s7", "one")).plays).toHaveLength(8);
  });
  it("serializes substitute confirmations and does not approve newly attributable games", async () => {
    await finalTierArchive();
    const source = statisticsSource();
    source.games[1].scores[0].osuId = 91991;
    vi.mocked(fetchMatchSource).mockResolvedValue(source);
    await statisticsCommand(admin, "s7", imported);
    await statisticsCommand(admin, "s7", { ...reviewed, included: [1] });
    const results = await Promise.allSettled([
      tournamentCommand(admin, "s7", substitute),
      tournamentCommand(admin, "s7", {
        ...substitute,
        osuId: 91992,
        username: "Other synthetic substitute",
      }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const [row] = await db().select().from(historicalStatistics);
    expect(row.draft).toMatchObject({ included: [1] });
    expect(row.published).toBeNull();
    expect((await publicArchiveStatistics("s7", "one")).plays).toEqual([]);
    expect((await readTournament("s7"))!.revision).toBe(1);
  });
  it("requires a versioned review to exclude a zero-score occupant and publishes only retained scores", async () => {
    const source = statisticsSource();
    source.games[0].scores.push({
      ...structuredClone(source.games[0].scores[0]),
      osuId: 999999,
      total: 0,
      accuracy: 0,
      combo: 0,
      passed: false,
      hitCounts: { great: null, ok: null, meh: null, miss: 100 },
    });
    vi.mocked(fetchMatchSource).mockResolvedValue(source);
    await statisticsCommand(referee, "s7", imported);
    await expect(
      statisticsCommand(referee, "s7", reviewed),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      statisticsCommand(referee, "s7", {
        ...reviewed,
        excludedScores: [{ gameId: 1, osuId: 91001 }],
      }),
    ).rejects.toMatchObject({ status: 400 });
    await statisticsCommand(referee, "s7", {
      ...reviewed,
      excludedScores: [{ gameId: 1, osuId: 999999 }],
    });
    const workspace = await statisticsWorkspace(admin, "s7", "one");
    expect(workspace.reviews[0].games[0].game.scores).toHaveLength(5);
    expect(workspace.reviews[0].excludedScores).toEqual([
      { gameId: 1, osuId: 999999 },
    ]);
    expect((await publicArchiveStatistics("s7", "one")).plays).toEqual([]);
    await statisticsCommand(admin, "s7", publish);
    const publicData = await publicArchiveStatistics("s7", "one");
    expect(publicData.plays).toHaveLength(8);
    expect(publicData.matchDetails[0].details.games).toHaveLength(4);
    expect(publicData.matchDetails[0].details.rating?.gameCount).toBe(2);
    expect(publicData.matchDetails[0].details.rating?.issues).toEqual([]);
    expect(JSON.stringify(publicData.matchDetails)).not.toContain("999999");
    expect(publicData.plays.some((p) => p.osuId === 999999)).toBe(false);
  });
  it("reserves exceptional reviews for Admin and retains audited immutable source facts", async () => {
    const source = statisticsSource();
    source.games[0].scores[0].team = "red";
    source.games[0].scores.push({
      ...structuredClone(source.games[0].scores[0]),
      osuId: 91005,
      total: 3,
    });
    source.games[1].scores[2].total = 999;
    vi.mocked(fetchMatchSource).mockResolvedValue(source);
    await statisticsCommand(referee, "s7", imported);
    const exceptions = {
      ...reviewed,
      rosterTeamGames: [1],
      technicalAdjudication: true,
      excludedScores: [{ gameId: 1, osuId: 91005, reason: "non-participant" }],
    };
    await expect(
      statisticsCommand(referee, "s7", exceptions),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      statisticsCommand(admin, "s7", { ...exceptions, rosterTeamGames: [999] }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      statisticsCommand(admin, "s7", {
        ...exceptions,
        excludedScores: [
          { gameId: 1, osuId: 91001, reason: "non-participant" },
        ],
      }),
    ).rejects.toMatchObject({ status: 400 });
    await statisticsCommand(admin, "s7", exceptions);
    expect(
      (await statisticsWorkspace(admin, "s7", "one")).reviews[0].games[0].game
        .scores,
    ).toHaveLength(5);
    expect((await publicArchiveStatistics("s7", "one")).plays).toEqual([]);
    await statisticsCommand(admin, "s7", publish);
    const publicData = await publicArchiveStatistics("s7", "one");
    expect(publicData.plays).toHaveLength(8);
    expect(publicData.fixtures[0]).toMatchObject({
      technicalAdjudication: true,
      score: [2, 0],
    });
    expect(publicData.plays.some((p) => p.osuId === 91005)).toBe(false);
    const event = (await db().select().from(editionEvents)).find(
      (e) => e.kind === "statistics_review",
    );
    expect(event?.detail).toMatchObject({
      technicalAdjudication: true,
      rosterTeamGames: [1],
      excludedScores: exceptions.excludedScores,
    });
  });
  it("requires Admin to reapprove a resolved coach's nonzero lobby exclusion", async () => {
    const archive = structuredClone(statisticsArchive);
    archive.players.push({
      ...archive.players[0],
      osuId: 91991,
      username: "Synthetic resolved coach",
      role: "coach",
      tier: null,
    });
    await seedEditions([
      {
        ...edition,
        slug: "s7",
        status: "completed",
        registration: null,
        published: true,
        archive,
      },
    ]);
    const source = statisticsSource();
    source.games[0].scores.push({
      ...structuredClone(source.games[0].scores[0]),
      osuId: 91991,
      total: 3,
    });
    vi.mocked(fetchMatchSource).mockResolvedValue(source);
    await statisticsCommand(referee, "s7", imported);
    const decision = {
      ...reviewed,
      excludedScores: [{ gameId: 1, osuId: 91991, reason: "non-participant" }],
    };
    await expect(
      statisticsCommand(referee, "s7", decision),
    ).rejects.toMatchObject({ status: 403 });
    await statisticsCommand(admin, "s7", decision);
    await statisticsCommand(admin, "s7", publish);
    const publicData = await publicArchiveStatistics("s7", "one");
    expect(publicData.plays).toHaveLength(8);
    expect(publicData.plays.some((p) => p.osuId === 91991)).toBe(false);
    const saved = await statisticsWorkspace(admin, "s7", "one");
    expect(saved.reviews[0].games[0].game.scores.at(-1)?.total).toBe(3);
    expect(saved.reviews[0].excludedScores).toEqual(decision.excludedScores);
    expect(saved.summaries[0].publishedAt).toBeTruthy();
  });
  it("persists structured decisions with server-owned provenance, audited versions and private evidence", async () => {
    await statisticsCommand(referee, "s7", imported);
    const structured = {
      ...reviewed,
      adjudication: {
        kind: "technical",
        note: "Synthetic approved exception",
        evidenceUrl: "https://example.com/decision",
      },
      excludedGames: [
        { gameId: 3, reason: "warmup" },
        { gameId: 4, reason: "superseded-replay" },
      ],
      evidenceUrl: "https://example.com/review",
    };
    await expect(
      statisticsCommand(referee, "s7", structured),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      statisticsCommand(other, "s7", structured),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      statisticsCommand(admin, "s7", {
        ...structured,
        reviewedBy: referee.osuId,
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      statisticsCommand(admin, "s7", {
        ...structured,
        technicalAdjudication: false,
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      statisticsCommand(admin, "s7", {
        ...structured,
        excludedGames: [{ gameId: 1, reason: "warmup" }],
      }),
    ).rejects.toMatchObject({ status: 400 });
    const before = Date.now();
    await statisticsCommand(admin, "s7", structured);
    const row = (await db().select().from(historicalStatistics))[0];
    expect(row.version).toBe(2);
    expect(row.draft).not.toHaveProperty("technicalAdjudication");
    expect(row.draft).toMatchObject({
      adjudication: structured.adjudication,
      excludedGames: structured.excludedGames,
      reviewedBy: admin.osuId,
      evidenceUrl: structured.evidenceUrl,
    });
    expect(Date.parse(row.draft.reviewedAt!)).toBeGreaterThanOrEqual(before);
    expect(row.draft.source).toEqual(statisticsSource());
    await expect(
      statisticsCommand(admin, "s7", structured),
    ).rejects.toMatchObject({ status: 409 });
    await statisticsCommand(admin, "s7", publish);
    const published = await publicArchiveStatistics("s7", "one");
    expect(
      published.matchDetails[0].details.games.find((g) => g.gameId === 3)
        ?.excludedReason,
    ).toBe("warmup");
    expect(published.matchDetails[0].details.technicalAdjudication).toBe(true);
    expect(JSON.stringify(published)).not.toContain("example.com/review");
    expect(JSON.stringify(published)).not.toContain("reviewedBy");
    // An old UI resave preserves richer evidence and reasons rather than erasing them.
    await statisticsCommand(admin, "s7", {
      ...reviewed,
      expectedVersion: 3,
      technicalAdjudication: true,
    });
    const refreshed = await statisticsWorkspace(admin, "s7", "one");
    expect(refreshed.summaries[0].changes).toBe(true);
    const saved = refreshed.reviews[0];
    expect(saved.adjudication).toEqual(structured.adjudication);
    expect(saved.excludedGames).toEqual(structured.excludedGames);
    const audit = (await db().select().from(editionEvents)).find(
      (e) => e.kind === "statistics_review",
    );
    expect(audit?.detail).toMatchObject({
      adjudication: structured.adjudication,
      excludedGames: structured.excludedGames,
      reviewedBy: admin.osuId,
    });
  });
  it("reads legacy published JSON without rewriting or fabricating review evidence", async () => {
    await statisticsCommand(referee, "s7", imported);
    await statisticsCommand(admin, "s7", {
      ...reviewed,
      technicalAdjudication: true,
    });
    await statisticsCommand(admin, "s7", publish);
    const row = (await db().select().from(historicalStatistics))[0];
    const legacy = { ...row.draft, technicalAdjudication: true };
    delete legacy.adjudication;
    delete legacy.excludedGames;
    delete legacy.reviewedBy;
    delete legacy.reviewedAt;
    await db()
      .update(historicalStatistics)
      .set({ draft: legacy, published: legacy });
    const workspace = (await statisticsWorkspace(admin, "s7", "one"))
      .reviews[0];
    expect(workspace.adjudication).toEqual({ kind: "technical" });
    expect(workspace.reviewedBy).toBeNull();
    expect(workspace.reviewedAt).toBeNull();
    expect(workspace.excludedGames?.every((g) => g.reason === "unknown")).toBe(
      true,
    );
    expect((await publicArchiveStatistics("s7", "one")).plays).toHaveLength(8);
    expect(
      (await db().select().from(historicalStatistics))[0].published,
    ).toEqual(legacy);
  });
  it("imports privately, publishes reviewed games atomically and preserves published data across draft edits", async () => {
    await statisticsCommand(referee, "s7", imported);
    expect((await publicArchiveStatistics("s7", "one")).plays).toEqual([]);
    await statisticsCommand(referee, "s7", reviewed);
    const workspaceBefore = await statisticsWorkspace(admin, "s7", "one");
    const publicBefore = await publicArchiveStatistics("s7", "one");
    await db().execute(sql`
      CREATE FUNCTION oclr_test_reject_statistics_publish_audit() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.kind = 'statistics_publish' THEN
          RAISE EXCEPTION 'Synthetic statistics publication audit failure';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER oclr_test_reject_statistics_publish_audit
        BEFORE INSERT ON edition_events FOR EACH ROW
        EXECUTE FUNCTION oclr_test_reject_statistics_publish_audit()
    `);
    try {
      await expect(statisticsCommand(admin, "s7", publish)).rejects.toThrow();
      expect(await statisticsWorkspace(admin, "s7", "one")).toEqual(
        workspaceBefore,
      );
      expect(await publicArchiveStatistics("s7", "one")).toEqual(publicBefore);
      expect(await db().select().from(editionEvents)).toHaveLength(2);
    } finally {
      await db().execute(sql`
        DROP TRIGGER oclr_test_reject_statistics_publish_audit ON edition_events;
        DROP FUNCTION oclr_test_reject_statistics_publish_audit()
      `);
    }
    await statisticsCommand(admin, "s7", publish);
    const publicData = await publicArchiveStatistics("s7", "one");
    expect(publicData.plays).toHaveLength(8);
    expect(publicData.mpCovered).toBe(1);
    expect(JSON.stringify(publicData)).not.toContain("providerFields");
    await statisticsCommand(referee, "s7", {
      ...reviewed,
      expectedVersion: 3,
      included: [],
    });
    expect((await publicArchiveStatistics("s7", "one")).plays).toHaveLength(8);
    expect((await publicArchiveStatistics("s7", "one")).matchDetails).toEqual(
      publicData.matchDetails,
    );
    expect((await publicArchiveStatistics("s7")).matchDetails).toEqual([]);
    expect(
      (await publicArchiveStatistics("s7", "another-fixture")).matchDetails,
    ).toEqual([]);
    await statisticsCommand(admin, "s7", {
      action: "withdraw",
      fixtureId: "one",
      expectedVersions: { "999177": 4 },
      confirmed: true,
    });
    expect((await publicArchiveStatistics("s7", "one")).plays).toEqual([]);
    expect(await db().select().from(editionEvents)).toHaveLength(5);
  });
  it("rates the same retained games across all approved rooms without counting technical points", async () => {
    const archive = structuredClone(statisticsArchive);
    archive.matches[0].mpUrls.push(
      "https://osu.ppy.sh/community/matches/999178",
    );
    archive.matches[0].score = [2, 1];
    await seedEditions([
      {
        ...edition,
        slug: "s7",
        name: "Synthetic multi-room",
        status: "completed",
        registration: null,
        published: true,
        archive,
      },
    ]);
    for (const index of [0, 1]) {
      const source = statisticsSource();
      source.match.id += index;
      source.games = source.games.filter((g) => g.id === index + 1);
      source.fingerprint = (index ? "b" : "a").repeat(64);
      vi.mocked(fetchMatchSource).mockResolvedValue(source);
      await statisticsCommand(admin, "s7", {
        ...imported,
        mpId: source.match.id,
      });
      await statisticsCommand(admin, "s7", {
        ...reviewed,
        mpId: source.match.id,
        included: [index + 1],
        technicalAdjudication: true,
      });
    }
    await statisticsCommand(admin, "s7", {
      ...publish,
      expectedVersions: { "999177": 2, "999178": 2 },
    });
    const events = (await db().select().from(editionEvents)).length;
    vi.mocked(fetchMatchSource).mockClear();
    const result = await publicArchiveStatistics("s7", "one");
    const detail = result.matchDetails[0].details;
    expect(detail.sources).toHaveLength(2);
    expect(detail.technicalAdjudication).toBe(true);
    expect(detail.rating).toMatchObject({
      gameCount: 2,
      scoreCount: 8,
      issues: [],
    });
    expect(detail.rating!.players.every((p) => p.appearances === 2)).toBe(true);
    expect(result.fixtures[0].score).toEqual([2, 1]);
    expect(fetchMatchSource).not.toHaveBeenCalled();
    expect(await db().select().from(editionEvents)).toHaveLength(events);
    await statisticsCommand(admin, "s7", {
      action: "withdraw",
      fixtureId: "one",
      expectedVersions: { "999177": 3, "999178": 3 },
      confirmed: true,
    });
    expect((await publicArchiveStatistics("s7", "one")).matchDetails).toEqual(
      [],
    );
  });
  it("enforces edition scope, source allowlists, review permissions and versions", async () => {
    await expect(
      statisticsCommand(other, "s7", imported),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      statisticsCommand(admin, "s7", { ...imported, mpId: 123 }),
    ).rejects.toMatchObject({ status: 400 });
    expect(fetchMatchSource).not.toHaveBeenCalled();
    await statisticsCommand(referee, "s7", imported);
    await expect(
      statisticsCommand(referee, "s7", publish),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      statisticsCommand(admin, "s7", { ...reviewed, expectedVersion: 0 }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      statisticsCommand(admin, "s7", { ...reviewed, included: [1, 1] }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      statisticsCommand(admin, "s7", { ...reviewed, included: [3] }),
    ).rejects.toMatchObject({ status: 400 });
  });
  it("retains reviewed repeated maps, refuses incomplete sources and survives provider failure", async () => {
    await statisticsCommand(admin, "s7", imported);
    await statisticsCommand(admin, "s7", { ...reviewed, included: [1, 4] });
    await statisticsCommand(admin, "s7", publish);
    expect(
      (await publicArchiveStatistics("s7", "one")).matchDetails[0].details.games
        .filter((g) => g.included)
        .map((g) => g.gameId),
    ).toEqual([1, 4]);
    vi.mocked(fetchMatchSource).mockRejectedValue(
      new Error("Provider unavailable"),
    );
    await expect(
      statisticsCommand(admin, "s7", { ...imported, expectedVersion: 3 }),
    ).rejects.toThrow("Provider unavailable");
    expect(
      (await statisticsWorkspace(admin, "s7", "one")).reviews[0].games.filter(
        (g) => g.included,
      ),
    ).toHaveLength(2);
    const incomplete = statisticsSource();
    incomplete.complete = false;
    incomplete.fingerprint = "b".repeat(64);
    vi.mocked(fetchMatchSource).mockResolvedValue(incomplete);
    await statisticsCommand(admin, "s7", { ...imported, expectedVersion: 3 });
    await statisticsCommand(admin, "s7", { ...reviewed, expectedVersion: 4 });
    await expect(
      statisticsCommand(admin, "s7", {
        ...publish,
        expectedVersions: { "999177": 5 },
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
  it("serializes concurrent review writes and performs no audit mutation on an identical refresh", async () => {
    await statisticsCommand(admin, "s7", imported);
    const results = await Promise.allSettled([
      statisticsCommand(admin, "s7", reviewed),
      statisticsCommand(admin, "s7", reviewed),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const count = (await db().select().from(editionEvents)).length;
    await statisticsCommand(admin, "s7", { ...imported, expectedVersion: 2 });
    expect((await statisticsWorkspace(admin, "s7")).summaries[0].version).toBe(
      2,
    );
    expect(await db().select().from(editionEvents)).toHaveLength(count);
  });
  it("hides unpublished editions and stale archive releases", async () => {
    await statisticsCommand(admin, "s7", imported);
    await statisticsCommand(admin, "s7", reviewed);
    await statisticsCommand(admin, "s7", publish);
    const changed = structuredClone(statisticsArchive);
    changed.matches[0].score = [3, 0];
    await seedEditions(
      [
        {
          ...edition,
          slug: "s7",
          status: "completed",
          registration: null,
          published: true,
          archive: changed,
        },
      ],
      true,
    );
    expect((await publicArchiveStatistics("s7", "one")).plays).toHaveLength(0);
    expect(
      (await publicArchiveStatistics("s7", "one")).matchDetails,
    ).toHaveLength(0);
    // Re-seed the edition as private: no public projection, even with stored statistics.
    await seedEditions([
      {
        ...edition,
        slug: "s7",
        status: "completed",
        registration: null,
        published: false,
        archive: statisticsArchive,
      },
    ]);
    await expect(publicArchiveStatistics("s7", "one")).rejects.toMatchObject({
      status: 404,
    });
  });
});
