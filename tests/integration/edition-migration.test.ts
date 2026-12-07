import { afterEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { assertTestDatabase } from "../database";
import { closeDb } from "../../src/db";
import { importLegacyEditions } from "../../scripts/import-editions";
import { edition } from "../fixtures/edition";
import { archiveQueryFixture } from "../fixtures/archive-query";
import {
  backfillArchiveRelations,
  verifyArchiveRelations,
} from "../../src/lib/archive-relation-maintenance";
import bootstrap from "../../drizzle/legacy-editions.json" with { type: "json" };
import s10Archive from "../../docs/imports/s10-archive.json" with { type: "json" };
const base = process.env.TEST_DATABASE_URL;

describe.skipIf(!base)("edition FM policy migration", () => {
  it("adopts a released FM policy ahead of competing drafts and keeps legacy pool rows", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(join(tmpdir(), "oclr-before-edition-fm-"));
      try {
        cpSync("drizzle", folder, { recursive: true });
        const path = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(path, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 152,
        );
        writeFileSync(path, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(`
          INSERT INTO edition_state (slug) VALUES ('fm-test-cup'), ('fm-test-empty');
          INSERT INTO tournament_stages (edition_slug, kind) VALUES ('fm-test-cup', 'group');
          INSERT INTO tournament_rounds (stage_id, edition_slug, name, position)
          SELECT id, edition_slug, 'Synthetic round', 1 FROM tournament_stages WHERE edition_slug = 'fm-test-cup';
          INSERT INTO mappools (edition_slug, round_id, name, fm_mode, fm_restrictions, published_at)
          SELECT r.edition_slug, r.id, p.name, p.mode::fm_mode, p.restrictions, p.published::timestamptz
          FROM tournament_rounds r CROSS JOIN (VALUES
            ('Published FM', 'force_mod', 'HD or HR', '2026-01-02T00:00:00Z'),
            ('Published without FM', 'free_mod', 'Other rule', '2026-01-01T00:00:00Z'),
            ('Draft FM', 'free_mod', 'Draft rule', NULL)
          ) AS p(name, mode, restrictions, published)
          WHERE r.edition_slug = 'fm-test-cup';
          INSERT INTO mappool_entries (pool_id, category, position, beatmap_id, metadata)
          SELECT id, 'FM', 1, 123, '{}' FROM mappools WHERE name IN ('Published FM', 'Draft FM');
        `);
        const before = (
          await pool.query("SELECT * FROM mappools ORDER BY name")
        ).rows;
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query(
              "SELECT slug, fm_mode, fm_restrictions FROM edition_state WHERE slug LIKE 'fm-test-%' ORDER BY slug",
            )
          ).rows,
        ).toEqual([
          {
            slug: "fm-test-cup",
            fm_mode: "force_mod",
            fm_restrictions: "HD or HR",
          },
          { slug: "fm-test-empty", fm_mode: "free_mod", fm_restrictions: "" },
        ]);
        expect(
          (await pool.query("SELECT * FROM mappools ORDER BY name")).rows,
        ).toEqual(
          before.map((row) => ({
            ...row,
            reference_sr: null,
            planned_slot_counts: {},
          })),
        );
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});

describe.skipIf(!base)("historical analysis index upgrade (#911)", () => {
  it("upgrades 0079 facts without changing source JSONB, revisions or saved payloads", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(join(tmpdir(), "oclr-analysis-upgrade-"));
      try {
        cpSync("drizzle", folder, { recursive: true });
        const path = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(path, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 80,
        );
        writeFileSync(path, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        const f = archiveQueryFixture(),
          row = f.rows[0];
        await pool.query(
          "INSERT INTO edition_state(slug,configuration) VALUES ('s7',$1)",
          [{ ...edition, slug: undefined, archive: f.archive }],
        );
        await pool.query(
          "INSERT INTO historical_statistics(edition_slug,mp_id,fixture_id,version,draft,published,published_at) VALUES ('s7',$1,$2,$3,$4,$5,$6)",
          [
            row.mpId,
            row.fixtureId,
            row.version,
            row.draft,
            row.published,
            row.publishedAt,
          ],
        );
        const {
          rows: [generation],
        } = await pool.query(
          "INSERT INTO archive_read_versions(edition_slug,configuration_version,archive_hash,source_hash,projector_version,header) VALUES ('s7',1,$1,$1,2,'{}') RETURNING id",
          ["a".repeat(64)],
        );
        const payload = { title: "Synthetic map — 原樣保留", extra: [null, 0] };
        await pool.query(
          "INSERT INTO archive_read_plays(generation_id,position,fixture_id,mp_id,game_id,stage,slot,score,raw_score,score_multiplier,played_at,scoring_type,mods,payload) VALUES ($1,0,'one',1,1,'final','NM1',5000,5000,1,'','score','{}',$2)",
          [generation.id, payload],
        );
        const sources = (
          await pool.query("SELECT * FROM historical_statistics")
        ).rows;
        const revisions = (
          await pool.query("SELECT * FROM historical_statistics_revisions")
        ).rows;
        const versions = (
          await pool.query("SELECT * FROM archive_read_versions")
        ).rows;
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (await pool.query("SELECT * FROM historical_statistics")).rows,
        ).toEqual(sources);
        expect(
          (await pool.query("SELECT * FROM historical_statistics_revisions"))
            .rows,
        ).toEqual(revisions);
        expect(
          (await pool.query("SELECT * FROM archive_read_versions")).rows,
        ).toEqual(
          versions.map((version) => ({
            ...version,
            public_summary_document_id: null,
            public_play_count: 1,
          })),
        );
        expect(
          (await pool.query("SELECT title,payload FROM archive_read_plays"))
            .rows,
        ).toEqual([{ title: payload.title, payload }]);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});

describe.skipIf(!base)("complete historical relations upgrade (#905)", () => {
  it("upgrades a populated 0078 database without changing JSONB, revisions or existing read generations", async () =>
    isolated(async (pool, connection) => {
      const folder = mkdtempSync(
        join(tmpdir(), "oclr-complete-relations-upgrade-"),
      );
      try {
        cpSync("drizzle", folder, { recursive: true });
        const path = join(folder, "meta/_journal.json"),
          journal = JSON.parse(readFileSync(path, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 79,
        );
        writeFileSync(path, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        const fixture = archiveQueryFixture(),
          row = fixture.rows[0];
        const { slug: _slug, ...configuration } = {
          ...edition,
          slug: "s7",
          status: "completed",
          registration: null,
          archive: fixture.archive,
        };
        void _slug;
        await pool.query(
          "INSERT INTO edition_state(slug,configuration) VALUES ('s7',$1)",
          [configuration],
        );
        await pool.query(
          "INSERT INTO historical_statistics(edition_slug,mp_id,fixture_id,version,draft,published,published_at) VALUES ('s7',$1,$2,$3,$4,$5,$6)",
          [
            row.mpId,
            row.fixtureId,
            row.version,
            row.draft,
            row.published,
            row.publishedAt,
          ],
        );
        await pool.query(
          "INSERT INTO archive_read_versions(edition_slug,configuration_version,archive_hash,source_hash,projector_version,header) VALUES ('s7',1,$1,$1,2,'{}')",
          ["a".repeat(64)],
        );
        const raw = (await pool.query("SELECT * FROM historical_statistics"))
          .rows;
        const revisions = (
          await pool.query("SELECT * FROM historical_statistics_revisions")
        ).rows;
        const generations = (
          await pool.query("SELECT * FROM archive_read_versions")
        ).rows;
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (await pool.query("SELECT * FROM historical_statistics")).rows,
        ).toEqual(raw);
        expect(
          (await pool.query("SELECT * FROM historical_statistics_revisions"))
            .rows,
        ).toEqual(revisions);
        expect(
          (await pool.query("SELECT * FROM archive_read_versions")).rows,
        ).toEqual(
          generations.map((generation) => ({
            ...generation,
            public_summary_document_id: null,
            public_play_count: 0,
          })),
        );
        vi.stubEnv("DATABASE_URL", connection);
        expect(await backfillArchiveRelations("s7")).toMatchObject({
          created: 0,
          stale: 3,
        });
        expect(await backfillArchiveRelations("s7", true)).toMatchObject({
          created: 3,
          stale: 0,
        });
        expect(
          await verifyArchiveRelations(
            (await import("../../src/db")).db(),
            "s7",
          ),
        ).toMatchObject({ documents: 3 });
        expect(
          (await pool.query("SELECT * FROM historical_statistics")).rows,
        ).toEqual(raw);
        expect(
          (await pool.query("SELECT * FROM historical_statistics_revisions"))
            .rows,
        ).toEqual(revisions);
        expect(
          (await pool.query("SELECT * FROM archive_read_versions")).rows,
        ).toEqual(
          generations.map((generation) => ({
            ...generation,
            public_summary_document_id: null,
            public_play_count: 0,
          })),
        );
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});

describe.skipIf(!base)("historical source manifests upgrade (#902)", () => {
  it("preserves JSONB and prior generations, with transactional digests and retained deletion history", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(join(tmpdir(), "oclr-source-manifests-test-"));
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 78,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        const fixture = archiveQueryFixture(2);
        const { slug: _slug, ...configuration } = {
          ...edition,
          slug: "s7",
          archive: fixture.archive,
        };
        void _slug;
        await pool.query(
          "INSERT INTO edition_state (slug,configuration) VALUES ('s7',$1)",
          [configuration],
        );
        const row = fixture.rows[0];
        await pool.query(
          "INSERT INTO historical_statistics (edition_slug,mp_id,fixture_id,version,draft,published,published_at) VALUES ('s7',$1,$2,$3,$4,$5,$6)",
          [
            row.mpId,
            row.fixtureId,
            row.version,
            row.draft,
            row.published,
            row.publishedAt,
          ],
        );
        await pool.query(
          "INSERT INTO archive_read_versions (edition_slug,configuration_version,archive_hash,source_hash,projector_version,header) VALUES ('s7',1,$1,$1,1,'{}')",
          ["a".repeat(64)],
        );
        const sources = (
          await pool.query("SELECT * FROM historical_statistics")
        ).rows;
        const history = (
          await pool.query("SELECT * FROM historical_statistics_revisions")
        ).rows;
        const heads = (await pool.query("SELECT * FROM archive_read_versions"))
          .rows;
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (await pool.query("SELECT * FROM historical_statistics")).rows,
        ).toEqual(sources);
        expect(
          (await pool.query("SELECT * FROM historical_statistics_revisions"))
            .rows,
        ).toEqual(history);
        expect(
          (await pool.query("SELECT * FROM archive_read_versions")).rows,
        ).toEqual(
          heads.map((head) => ({
            ...head,
            statistics_manifest_hash: null,
            statistics_score_policy: null,
            ez_score_multiplier: null,
            public_statistics: null,
            public_summary_document_id: null,
            public_play_count: 0,
          })),
        );
        const digest = (
          await pool.query("SELECT * FROM historical_statistics_sources")
        ).rows;
        expect(digest).toHaveLength(1);
        expect(digest[0].source_hash).toMatch(/^[a-f0-9]{64}$/);
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          await client.query("UPDATE historical_statistics SET published=NULL");
          expect(
            (await client.query("SELECT * FROM historical_statistics_sources"))
              .rows,
          ).not.toEqual(digest);
        } finally {
          await client.query("ROLLBACK");
          client.release();
        }
        expect(
          (await pool.query("SELECT * FROM historical_statistics_sources"))
            .rows,
        ).toEqual(digest);
        expect(
          (await pool.query("SELECT * FROM historical_statistics_revisions"))
            .rows,
        ).toEqual(history);
        await pool.query("UPDATE historical_statistics SET published=NULL");
        expect(
          (await pool.query("SELECT version FROM historical_statistics"))
            .rows[0].version,
        ).toBe(row.version);
        const retained = (
          await pool.query("SELECT * FROM historical_statistics_revisions")
        ).rows;
        expect(retained).toHaveLength(2);
        await pool.query("DELETE FROM historical_statistics");
        expect(
          (await pool.query("SELECT * FROM historical_statistics_sources"))
            .rows,
        ).toEqual([]);
        expect(
          (await pool.query("SELECT * FROM historical_statistics_revisions"))
            .rows,
        ).toEqual(retained);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});

describe.skipIf(!base)("S10 stored pool-name correction (#261)", () => {
  const correction = readFileSync("drizzle/0036_s10_pool_names.sql", "utf8");
  const legacyArchive = {
    ...s10Archive,
    pools: s10Archive.pools.map((pool, index) => ({
      ...pool,
      name: ` \t${pool.name}  // Bo${index < 3 ? 11 : 13} - 2 Bans // source note`,
    })),
  };
  const { slug: _slug, ...configuration } = {
    ...edition,
    slug: "s10",
    status: "completed",
    registration: null,
    archive: legacyArchive,
  };
  void _slug;

  it("upgrades raw stored names once, preserving all other data and immutable history", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(join(tmpdir(), "oclr-before-s10-names-"));
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 36,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        // No-delimiter names must remain literal. Reuse a map-free extra pool.
        const unchangedPool = {
          id: "extra",
          name: "  Literal name  ",
          source: "Synthetic",
          maps: [],
        };
        const before = {
          ...configuration,
          archive: {
            ...legacyArchive,
            pools: [...legacyArchive.pools, unchangedPool],
          },
        };
        await pool.query(
          "INSERT INTO edition_state (slug,configuration,configuration_version,locked_at,setup_version,pool_published) VALUES ('s10',$1,7,now(),4,true),('s9',$1,7,null,0,false),('s10-copy',$1,7,null,0,false)",
          [JSON.stringify(before)],
        );
        await pool.query(
          "INSERT INTO edition_revisions (edition_slug,version,configuration) VALUES ('s10',7,$1)",
          [JSON.stringify(before)],
        );
        const stateBefore = (
          await pool.query("SELECT * FROM edition_state ORDER BY slug")
        ).rows;
        const historyBefore = (
          await pool.query(
            "SELECT * FROM edition_revisions WHERE edition_slug='s10'",
          )
        ).rows;
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        const expected = {
          ...before,
          archive: {
            ...before.archive,
            pools: [...s10Archive.pools, unchangedPool],
          },
        };
        const stateAfter = (
          await pool.query("SELECT * FROM edition_state ORDER BY slug")
        ).rows;
        expect(stateAfter).toEqual(
          stateBefore.map((row) => ({
            ...row,
            fm_mode: "free_mod",
            fm_restrictions: "",
            ...(row.slug === "s10"
              ? {
                  configuration: expected,
                  configuration_version: 8,
                  configuration_updated_at: expect.any(Date),
                }
              : {}),
          })),
        );
        expect(
          (
            await pool.query(
              "SELECT * FROM edition_revisions WHERE edition_slug='s10' AND version=7",
            )
          ).rows,
        ).toEqual(historyBefore);
        expect(
          (
            await pool.query(
              "SELECT configuration FROM edition_revisions WHERE edition_slug='s10' AND version=8",
            )
          ).rows,
        ).toEqual([{ configuration: expected }]);
        const audit = (
          await pool.query(
            "SELECT * FROM edition_events WHERE edition_slug='s10'",
          )
        ).rows;
        expect(audit).toHaveLength(1);
        expect(audit[0]).toMatchObject({
          actor_id: null,
          kind: "tournament_archive",
          detail: {
            source: "0036_s10_pool_names",
            entity: { type: "tournament", id: "s10" },
            before: { configuration: before, revision: 7 },
            after: { configuration: expected, revision: 8 },
          },
        });
        // Replay both the migrator and SQL itself: no extra revision/event/timestamp.
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        await pool.query(correction);
        expect(
          (await pool.query("SELECT * FROM edition_state ORDER BY slug")).rows,
        ).toEqual(stateAfter);
        expect(
          (
            await pool.query(
              "SELECT * FROM edition_events WHERE edition_slug='s10'",
            )
          ).rows,
        ).toEqual(audit);
        expect(
          (
            await pool.query(
              "SELECT version FROM edition_revisions WHERE edition_slug='s10' ORDER BY version",
            )
          ).rows,
        ).toEqual([{ version: 7 }, { version: 8 }]);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));

  for (const failure of ["empty name", "revision conflict"]) {
    it(`fails atomically on ${failure}`, async () =>
      isolated(async (pool) => {
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        const invalid = structuredClone(configuration);
        if (failure === "empty name")
          invalid.archive.pools[0].name = " \t // Bo11 - 2 Bans";
        await pool.query(
          "INSERT INTO edition_state (slug,configuration,configuration_version) VALUES ('s10',$1,7)",
          [JSON.stringify(invalid)],
        );
        await pool.query(
          "INSERT INTO edition_revisions (edition_slug,version,configuration) VALUES ('s10',$1,$2)",
          [failure === "revision conflict" ? 8 : 7, JSON.stringify(invalid)],
        );
        const before = (
          await pool.query("SELECT * FROM edition_state WHERE slug='s10'")
        ).rows;
        const history = (
          await pool.query(
            "SELECT * FROM edition_revisions WHERE edition_slug='s10'",
          )
        ).rows;
        await expect(pool.query(correction)).rejects.toThrow(
          failure === "empty name" ? /must not be empty/ : /duplicate key/,
        );
        expect(
          (await pool.query("SELECT * FROM edition_state WHERE slug='s10'"))
            .rows,
        ).toEqual(before);
        expect(
          (
            await pool.query(
              "SELECT * FROM edition_revisions WHERE edition_slug='s10'",
            )
          ).rows,
        ).toEqual(history);
        expect(
          (
            await pool.query(
              "SELECT * FROM edition_events WHERE edition_slug='s10'",
            )
          ).rows,
        ).toEqual([]);
      }));
  }
});
afterEach(async () => {
  await closeDb();
  vi.unstubAllEnvs();
});
async function isolated(
  run: (pool: Pool, connection: string) => Promise<void>,
) {
  assertTestDatabase(base);
  const name = `oclr_migration_${randomUUID().replaceAll("-", "")}_test`;
  const admin = new Pool({ connectionString: base });
  const url = new URL(base);
  url.pathname = `/${name}`;
  let pool: Pool | undefined;
  try {
    await admin.query(
      `CREATE DATABASE ${name} TEMPLATE template0 ENCODING 'UTF8'`,
    );
    pool = new Pool({ connectionString: url.toString() });
    await run(pool, url.toString());
  } finally {
    await closeDb();
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.end();
  }
}
describe.skipIf(!base)("Developer API upgrade (#268)", () => {
  it("preserves browser sessions and grants, enforces credential constraints and retains audit after logout", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(
        join(tmpdir(), "oclr-developer-api-upgrade-test-"),
      );
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 37,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "INSERT INTO users (osu_id,username) VALUES (268001,'Synthetic Developer')",
        );
        await pool.query(
          "INSERT INTO sessions (token_hash,user_id,expires_at) VALUES ($1,268001,now()+interval '7 days')",
          ["a".repeat(64)],
        );
        await pool.query(
          "INSERT INTO staff_roles (user_id,role,granted_by) VALUES (268001,'developer',268001)",
        );
        const before = await Promise.all(
          ["users", "sessions", "staff_roles"].map(
            async (table) => (await pool.query(`SELECT * FROM ${table}`)).rows,
          ),
        );
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          await Promise.all(
            ["users", "sessions", "staff_roles"].map(
              async (table) =>
                (await pool.query(`SELECT * FROM ${table}`)).rows,
            ),
          ),
        ).toEqual(before);
        const insert =
          "INSERT INTO developer_api_tokens (token_hash,session_hash,user_id,origin,scopes,expires_at) VALUES ($1,$2,268001,'http://localhost:3000',$3,now()+interval '30 minutes') RETURNING id";
        await expect(
          pool.query(insert, ["invalid", "a".repeat(64), '["identity:read"]']),
        ).rejects.toThrow();
        await expect(
          pool.query(insert, [
            "b".repeat(64),
            "a".repeat(64),
            '["manage_staff"]',
          ]),
        ).rejects.toThrow();
        const credential = (
          await pool.query(insert, [
            "b".repeat(64),
            "a".repeat(64),
            '["identity:read"]',
          ])
        ).rows[0];
        await pool.query(
          "INSERT INTO developer_api_events (actor_id,access_id,action,detail) VALUES (268001,$1,'create','{}')",
          [credential.id],
        );
        await pool.query("DELETE FROM sessions");
        expect(
          (await pool.query("SELECT * FROM developer_api_tokens")).rows,
        ).toEqual([]);
        expect(
          (await pool.query("SELECT * FROM developer_api_events")).rows,
        ).toHaveLength(1);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});

async function expectAppearanceHistoryPreserved(
  pool: Pool,
  history: Record<string, unknown>,
) {
  expect((await pool.query("SELECT * FROM site_setting_events")).rows).toEqual([
    {
      ...history,
      before_dominance_enabled: false,
      after_dominance_enabled: false,
    },
  ]);
}

describe.skipIf(!base)("Swiss appearance constraint upgrade", () => {
  it("preserves existing defaults and audit history while accepting the new design", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(join(tmpdir(), "oclr-swiss-migration-test-"));
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 27,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "UPDATE site_settings SET default_appearance='cute-pastel', revision=1 WHERE id=1",
        );
        const history = (
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','cute-pastel',1) RETURNING *",
          )
        ).rows[0];
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query(
              "SELECT default_appearance, dominance_enabled, revision FROM site_settings",
            )
          ).rows,
        ).toEqual([
          {
            default_appearance: "cute-pastel",
            dominance_enabled: false,
            revision: 1,
          },
        ]);
        await expectAppearanceHistoryPreserved(pool, history);
        await pool.query(
          "UPDATE site_settings SET default_appearance='swiss-minimal', revision=2 WHERE id=1",
        );
        await pool.query(
          "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('cute-pastel','swiss-minimal',2)",
        );
        await expect(
          pool.query(
            "UPDATE site_settings SET default_appearance='unknown' WHERE id=1",
          ),
        ).rejects.toThrow();
        await expect(
          pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('swiss-minimal','unknown',3)",
          ),
        ).rejects.toThrow();
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query(
              "SELECT default_appearance,revision FROM site_settings",
            )
          ).rows,
        ).toEqual([{ default_appearance: "swiss-minimal", revision: 2 }]);
        expect(
          (
            await pool.query(
              "SELECT count(*)::int AS count FROM site_setting_events",
            )
          ).rows[0].count,
        ).toBe(2);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});
describe.skipIf(!base)("Claymorphism appearance constraint upgrade", () => {
  it("rejects the design before 0038 and accepts it afterwards without touching history", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(join(tmpdir(), "oclr-clay-migration-test-"));
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 38,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "UPDATE site_settings SET default_appearance='swiss-minimal', revision=1 WHERE id=1",
        );
        const history = (
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','swiss-minimal',1) RETURNING *",
          )
        ).rows[0];
        await expect(
          pool.query(
            "UPDATE site_settings SET default_appearance='claymorphism' WHERE id=1",
          ),
        ).rejects.toThrow();
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query(
              "SELECT default_appearance,revision FROM site_settings",
            )
          ).rows,
        ).toEqual([{ default_appearance: "swiss-minimal", revision: 1 }]);
        await expectAppearanceHistoryPreserved(pool, history);
        await pool.query(
          "UPDATE site_settings SET default_appearance='claymorphism', revision=2 WHERE id=1",
        );
        await pool.query(
          "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('swiss-minimal','claymorphism',2)",
        );
        await expect(
          pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('claymorphism','unknown',3)",
          ),
        ).rejects.toThrow();
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});
describe.skipIf(!base)("Manga halftone appearance constraint upgrade", () => {
  it("rejects the design before 0039 and accepts it afterwards without touching history", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(join(tmpdir(), "oclr-manga-migration-test-"));
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 39,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "UPDATE site_settings SET default_appearance='claymorphism', revision=1 WHERE id=1",
        );
        const history = (
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','claymorphism',1) RETURNING *",
          )
        ).rows[0];
        await expect(
          pool.query(
            "UPDATE site_settings SET default_appearance='manga-halftone' WHERE id=1",
          ),
        ).rejects.toThrow();
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query(
              "SELECT default_appearance,revision FROM site_settings",
            )
          ).rows,
        ).toEqual([{ default_appearance: "claymorphism", revision: 1 }]);
        await expectAppearanceHistoryPreserved(pool, history);
        await pool.query(
          "UPDATE site_settings SET default_appearance='manga-halftone', revision=2 WHERE id=1",
        );
        await pool.query(
          "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('claymorphism','manga-halftone',2)",
        );
        await expect(
          pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('manga-halftone','unknown',3)",
          ),
        ).rejects.toThrow();
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});
describe.skipIf(!base)("Glassmorphism appearance constraint upgrade", () => {
  it("rejects the design before 0040 and accepts it afterwards without touching history", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(join(tmpdir(), "oclr-glass-migration-test-"));
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 40,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "UPDATE site_settings SET default_appearance='manga-halftone', revision=1 WHERE id=1",
        );
        const history = (
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','manga-halftone',1) RETURNING *",
          )
        ).rows[0];
        await expect(
          pool.query(
            "UPDATE site_settings SET default_appearance='glassmorphism' WHERE id=1",
          ),
        ).rejects.toThrow();
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query(
              "SELECT default_appearance,revision FROM site_settings",
            )
          ).rows,
        ).toEqual([{ default_appearance: "manga-halftone", revision: 1 }]);
        await expectAppearanceHistoryPreserved(pool, history);
        await pool.query(
          "UPDATE site_settings SET default_appearance='glassmorphism', revision=2 WHERE id=1",
        );
        await pool.query(
          "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('manga-halftone','glassmorphism',2)",
        );
        await expect(
          pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('glassmorphism','unknown',3)",
          ),
        ).rejects.toThrow();
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});
describe.skipIf(!base)(
  "Esports broadcast appearance constraint upgrade",
  () => {
    it("rejects the design before 0041 and accepts it afterwards without touching history", async () =>
      isolated(async (pool) => {
        const folder = mkdtempSync(
          join(tmpdir(), "oclr-esports-migration-test-"),
        );
        try {
          cpSync("drizzle", folder, { recursive: true });
          const file = join(folder, "meta/_journal.json");
          const journal = JSON.parse(readFileSync(file, "utf8"));
          journal.entries = journal.entries.filter(
            (entry: { idx: number }) => entry.idx < 41,
          );
          writeFileSync(file, JSON.stringify(journal));
          await migrate(drizzle(pool), { migrationsFolder: folder });
          await pool.query(
            "UPDATE site_settings SET default_appearance='claymorphism', revision=1 WHERE id=1",
          );
          const history = (
            await pool.query(
              "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','claymorphism',1) RETURNING *",
            )
          ).rows[0];
          await expect(
            pool.query(
              "UPDATE site_settings SET default_appearance='esports-broadcast' WHERE id=1",
            ),
          ).rejects.toThrow();
          await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
          expect(
            (
              await pool.query(
                "SELECT default_appearance,revision FROM site_settings",
              )
            ).rows,
          ).toEqual([{ default_appearance: "claymorphism", revision: 1 }]);
          await expectAppearanceHistoryPreserved(pool, history);
          await pool.query(
            "UPDATE site_settings SET default_appearance='esports-broadcast', revision=2 WHERE id=1",
          );
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('claymorphism','esports-broadcast',2)",
          );
          await expect(
            pool.query(
              "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('esports-broadcast','unknown',3)",
            ),
          ).rejects.toThrow();
        } finally {
          rmSync(folder, { recursive: true, force: true });
        }
      }));
  },
);
describe.skipIf(!base)("Retro arcade appearance constraint upgrade", () => {
  it("rejects the design before 0042 and accepts it afterwards without touching history", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(join(tmpdir(), "oclr-arcade-migration-test-"));
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 42,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "UPDATE site_settings SET default_appearance='swiss-minimal', revision=1 WHERE id=1",
        );
        const history = (
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','swiss-minimal',1) RETURNING *",
          )
        ).rows[0];
        await expect(
          pool.query(
            "UPDATE site_settings SET default_appearance='retro-arcade' WHERE id=1",
          ),
        ).rejects.toThrow();
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query(
              "SELECT default_appearance,revision FROM site_settings",
            )
          ).rows,
        ).toEqual([{ default_appearance: "swiss-minimal", revision: 1 }]);
        await expectAppearanceHistoryPreserved(pool, history);
        await pool.query(
          "UPDATE site_settings SET default_appearance='retro-arcade', revision=2 WHERE id=1",
        );
        await pool.query(
          "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('swiss-minimal','retro-arcade',2)",
        );
        await expect(
          pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('retro-arcade','unknown',3)",
          ),
        ).rejects.toThrow();
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});
describe.skipIf(!base)("Frutiger Aero appearance constraint upgrade", () => {
  it("rejects the design before 0044 and accepts it afterwards without touching history", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(
        join(tmpdir(), "oclr-frutiger-migration-test-"),
      );
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 44,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "UPDATE site_settings SET default_appearance='retro-arcade', revision=1 WHERE id=1",
        );
        const history = (
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','retro-arcade',1) RETURNING *",
          )
        ).rows[0];
        await expect(
          pool.query(
            "UPDATE site_settings SET default_appearance='frutiger-aero' WHERE id=1",
          ),
        ).rejects.toThrow();
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query(
              "SELECT default_appearance,revision FROM site_settings",
            )
          ).rows,
        ).toEqual([{ default_appearance: "retro-arcade", revision: 1 }]);
        await expectAppearanceHistoryPreserved(pool, history);
        await pool.query(
          "UPDATE site_settings SET default_appearance='frutiger-aero', revision=2 WHERE id=1",
        );
        await pool.query(
          "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('retro-arcade','frutiger-aero',2)",
        );
        await expect(
          pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('frutiger-aero','unknown',3)",
          ),
        ).rejects.toThrow();
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});
describe.skipIf(!base)(
  "edition migration fresh install and historical upgrade",
  () => {
    it(
      "seeds S11 privately once and imports legacy content without overwriting DB revisions",
      async () =>
        isolated(async (pool, connection) => {
          await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
          expect(
            (
              await pool.query(
                "SELECT default_appearance, revision FROM site_settings",
              )
            ).rows,
          ).toEqual([{ default_appearance: "default", revision: 0 }]);
          await pool.query(
            "UPDATE site_settings SET default_appearance='cute-pastel', revision=1 WHERE id=1",
          );
          await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
          expect(
            (
              await pool.query(
                "SELECT default_appearance, revision FROM site_settings",
              )
            ).rows,
          ).toEqual([{ default_appearance: "cute-pastel", revision: 1 }]);
          const initial = (
            await pool.query("SELECT * FROM edition_state WHERE slug='s11'")
          ).rows[0];
          expect(initial.configuration).toMatchObject({
            published: false,
            rules: null,
            eligibility: null,
            registration: null,
            schedule: [],
            branding: bootstrap[0].branding,
          });
          vi.stubEnv("DATABASE_URL", connection);
          const legacy = {
            ...edition,
            slug: "s11",
            published: true,
            name: "Approved synthetic legacy edition",
            season: "11",
            branding: bootstrap[0].branding,
          };
          await expect(importLegacyEditions([legacy])).rejects.toThrow(
            /already has database content/,
          );
          expect(await importLegacyEditions([legacy], true)).toEqual({
            imported: 1,
            unchanged: 0,
          });
          expect(await importLegacyEditions([legacy], true)).toEqual({
            imported: 0,
            unchanged: 1,
          });
          const imported = (
            await pool.query(
              "SELECT configuration, configuration_version FROM edition_state WHERE slug='s11'",
            )
          ).rows[0];
          expect(imported.configuration.published).toBe(false);
          expect(imported.configuration.registration.enabled).toBe(false);
          expect(imported.configuration_version).toBe(1);
          await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
          expect(
            (
              await pool.query(
                "SELECT configuration FROM edition_state WHERE slug='s11'",
              )
            ).rows[0].configuration,
          ).toEqual(imported.configuration);
          await pool.query(
            "UPDATE edition_state SET configuration = jsonb_set(configuration, '{name}', '\"Newer database edit\"'), configuration_version = 2 WHERE slug='s11'",
          );
          await expect(
            importLegacyEditions(
              [{ ...edition, slug: "additional" }, legacy],
              true,
            ),
          ).rejects.toThrow(/already has database content/);
          expect(
            (
              await pool.query(
                "SELECT slug FROM edition_state WHERE slug='additional'",
              )
            ).rowCount,
          ).toBe(0);
          expect(
            (
              await pool.query(
                "SELECT configuration->>'name' AS name FROM edition_state WHERE slug='s11'",
              )
            ).rows[0].name,
          ).toBe("Newer database edit");
        }),
      60000,
    );
    it(
      "upgrades populated 0012 anchors without changing acknowledgments, teams, draft, pools or result data",
      async () =>
        isolated(async (pool) => {
          const folder = mkdtempSync(join(tmpdir(), "oclr-before-editions-"));
          try {
            cpSync("./drizzle", folder, { recursive: true });
            const path = join(folder, "meta/_journal.json");
            const journal = JSON.parse(readFileSync(path, "utf8"));
            journal.entries = journal.entries.filter(
              (e: { idx: number }) => e.idx < 13,
            );
            writeFileSync(path, JSON.stringify(journal));
            await migrate(drizzle(pool), { migrationsFolder: folder });
            const t1 = randomUUID(),
              t2 = randomUUID(),
              session = randomUUID(),
              stage = randomUUID(),
              round = randomUUID(),
              maps = randomUUID(),
              fixture = randomUUID(),
              source = randomUUID();
            await pool.query(
              "INSERT INTO edition_state (slug, locked_at, setup_version, pool_published) VALUES ('s11',now(),7,true),('legacy-unknown',null,0,false)",
            );
            await pool.query(
              "INSERT INTO users (osu_id, username) VALUES (1,'Synthetic Captain'),(2,'Synthetic Player'),(3,'Synthetic Opponent')",
            );
            await pool.query(
              "INSERT INTO registrations (edition_slug,user_id,status,rules_version,answers) VALUES ('s11',1,'accepted','original-v1','{}'),('s11',2,'accepted','original-v1','{\"old_question\":\"PRIVATE_SAVED_ANSWER\"}')",
            );
            await pool.query(
              "INSERT INTO captains (edition_slug,user_id,position) VALUES ('s11',1,0),('s11',3,1)",
            );
            await pool.query(
              "INSERT INTO teams (id,edition_slug,captain_id,name,finalized_at) VALUES ($1,'s11',1,'Synthetic A',now()),($2,'s11',3,'Synthetic B',now())",
              [t1, t2],
            );
            await pool.query(
              "INSERT INTO memberships (edition_slug,team_id,user_id,origin) VALUES ('s11',$1,2,'draft')",
              [t1],
            );
            await pool.query(
              "INSERT INTO draft_sessions (id,edition_slug,state,version,turn_index,turn_sequence,pool) VALUES ($1,'s11','paused',4,1,$2,'[2]')",
              [session, JSON.stringify([t1, t2])],
            );
            await pool.query(
              "INSERT INTO draft_picks (session_id,turn_index,team_id,captain_id,player_id,actor_id,mode,request_key,request_hash,revision) VALUES ($1,0,$2,1,2,1,'captain_direct',$3,'synthetic-hash',4)",
              [session, t1, randomUUID()],
            );
            await pool.query(
              "INSERT INTO tournament_stages (id,edition_slug,kind) VALUES ($1,'s11','group')",
              [stage],
            );
            await pool.query(
              "INSERT INTO tournament_rounds (id,edition_slug,stage_id,name,position) VALUES ($1,'s11',$2,'Synthetic Round',1)",
              [round, stage],
            );
            await pool.query(
              "INSERT INTO mappools (id,edition_slug,round_id,name) VALUES ($1,'s11',$2,'Synthetic historical pool')",
              [maps, round],
            );
            await pool.query(
              "INSERT INTO mappool_entries (pool_id,category,position,beatmap_id,metadata) VALUES ($1,'NM',1,123,$2)",
              [
                maps,
                JSON.stringify({
                  setId: 42,
                  title: "Synthetic Song",
                  artist: "Synthetic Artist",
                  difficulty: "Synthetic Difficulty",
                  mapper: "Synthetic Mapper",
                  stars: 4,
                  bpm: 180,
                  duration: 90,
                }),
              ],
            );
            await pool.query(
              "INSERT INTO fixtures (id,edition_slug,round_id,label,home_team_id,away_team_id,time_zone,mappool_id,position) VALUES ($1,'s11',$2,'Synthetic historical fixture',$3,$4,'UTC',$5,1)",
              [fixture, round, t1, t2, maps],
            );
            // Opaque historical provider/revision payloads must survive migration without normalization.
            await pool.query(
              "INSERT INTO match_imports (id,fixture_id,external_match_id,fingerprint,source,created_by) VALUES ($1,$2,999001,'synthetic-fingerprint','{\"historical_provider_snapshot\":true}',1)",
              [source, fixture],
            );
            await pool.query(
              "INSERT INTO match_results (fixture_id,state,version,current_revision,latest_import_id,published_revision,published_at) VALUES ($1,'approved',3,1,$2,1,now())",
              [fixture, source],
            );
            await pool.query(
              "INSERT INTO result_revisions (fixture_id,revision,import_id,proposal,created_by,approved_by,approved_at) VALUES ($1,1,$2,'{\"historical_reviewed_snapshot\":true}',1,1,now())",
              [fixture, source],
            );
            await pool.query(
              "INSERT INTO match_games (import_id,external_game_id,beatmap_id,data) VALUES ($1,7,123,'{\"historical_game_snapshot\":true}')",
              [source],
            );
            await pool.query(
              "INSERT INTO result_audit_events (fixture_id,actor_id,action,reason,detail) VALUES ($1,1,'result_publish','Original substantive decision','{\"historical_audit\":true}')",
              [fixture],
            );
            await pool.query(
              "INSERT INTO result_game_claims (edition_slug,external_game_id,fixture_id) VALUES ('s11',7,$1)",
              [fixture],
            );
            await pool.query(
              "INSERT INTO staff_roles (user_id,edition_slug,role,granted_by) VALUES (1,'s11','admin',1)",
            );
            await pool.query(
              "INSERT INTO edition_events (edition_slug,actor_id,kind,reason,detail) VALUES ('s11',1,'legacy_setup','Historical operator note','{\"historical_setup\":true}')",
            );
            const tables = (
              await pool.query(
                "SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> 'edition_state' ORDER BY tablename",
              )
            ).rows.map((r) => r.tablename as string);
            const before = new Map<string, unknown>();
            for (const table of tables)
              before.set(
                table,
                (
                  await pool.query(
                    `SELECT to_jsonb(t) AS row FROM ${table} t ORDER BY to_jsonb(t)::text`,
                  )
                ).rows,
              );
            const anchor = (
              await pool.query(
                "SELECT slug,locked_at,setup_version,pool_published FROM edition_state ORDER BY slug",
              )
            ).rows;
            await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
            expect(
              (
                await pool.query(
                  "SELECT default_appearance, revision FROM site_settings",
                )
              ).rows,
            ).toEqual([{ default_appearance: "default", revision: 0 }]);
            expect(
              (
                await pool.query(
                  "SELECT registration_paused_at = locked_at AS preserved FROM edition_state WHERE locked_at IS NOT NULL",
                )
              ).rows.every((r) => r.preserved),
            ).toBe(true);
            expect(
              (
                await pool.query(
                  "SELECT registration_paused_at FROM edition_state WHERE locked_at IS NULL",
                )
              ).rows.every((r) => r.registration_paused_at === null),
            ).toBe(true);
            await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
            expect(
              (
                await pool.query(
                  "SELECT column_name, is_nullable FROM information_schema.columns WHERE table_name='fixtures' AND column_name IN ('home_team_id', 'away_team_id') ORDER BY column_name",
                )
              ).rows,
            ).toEqual([
              { column_name: "away_team_id", is_nullable: "YES" },
              { column_name: "home_team_id", is_nullable: "YES" },
            ]);
            expect(
              (
                await pool.query(
                  "SELECT assignment_revision, stream_revision, group_seeds FROM fixtures",
                )
              ).rows,
            ).toEqual([
              { assignment_revision: 0, stream_revision: 0, group_seeds: null },
            ]);
            expect(
              (await pool.query("SELECT about_published FROM staff_roles"))
                .rows,
            ).toEqual([{ about_published: false }]);
            expect(
              (await pool.query("SELECT source FROM registrations")).rows.every(
                (row) => row.source === "player",
              ),
            ).toBe(true);
            expect(
              (
                await pool.query(
                  "SELECT eligibility_verification FROM registrations",
                )
              ).rows.every((r) => r.eligibility_verification === null),
            ).toBe(true);
            expect(
              (await pool.query("SELECT avatar_key FROM teams")).rows.every(
                (r) => r.avatar_key === null,
              ),
            ).toBe(true);
            expect(
              (
                await pool.query("SELECT attempt FROM registrations")
              ).rows.every((r) => r.attempt === 1),
            ).toBe(true);
            expect(
              (
                await pool.query(
                  "SELECT selection_locked_at, showcase_at, mappack_url, reference_sr, planned_slot_counts = '{}'::jsonb AS empty_slot_plan FROM mappools",
                )
              ).rows.every(
                (row) =>
                  row.selection_locked_at === null &&
                  row.showcase_at === null &&
                  row.mappack_url === null &&
                  row.reference_sr === null &&
                  row.empty_slot_plan === true,
              ),
            ).toBe(true);
            expect(
              (
                await pool.query(
                  "SELECT source, download_mirror FROM mappool_entries",
                )
              ).rows.every(
                (row) => row.source === null && row.download_mirror === null,
              ),
            ).toBe(true);
            for (const table of tables)
              expect(
                (
                  await pool.query(
                    `SELECT ${table === "registrations" ? "to_jsonb(t) - 'configuration_version' - 'eligibility_acknowledged' - 'source' - 'eligibility_verification' - 'attempt'" : table === "fixtures" ? "to_jsonb(t) - 'assignment_revision' - 'stream_revision' - 'exhibition_sides' - 'group_seeds'" : table === "staff_roles" ? "to_jsonb(t) - 'about_published'" : table === "teams" ? "to_jsonb(t) - 'avatar_key'" : table === "mappools" ? "to_jsonb(t) - 'selection_locked_at' - 'showcase_at' - 'mappack_url' - 'reference_sr' - 'planned_slot_counts'" : table === "mappool_entries" ? "to_jsonb(t) - 'source' - 'download_mirror'" : "to_jsonb(t)"} AS row FROM ${table} t ORDER BY to_jsonb(t)::text`,
                  )
                ).rows,
              ).toEqual(before.get(table));
            expect(
              (
                await pool.query(
                  "SELECT slug,locked_at,setup_version,pool_published FROM edition_state ORDER BY slug",
                )
              ).rows,
            ).toEqual(anchor);
            expect(
              (
                await pool.query(
                  "SELECT rules_version, eligibility_acknowledged FROM registrations",
                )
              ).rows.every(
                (row) =>
                  row.rules_version === "original-v1" &&
                  row.eligibility_acknowledged === null,
              ),
            ).toBe(true);
            expect(
              (
                await pool.query(
                  "SELECT is_nullable FROM information_schema.columns WHERE table_name='registrations' AND column_name='rules_version'",
                )
              ).rows[0].is_nullable,
            ).toBe("YES");
            expect(
              (
                await pool.query(
                  "SELECT configuration_version FROM registrations",
                )
              ).rows.every((r) => r.configuration_version === null),
            ).toBe(true);
            expect(
              (
                await pool.query(
                  "SELECT configuration FROM edition_state WHERE slug='legacy-unknown'",
                )
              ).rows[0].configuration,
            ).toBeNull();
            expect(
              (
                await pool.query(
                  "SELECT configuration FROM edition_state WHERE slug='s11'",
                )
              ).rows[0].configuration.published,
            ).toBe(false);
          } finally {
            rmSync(folder, { recursive: true, force: true });
          }
        }),
      60000,
    );
  },
);

describe.skipIf(!base)("registration operation provenance migration", () => {
  it("adds nullable provenance without inventing historical attribution or losing acknowledgments", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(join(tmpdir(), "oclr-107-migration-test-"));
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 23,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "INSERT INTO users (osu_id,username) VALUES (710001,'Synthetic historical registrant')",
        );
        const registration = (
          await pool.query(
            "INSERT INTO registrations (edition_slug,user_id,status,rules_version,answers) VALUES ('s11',710001,'withdrawn','original-consent-v1','{\"private\":\"original answer\"}') RETURNING *",
          )
        ).rows[0];
        const event = (
          await pool.query(
            "INSERT INTO registration_events (registration_id,actor_id,from_status,to_status,reason) VALUES ($1,710001,'pending','withdrawn','Historical explanation') RETURNING *",
            [registration.id],
          )
        ).rows[0];
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query("SELECT * FROM registrations WHERE id=$1", [
              registration.id,
            ])
          ).rows[0],
        ).toEqual({ ...registration, attempt: 1 });
        expect(
          (
            await pool.query("SELECT * FROM registration_events WHERE id=$1", [
              event.id,
            ])
          ).rows[0],
        ).toEqual({ ...event, operation: null, attempt: 1 });
        await expect(
          pool.query(
            "INSERT INTO registration_events (registration_id,to_status,operation) VALUES ($1,'withdrawn','forged-operation')",
            [registration.id],
          ),
        ).rejects.toThrow();
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query(
              "SELECT count(*)::int AS count FROM registration_events",
            )
          ).rows[0].count,
        ).toBe(1);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});

describe.skipIf(!base)("replay upgrade after the merged Yumu migration", () => {
  it("preserves the existing policy and applies replay migration exactly once", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(join(tmpdir(), "oclr-replay-upgrade-test-"));
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        const expectedMigrationCount = journal.entries.length;
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx <= 34,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "INSERT INTO edition_state (slug) VALUES ('replay-upgrade-test')",
        );
        const before = (
          await pool.query(
            "INSERT INTO award_settings (edition_slug,version,weeks,policy) VALUES ('replay-upgrade-test',7,'[]','yumu-mra-v1') RETURNING *",
          )
        ).rows;
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect((await pool.query("SELECT * FROM award_settings")).rows).toEqual(
          before,
        );
        expect(
          (await pool.query("SELECT * FROM mappool_replays")).rows,
        ).toEqual([]);
        expect(
          (
            await pool.query(
              "SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations",
            )
          ).rows[0].count,
        ).toBe(expectedMigrationCount);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});

describe.skipIf(!base)("Yumu award policy upgrade", () => {
  it("preserves a persisted legacy award configuration and release, including repeated migration", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(join(tmpdir(), "oclr-yumu-upgrade-test-"));
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 34,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "INSERT INTO edition_state (slug) VALUES ('legacy-rating-test')",
        );
        const weeks = [
          {
            number: 1,
            startsAt: "2026-10-01T00:00:00Z",
            endsAt: "2026-10-08T00:00:00Z",
          },
        ];
        await pool.query(
          "INSERT INTO award_settings (edition_slug,version,weeks) VALUES ('legacy-rating-test',7,$1)",
          [JSON.stringify(weeks)],
        );
        const legacy = (
          await pool.query(
            "INSERT INTO weekly_award_releases (edition_slug,week,revision,fingerprint,report,published_by) VALUES ('legacy-rating-test',1,2,'persisted-source',$1,1) RETURNING *",
            [
              JSON.stringify({
                policy: "relative-game-mean-v1",
                candidates: [{ userId: 1, performance: 1000000000 }],
                mvp: [1],
                mip: [],
                rookie: [],
              }),
            ],
          )
        ).rows[0];
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query(
              "SELECT version,weeks,policy FROM award_settings WHERE edition_slug='legacy-rating-test'",
            )
          ).rows,
        ).toEqual([{ version: 7, weeks, policy: "relative-game-mean-v1" }]);
        expect(
          (
            await pool.query(
              "SELECT * FROM weekly_award_releases WHERE edition_slug='legacy-rating-test'",
            )
          ).rows,
        ).toEqual([legacy]);
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query(
              "SELECT * FROM weekly_award_releases WHERE edition_slug='legacy-rating-test'",
            )
          ).rows,
        ).toEqual([legacy]);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});

describe.skipIf(!base)("contributor directory migration (#275)", () => {
  it("preserves the two published identities and does not recreate removed entries on repeat", async () =>
    isolated(async (pool) => {
      await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
      const { entries } = (
        await pool.query("SELECT entries FROM contributor_directory WHERE id=1")
      ).rows[0];
      expect(
        entries.map(
          ({
            name,
            osuId,
            published,
          }: {
            name: string;
            osuId: number;
            published: boolean;
          }) => ({ name, osuId, published }),
        ),
      ).toEqual([
        { name: "qi_e", osuId: 6963321, published: true },
        { name: "Muziyami", osuId: 7003013, published: true },
      ]);
      expect(
        new Set(entries.map((entry: { id: string }) => entry.id)).size,
      ).toBe(2);
      await pool.query(
        "UPDATE contributor_directory SET entries='[]', revision=1",
      );
      await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
      const insertion = readFileSync(
        "drizzle/0043_contributor_directory.sql",
        "utf8",
      )
        .split("--> statement-breakpoint")
        .at(-1)!;
      await pool.query(insertion);
      expect(
        (
          await pool.query(
            "SELECT entries,revision FROM contributor_directory WHERE id=1",
          )
        ).rows,
      ).toEqual([{ entries: [], revision: 1 }]);
      expect((await pool.query("SELECT * FROM staff_roles")).rows).toEqual([]);
    }));
});

describe.skipIf(!base)("S10 Skyline Pop appearance constraint upgrade", () => {
  it("rejects the design before 0045 and accepts it afterwards without touching history", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(
        join(tmpdir(), "oclr-skyline-migration-test-"),
      );
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 45,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "UPDATE site_settings SET default_appearance='frutiger-aero', revision=1 WHERE id=1",
        );
        const history = (
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','frutiger-aero',1) RETURNING *",
          )
        ).rows[0];
        await expect(
          pool.query(
            "UPDATE site_settings SET default_appearance='skyline-pop' WHERE id=1",
          ),
        ).rejects.toThrow();
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query(
              "SELECT default_appearance,revision FROM site_settings",
            )
          ).rows,
        ).toEqual([{ default_appearance: "frutiger-aero", revision: 1 }]);
        await expectAppearanceHistoryPreserved(pool, history);
        await pool.query(
          "UPDATE site_settings SET default_appearance='skyline-pop', revision=2 WHERE id=1",
        );
        await pool.query(
          "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('frutiger-aero','skyline-pop',2)",
        );
        await expect(
          pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('skyline-pop','unknown',3)",
          ),
        ).rejects.toThrow();
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});

describe.skipIf(!base)("S9 Glacier Blue appearance constraint upgrade", () => {
  it("rejects the design before 0046 and accepts it afterwards without touching history", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(
        join(tmpdir(), "oclr-glacier-migration-test-"),
      );
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 46,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "UPDATE site_settings SET default_appearance='skyline-pop', revision=1 WHERE id=1",
        );
        const history = (
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','skyline-pop',1) RETURNING *",
          )
        ).rows[0];
        await expect(
          pool.query(
            "UPDATE site_settings SET default_appearance='glacier-blue' WHERE id=1",
          ),
        ).rejects.toThrow();
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query(
              "SELECT default_appearance,revision FROM site_settings",
            )
          ).rows,
        ).toEqual([{ default_appearance: "skyline-pop", revision: 1 }]);
        await expectAppearanceHistoryPreserved(pool, history);
        await pool.query(
          "UPDATE site_settings SET default_appearance='glacier-blue', revision=2 WHERE id=1",
        );
        await pool.query(
          "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('skyline-pop','glacier-blue',2)",
        );
        await expect(
          pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('glacier-blue','unknown',3)",
          ),
        ).rejects.toThrow();
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});

describe.skipIf(!base)(
  "S8 Sakura Circuit appearance constraint upgrade",
  () => {
    it("rejects the design before 0047 and accepts it afterwards without touching history", async () =>
      isolated(async (pool) => {
        const folder = mkdtempSync(
          join(tmpdir(), "oclr-sakura-migration-test-"),
        );
        try {
          cpSync("drizzle", folder, { recursive: true });
          const file = join(folder, "meta/_journal.json");
          const journal = JSON.parse(readFileSync(file, "utf8"));
          journal.entries = journal.entries.filter(
            (entry: { idx: number }) => entry.idx < 47,
          );
          writeFileSync(file, JSON.stringify(journal));
          await migrate(drizzle(pool), { migrationsFolder: folder });
          await pool.query(
            "UPDATE site_settings SET default_appearance='glacier-blue', revision=1 WHERE id=1",
          );
          const history = (
            await pool.query(
              "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','glacier-blue',1) RETURNING *",
            )
          ).rows[0];
          await expect(
            pool.query(
              "UPDATE site_settings SET default_appearance='sakura-circuit' WHERE id=1",
            ),
          ).rejects.toThrow();
          await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
          expect(
            (
              await pool.query(
                "SELECT default_appearance,revision FROM site_settings",
              )
            ).rows,
          ).toEqual([{ default_appearance: "glacier-blue", revision: 1 }]);
          await expectAppearanceHistoryPreserved(pool, history);
          await pool.query(
            "UPDATE site_settings SET default_appearance='sakura-circuit', revision=2 WHERE id=1",
          );
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('glacier-blue','sakura-circuit',2)",
          );
          await expect(
            pool.query(
              "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('sakura-circuit','unknown',3)",
            ),
          ).rejects.toThrow();
        } finally {
          rmSync(folder, { recursive: true, force: true });
        }
      }));
  },
);

describe.skipIf(!base)(
  "S7 Graphite Arena appearance constraint upgrade",
  () => {
    it("rejects the design before 0048 and accepts it afterwards without touching history", async () =>
      isolated(async (pool) => {
        const folder = mkdtempSync(
          join(tmpdir(), "oclr-graphite-migration-test-"),
        );
        try {
          cpSync("drizzle", folder, { recursive: true });
          const file = join(folder, "meta/_journal.json");
          const journal = JSON.parse(readFileSync(file, "utf8"));
          journal.entries = journal.entries.filter(
            (entry: { idx: number }) => entry.idx < 48,
          );
          writeFileSync(file, JSON.stringify(journal));
          await migrate(drizzle(pool), { migrationsFolder: folder });
          await pool.query(
            "UPDATE site_settings SET default_appearance='sakura-circuit', revision=1 WHERE id=1",
          );
          const history = (
            await pool.query(
              "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','sakura-circuit',1) RETURNING *",
            )
          ).rows[0];
          await expect(
            pool.query(
              "UPDATE site_settings SET default_appearance='graphite-arena' WHERE id=1",
            ),
          ).rejects.toThrow();
          await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
          expect(
            (
              await pool.query(
                "SELECT default_appearance,revision FROM site_settings",
              )
            ).rows,
          ).toEqual([{ default_appearance: "sakura-circuit", revision: 1 }]);
          await expectAppearanceHistoryPreserved(pool, history);
          await pool.query(
            "UPDATE site_settings SET default_appearance='graphite-arena', revision=2 WHERE id=1",
          );
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('sakura-circuit','graphite-arena',2)",
          );
          await expect(
            pool.query(
              "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('graphite-arena','unknown',3)",
            ),
          ).rejects.toThrow();
        } finally {
          rmSync(folder, { recursive: true, force: true });
        }
      }));
  },
);

describe.skipIf(!base)("S6 Orbital Pulse appearance constraint upgrade", () => {
  it("rejects the design before 0050 and accepts it afterwards without touching history", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(
        join(tmpdir(), "oclr-orbital-migration-test-"),
      );
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 50,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "UPDATE site_settings SET default_appearance='graphite-arena', revision=1 WHERE id=1",
        );
        const history = (
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','graphite-arena',1) RETURNING *",
          )
        ).rows[0];
        await expect(
          pool.query(
            "UPDATE site_settings SET default_appearance='orbital-pulse' WHERE id=1",
          ),
        ).rejects.toThrow();
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query(
              "SELECT default_appearance,revision FROM site_settings",
            )
          ).rows,
        ).toEqual([{ default_appearance: "graphite-arena", revision: 1 }]);
        await expectAppearanceHistoryPreserved(pool, history);
        await pool.query(
          "UPDATE site_settings SET default_appearance='orbital-pulse', revision=2 WHERE id=1",
        );
        await pool.query(
          "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('graphite-arena','orbital-pulse',2)",
        );
        await expect(
          pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('orbital-pulse','unknown',3)",
          ),
        ).rejects.toThrow();
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});

describe.skipIf(!base)(
  "S5 Prism Overture appearance constraint upgrade",
  () => {
    it("rejects the design before 0051 and accepts it afterwards without touching history", async () =>
      isolated(async (pool) => {
        const folder = mkdtempSync(
          join(tmpdir(), "oclr-prism-migration-test-"),
        );
        try {
          cpSync("drizzle", folder, { recursive: true });
          const file = join(folder, "meta/_journal.json");
          const journal = JSON.parse(readFileSync(file, "utf8"));
          journal.entries = journal.entries.filter(
            (entry: { idx: number }) => entry.idx < 51,
          );
          writeFileSync(file, JSON.stringify(journal));
          await migrate(drizzle(pool), { migrationsFolder: folder });
          await pool.query(
            "UPDATE site_settings SET default_appearance='orbital-pulse', revision=1 WHERE id=1",
          );
          const history = (
            await pool.query(
              "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','orbital-pulse',1) RETURNING *",
            )
          ).rows[0];
          await expect(
            pool.query(
              "UPDATE site_settings SET default_appearance='prism-overture' WHERE id=1",
            ),
          ).rejects.toThrow();
          await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
          expect(
            (
              await pool.query(
                "SELECT default_appearance,revision FROM site_settings",
              )
            ).rows,
          ).toEqual([{ default_appearance: "orbital-pulse", revision: 1 }]);
          await expectAppearanceHistoryPreserved(pool, history);
          await pool.query(
            "UPDATE site_settings SET default_appearance='prism-overture', revision=2 WHERE id=1",
          );
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('orbital-pulse','prism-overture',2)",
          );
          await expect(
            pool.query(
              "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('prism-overture','unknown',3)",
            ),
          ).rejects.toThrow();
        } finally {
          rmSync(folder, { recursive: true, force: true });
        }
      }));
  },
);

describe.skipIf(!base)("S4 Azure Brush appearance constraint upgrade", () => {
  it("rejects the design before 0052 and accepts it afterwards without touching history", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(join(tmpdir(), "oclr-azure-migration-test-"));
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 52,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "UPDATE site_settings SET default_appearance='prism-overture', revision=1 WHERE id=1",
        );
        const history = (
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','prism-overture',1) RETURNING *",
          )
        ).rows[0];
        await expect(
          pool.query(
            "UPDATE site_settings SET default_appearance='azure-brush' WHERE id=1",
          ),
        ).rejects.toThrow();
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query(
              "SELECT default_appearance,revision FROM site_settings",
            )
          ).rows,
        ).toEqual([{ default_appearance: "prism-overture", revision: 1 }]);
        await expectAppearanceHistoryPreserved(pool, history);
        await pool.query(
          "UPDATE site_settings SET default_appearance='azure-brush', revision=2 WHERE id=1",
        );
        await pool.query(
          "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('prism-overture','azure-brush',2)",
        );
        await expect(
          pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('azure-brush','unknown',3)",
          ),
        ).rejects.toThrow();
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});

describe.skipIf(!base)(
  "S2 Verdant Prelude appearance constraint upgrade",
  () => {
    it("rejects the design before 0053 and accepts it afterwards without touching history", async () =>
      isolated(async (pool) => {
        const folder = mkdtempSync(
          join(tmpdir(), "oclr-verdant-migration-test-"),
        );
        try {
          cpSync("drizzle", folder, { recursive: true });
          const file = join(folder, "meta/_journal.json");
          const journal = JSON.parse(readFileSync(file, "utf8"));
          journal.entries = journal.entries.filter(
            (entry: { idx: number }) => entry.idx < 53,
          );
          writeFileSync(file, JSON.stringify(journal));
          await migrate(drizzle(pool), { migrationsFolder: folder });
          await pool.query(
            "UPDATE site_settings SET default_appearance='azure-brush', revision=1 WHERE id=1",
          );
          const history = (
            await pool.query(
              "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','azure-brush',1) RETURNING *",
            )
          ).rows[0];
          await expect(
            pool.query(
              "UPDATE site_settings SET default_appearance='verdant-prelude' WHERE id=1",
            ),
          ).rejects.toThrow();
          await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
          expect(
            (
              await pool.query(
                "SELECT default_appearance,revision FROM site_settings",
              )
            ).rows,
          ).toEqual([{ default_appearance: "azure-brush", revision: 1 }]);
          await expectAppearanceHistoryPreserved(pool, history);
          await pool.query(
            "UPDATE site_settings SET default_appearance='verdant-prelude', revision=2 WHERE id=1",
          );
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('azure-brush','verdant-prelude',2)",
          );
          await expect(
            pool.query(
              "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('verdant-prelude','unknown',3)",
            ),
          ).rejects.toThrow();
        } finally {
          rmSync(folder, { recursive: true, force: true });
        }
      }));
  },
);

describe.skipIf(!base)(
  "S1 Chromatic Origins appearance constraint upgrade",
  () => {
    it("rejects the design before 0054 and accepts it afterwards without touching history", async () =>
      isolated(async (pool) => {
        const folder = mkdtempSync(
          join(tmpdir(), "oclr-chromatic-migration-test-"),
        );
        try {
          cpSync("drizzle", folder, { recursive: true });
          const file = join(folder, "meta/_journal.json");
          const journal = JSON.parse(readFileSync(file, "utf8"));
          journal.entries = journal.entries.filter(
            (entry: { idx: number }) => entry.idx < 54,
          );
          writeFileSync(file, JSON.stringify(journal));
          await migrate(drizzle(pool), { migrationsFolder: folder });
          await pool.query(
            "UPDATE site_settings SET default_appearance='prism-overture', revision=1 WHERE id=1",
          );
          const history = (
            await pool.query(
              "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','prism-overture',1) RETURNING *",
            )
          ).rows[0];
          await expect(
            pool.query(
              "UPDATE site_settings SET default_appearance='chromatic-origins' WHERE id=1",
            ),
          ).rejects.toThrow();
          await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
          expect(
            (
              await pool.query(
                "SELECT default_appearance,revision FROM site_settings",
              )
            ).rows,
          ).toEqual([{ default_appearance: "prism-overture", revision: 1 }]);
          await expectAppearanceHistoryPreserved(pool, history);
          await pool.query(
            "UPDATE site_settings SET default_appearance='chromatic-origins', revision=2 WHERE id=1",
          );
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('prism-overture','chromatic-origins',2)",
          );
          await expect(
            pool.query(
              "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('chromatic-origins','unknown',3)",
            ),
          ).rejects.toThrow();
        } finally {
          rmSync(folder, { recursive: true, force: true });
        }
      }));
  },
);
describe.skipIf(!base)("S3 Frost Waltz appearance constraint upgrade", () => {
  it("rejects the design before 0055 and accepts it afterwards without touching history", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(join(tmpdir(), "oclr-frost-migration-test-"));
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 55,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "UPDATE site_settings SET default_appearance='verdant-prelude', revision=1 WHERE id=1",
        );
        const history = (
          await pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('default','verdant-prelude',1) RETURNING *",
          )
        ).rows[0];
        await expect(
          pool.query(
            "UPDATE site_settings SET default_appearance='frost-waltz' WHERE id=1",
          ),
        ).rejects.toThrow();
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (
            await pool.query(
              "SELECT default_appearance,revision FROM site_settings",
            )
          ).rows,
        ).toEqual([{ default_appearance: "verdant-prelude", revision: 1 }]);
        await expectAppearanceHistoryPreserved(pool, history);
        await pool.query(
          "UPDATE site_settings SET default_appearance='frost-waltz', revision=2 WHERE id=1",
        );
        await pool.query(
          "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('verdant-prelude','frost-waltz',2)",
        );
        await expect(
          pool.query(
            "INSERT INTO site_setting_events (before_appearance,after_appearance,revision) VALUES ('frost-waltz','unknown',3)",
          ),
        ).rejects.toThrow();
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});

describe.skipIf(!base)("Streaming API upgrade (#540)", () => {
  it("preserves Developer credentials, upgrades idle leases and repeats safely", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(
        join(tmpdir(), "oclr-streaming-upgrade-test-"),
      );
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 61,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "INSERT INTO users (osu_id,username) VALUES (540001,'Synthetic Streamer')",
        );
        await pool.query(
          "INSERT INTO sessions (token_hash,user_id,expires_at) VALUES ($1,540001,now()+interval '7 days')",
          ["a".repeat(64)],
        );
        await pool.query(
          "INSERT INTO staff_roles (user_id,role,granted_by) VALUES (540001,'streamer',540001)",
        );
        await pool.query(
          "INSERT INTO edition_state (slug) VALUES ('streaming-test')",
        );
        await pool.query(
          "INSERT INTO developer_api_tokens (token_hash,session_hash,user_id,origin,scopes,expires_at) VALUES ($1,$2,540001,'http://localhost:3000','[\"identity:read\"]',now()+interval '1 hour')",
          ["b".repeat(64), "a".repeat(64)],
        );
        const preserved = [
          "users",
          "sessions",
          "staff_roles",
          "developer_api_tokens",
        ];
        const state = () =>
          Promise.all(
            preserved.map(
              async (table) =>
                (await pool.query(`SELECT * FROM ${table}`)).rows,
            ),
          );
        const before = await state();
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        // #968 adds a nullable port list; every pre-existing credential field stays intact.
        expect(await state()).toEqual(
          before.map((rows, index) =>
            preserved[index] === "developer_api_tokens"
              ? rows.map((row) => ({ ...row, ports: null }))
              : rows,
          ),
        );
        await pool.query(
          "INSERT INTO streaming_api_tokens (token_hash,session_hash,user_id,edition_slug,origin,scopes,created_at,last_used_at,expires_at) VALUES ($1,$2,540001,'streaming-test','http://localhost:3001','[\"streaming:read\"]',now()-interval '2 hours',now(),now()+interval '1 hour')",
          ["c".repeat(64), "a".repeat(64)],
        );
        await expect(
          pool.query(
            "UPDATE streaming_api_tokens SET expires_at=last_used_at+interval '2 hours'",
          ),
        ).rejects.toMatchObject({ code: "23514" });
        await expect(
          pool.query(
            "UPDATE streaming_api_tokens SET scopes='[\"identity:read\"]'",
          ),
        ).rejects.toMatchObject({ code: "23514" });
        await pool.query("DELETE FROM sessions");
        expect(
          (await pool.query("SELECT * FROM streaming_api_tokens")).rows,
        ).toEqual([]);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});

describe.skipIf(!base)(
  "Schedule upgrade after candidate round planning (#591)",
  () => {
    it("preserves main's 0064 round plans while installing and replaying schedule migration 0065", async () =>
      isolated(async (pool) => {
        const folder = mkdtempSync(
          join(tmpdir(), "oclr-before-schedule-test-"),
        );
        try {
          cpSync("drizzle", folder, { recursive: true });
          const file = join(folder, "meta/_journal.json");
          const journal = JSON.parse(readFileSync(file, "utf8"));
          const predecessor = journal.entries.find(
            (entry: { idx: number }) => entry.idx === 64,
          );
          const schedule = journal.entries.find(
            (entry: { tag: string }) => entry.tag === "0065_schedule_requests",
          );
          expect(predecessor.tag).toBe("0064_mappool_candidate_rounds");
          expect(schedule.when).toBeGreaterThan(predecessor.when);
          const priorSnapshot = JSON.parse(
            readFileSync("drizzle/meta/0064_snapshot.json", "utf8"),
          );
          const nextSnapshot = JSON.parse(
            readFileSync("drizzle/meta/0065_snapshot.json", "utf8"),
          );
          expect(nextSnapshot.prevId).toBe(priorSnapshot.id);
          expect(
            nextSnapshot.tables["public.mappool_candidate_rounds"],
          ).toEqual(priorSnapshot.tables["public.mappool_candidate_rounds"]);
          journal.entries = journal.entries.filter(
            (entry: { idx: number }) => entry.idx < 65,
          );
          writeFileSync(file, JSON.stringify(journal));
          await migrate(drizzle(pool), { migrationsFolder: folder });
          const { slug, ...configuration } = edition;
          await pool.query(
            "INSERT INTO edition_state (slug,configuration) VALUES ($1,$2)",
            [slug, JSON.stringify(configuration)],
          );
          const stage = (
            await pool.query(
              "INSERT INTO tournament_stages (edition_slug,kind) VALUES ($1,'group') RETURNING id",
              [slug],
            )
          ).rows[0];
          const round = (
            await pool.query(
              "INSERT INTO tournament_rounds (edition_slug,stage_id,name,position) VALUES ($1,$2,'Synthetic round',1) RETURNING id",
              [slug, stage.id],
            )
          ).rows[0];
          const candidate = (
            await pool.query(
              "INSERT INTO mappool_candidates (edition_slug,beatmap_id,metadata,metadata_fetched_at,author_id,author_name) VALUES ($1,591001,'{}',now(),591001,'Synthetic migration author') RETURNING id",
              [slug],
            )
          ).rows[0];
          await pool.query(
            "INSERT INTO mappool_candidate_rounds (candidate_id,round_id,edition_slug) VALUES ($1,$2,$3)",
            [candidate.id, round.id, slug],
          );
          const before = (
            await pool.query("SELECT * FROM mappool_candidate_rounds")
          ).rows;
          await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
          expect(
            (await pool.query("SELECT * FROM mappool_candidate_rounds")).rows,
          ).toEqual(before);
          expect(
            (
              await pool.query(
                "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('schedule_availability','schedule_requests','schedule_events')",
              )
            ).rows,
          ).toHaveLength(3);
          const applied = (
            await pool.query(
              "SELECT * FROM drizzle.__drizzle_migrations ORDER BY id",
            )
          ).rows;
          await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
          expect(
            (
              await pool.query(
                "SELECT * FROM drizzle.__drizzle_migrations ORDER BY id",
              )
            ).rows,
          ).toEqual(applied);
          expect(
            (await pool.query("SELECT * FROM mappool_candidate_rounds")).rows,
          ).toEqual(before);
        } finally {
          rmSync(folder, { recursive: true, force: true });
        }
      }));
  },
);

describe.skipIf(!base)("Commentator and Mapper upgrade (#661)", () => {
  it("adds both roles while preserving assignments and audit history on repeat migrations", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(
        join(tmpdir(), "oclr-staff-roles-upgrade-test-"),
      );
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 68,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        await pool.query(
          "INSERT INTO users (osu_id,username) VALUES (661001,'Synthetic migration staff')",
        );
        const legacy = (
          await pool.query(
            "INSERT INTO staff_roles (user_id,role,granted_by,about_published) VALUES (661001,'designer',661001,true) RETURNING *",
          )
        ).rows;
        await pool.query(
          "INSERT INTO staff_role_events (grant_id,actor_id,target_id,role,action) VALUES ($1,661001,661001,'designer','grant')",
          [legacy[0].id],
        );
        const history = (await pool.query("SELECT * FROM staff_role_events"))
          .rows;
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect((await pool.query("SELECT * FROM staff_roles")).rows).toEqual(
          legacy,
        );
        expect(
          (await pool.query("SELECT * FROM staff_role_events")).rows,
        ).toEqual(history);
        const labels = (
          await pool.query(
            "SELECT unnest(enum_range(NULL::staff_role))::text AS role",
          )
        ).rows.map((row) => row.role);
        expect(labels.slice(-2)).toEqual(["commentator", "mapper"]);
        for (const role of ["commentator", "mapper"]) {
          const grant = (
            await pool.query(
              "INSERT INTO staff_roles (user_id,role,granted_by) VALUES (661001,$1,661001) RETURNING id",
              [role],
            )
          ).rows[0];
          await pool.query(
            "INSERT INTO staff_role_events (grant_id,actor_id,target_id,role,action) VALUES ($1,661001,661001,$2,'grant')",
            [grant.id, role],
          );
        }
        const beforeRepeat = (
          await pool.query("SELECT * FROM staff_role_events ORDER BY role")
        ).rows;
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (await pool.query("SELECT * FROM staff_role_events ORDER BY role"))
            .rows,
        ).toEqual(beforeRepeat);
        expect(
          (await pool.query("SELECT * FROM staff_roles")).rows,
        ).toHaveLength(3);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});

describe.skipIf(!base)("Multiple commentary task upgrade (#667)", () => {
  it("preserves the existing Streamer and fixture while adding independent multi-person commentary", async () =>
    isolated(async (pool) => {
      const folder = mkdtempSync(
        join(tmpdir(), "oclr-commentary-upgrade-test-"),
      );
      try {
        cpSync("drizzle", folder, { recursive: true });
        const file = join(folder, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(file, "utf8"));
        journal.entries = journal.entries.filter(
          (entry: { idx: number }) => entry.idx < 69,
        );
        writeFileSync(file, JSON.stringify(journal));
        await migrate(drizzle(pool), { migrationsFolder: folder });
        const { slug, ...configuration } = edition;
        await pool.query(
          "INSERT INTO users (osu_id,username) VALUES (667001,'Synthetic Streamer'),(667002,'Synthetic Commentator 1'),(667003,'Synthetic Commentator 2')",
        );
        await pool.query(
          "INSERT INTO edition_state (slug,configuration) VALUES ($1,$2)",
          [slug, JSON.stringify(configuration)],
        );
        const stage = (
          await pool.query(
            "INSERT INTO tournament_stages (edition_slug,kind) VALUES ($1,'knockout') RETURNING id",
            [slug],
          )
        ).rows[0];
        const round = (
          await pool.query(
            "INSERT INTO tournament_rounds (edition_slug,stage_id,name,position) VALUES ($1,$2,'Synthetic round',1) RETURNING id",
            [slug, stage.id],
          )
        ).rows[0];
        const fixture = (
          await pool.query(
            "INSERT INTO fixtures (edition_slug,round_id,label,position,time_zone) VALUES ($1,$2,'Synthetic match',1,'UTC') RETURNING *",
            [slug, round.id],
          )
        ).rows[0];
        const stream = (
          await pool.query(
            "INSERT INTO fixture_streams (fixture_id,user_id,source,assigned_by,confirmed_time_zone) VALUES ($1,667001,'self',667001,'UTC') RETURNING *",
            [fixture.id],
          )
        ).rows;
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect((await pool.query("SELECT * FROM fixtures")).rows).toEqual([
          { ...fixture, exhibition_sides: null, group_seeds: null },
        ]);
        expect(
          (await pool.query("SELECT * FROM fixture_streams")).rows,
        ).toEqual(stream);
        await pool.query(
          "INSERT INTO fixture_commentators (fixture_id,user_id,source,assigned_by,confirmed_time_zone) VALUES ($1,667002,'self',667002,'UTC'),($1,667003,'staff',667001,'UTC')",
          [fixture.id],
        );
        await expect(
          pool.query(
            "INSERT INTO fixture_commentators (fixture_id,user_id,source,assigned_by,confirmed_time_zone) VALUES ($1,667002,'self',667002,'UTC')",
            [fixture.id],
          ),
        ).rejects.toMatchObject({ code: "23505" });
        await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
        expect(
          (await pool.query("SELECT * FROM fixture_commentators")).rows,
        ).toHaveLength(2);
        expect(
          (await pool.query("SELECT * FROM fixture_streams")).rows,
        ).toEqual(stream);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }));
});
