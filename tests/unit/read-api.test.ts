import { describe, expect, it, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { collectionPage, readApiRoute } from "../../src/lib/read-api";
import { readApiSpecification } from "../../src/lib/read-api-openapi";
import { readOperations, readSchemas } from "../../src/lib/read-api-operations";
import { editionSchema } from "../../src/lib/editions";
import { edition } from "../fixtures/edition";
import { historicalArchive } from "../fixtures/historical-archive";
import {
  historicalTournamentOverview,
  historicalPlayerModel,
} from "../../src/lib/public-read-models";
import { normalizeOsuProfile } from "../../src/lib/osu-profile-model";
import { profileResponse } from "../fixtures/osu-profile";
import { projectSavedPlayerProfile } from "../../src/lib/player-profiles";
import { informationPreview } from "../../src/lib/tournament-information";

afterEach(() => vi.unstubAllEnvs());
describe("versioned read contract", () => {
  it("allows short shared caching and revalidation of the canonical anonymous OpenAPI document", async () => {
    const origin = "https://oclr.example.test";
    vi.stubEnv("APP_URL", origin);
    const url = origin + "/api/v1/openapi.json";
    const request = (init?: RequestInit) =>
      readApiRoute(new Request(url, init));
    const policy = "public, max-age=0, s-maxage=30, must-revalidate";
    const get = await request();
    expect(get.status).toBe(200);
    expect(get.headers.get("cache-control")).toBe(policy);
    expect(await get.json()).toMatchObject({ openapi: "3.1.0" });
    const etag = get.headers.get("etag");
    expect(etag).toMatch(/^W\/"[a-f0-9]{64}"$/);
    const head = await request({ method: "HEAD" });
    expect(head.status).toBe(200);
    expect(head.headers.get("cache-control")).toBe(policy);
    expect(head.headers.get("etag")).toBe(etag);
    expect(await head.text()).toBe("");
    const conditional = await request({
      headers: { "if-none-match": etag! },
    });
    expect(conditional.status).toBe(304);
    expect(conditional.headers.get("cache-control")).toBe(policy);
    expect(conditional.headers.get("etag")).toBe(etag);
    expect(await conditional.text()).toBe("");

    for (const [headers, status] of [
      [{ cookie: "oclr_session=synthetic" }, 200],
      [{ authorization: "Basic synthetic" }, 401],
      [{ origin: "https://outside.example.test" }, 403],
    ] as const) {
      const scoped = await request({
        headers: { ...headers, "if-none-match": etag! },
      });
      expect(scoped.status).toBe(status);
      expect(scoped.headers.get("cache-control")).toBe("no-store");
    }
    const query = await readApiRoute(new Request(url + "?anything=1"));
    expect(query.status).toBe(400);
    expect(query.headers.get("cache-control")).toBe("no-store");
  });
  it("keeps the checked-in OpenAPI document generated from runtime schemas and issue-linked operations", () => {
    const specification = readApiSpecification();
    expect(
      JSON.parse(readFileSync("docs/read-api.openapi.json", "utf8")),
    ).toEqual(JSON.parse(JSON.stringify(specification)));
    expect(specification.openapi).toBe("3.1.0");
    expect(new Set(readOperations.map((operation) => operation.id)).size).toBe(
      readOperations.length,
    );
    for (const operation of readOperations) {
      expect(operation.issues).toContain(269);
      expect(readSchemas[operation.schema]).toBeDefined();
      expect(specification.paths[`/api/v1${operation.path}`]).toBeDefined();
    }
  });
  it("returns every item through bounded stable pages, rejects duplicate versions and detects changes", () => {
    const records = Array.from({ length: 137 }, (_, id) => ({ id }));
    const first = collectionPage(
      records,
      new URLSearchParams({ pageSize: "50" }),
    );
    const version = first.meta!.pagination!.collectionVersion;
    const second = collectionPage(
      records,
      new URLSearchParams({ page: "2", pageSize: "50", version }),
    );
    const last = collectionPage(
      records,
      new URLSearchParams({ page: "3", pageSize: "50", version }),
    );
    expect([...first.data, ...second.data, ...last.data]).toEqual(records);
    expect(last.meta!.pagination!.nextPage).toBeNull();
    expect(() =>
      collectionPage(records, new URLSearchParams({ page: "2" })),
    ).toThrow();
    expect(() =>
      collectionPage(
        [...records, { id: 200 }],
        new URLSearchParams({ page: "2", version }),
      ),
    ).toThrow();
    for (const pageSize of ["0", "101", "-1", "NaN"])
      expect(() =>
        collectionPage(records, new URLSearchParams({ pageSize })),
      ).toThrow();
  });
  it("preserves empty and out-of-range pages and rejects oversized collections", () => {
    const empty = collectionPage([], new URLSearchParams());
    expect(empty.data).toEqual([]);
    expect(empty.meta?.pagination).toMatchObject({
      total: 0,
      totalPages: 0,
      nextPage: null,
    });
    const single = collectionPage([{ id: 1 }], new URLSearchParams());
    const beyond = collectionPage(
      [{ id: 1 }],
      new URLSearchParams({
        page: "2",
        version: single.meta!.pagination!.collectionVersion,
      }),
    );
    expect(beyond.data).toEqual([]);
    expect(beyond.meta?.pagination).toMatchObject({
      total: 1,
      totalPages: 1,
      nextPage: null,
    });
    expect(() =>
      collectionPage(Array(10_001).fill(1), new URLSearchParams()),
    ).toThrow(/at most 10,000/);
  });
  it("uses historical identities, Captain/Tier 0 and authoritative counts without present-day profile data", () => {
    const historic = editionSchema.parse({
      ...edition,
      slug: historicalArchive.editionSlug,
      status: "completed",
      registration: null,
      archive: historicalArchive,
    });
    const source = {
      kind: "historical_archive" as const,
      revision: 2,
      updatedAt: null,
      capturedOn: historicalArchive.capturedOn,
    };
    const model = historicalPlayerModel(historic, historicalArchive, source);
    expect(model.map((player) => player.osuId)).toEqual(
      historicalArchive.players.map((player) => player.osuId),
    );
    expect(model[0]).toMatchObject({
      tier: 0,
      tierLabel: "Captain",
      role: "captain",
      statistics: { pp: null, state: "not_recorded" },
    });
    expect(
      historicalTournamentOverview(historic, historicalArchive).counts.players,
    ).toBe(model.length);
  });
  it("whitelists saved profiles, keeps valid PP zero and rejects wrong identities/rulesets", () => {
    const profile = normalizeOsuProfile(
      {
        ...profileResponse,
        statistics: { ...profileResponse.statistics, global_rank: null, pp: 0 },
      },
      profileResponse.id,
      "osu",
    );
    const snapshot = {
      profile: { ...profile, privateContact: "forbidden" },
      stale: true,
      notice: null,
    };
    const projected = projectSavedPlayerProfile(
      snapshot,
      profile.osuId,
      "osu",
    )!;
    expect(projected.profile.statistics.pp).toBe(0);
    expect(projected.profile).not.toHaveProperty("privateContact");
    expect(
      projectSavedPlayerProfile(snapshot, profile.osuId + 1, "osu"),
    ).toBeNull();
    expect(
      projectSavedPlayerProfile(snapshot, profile.osuId, "mania"),
    ).toBeNull();
  });
  it("only selects the explicit development preview outside production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(informationPreview("dev-s11")).toBeNull();
    vi.stubEnv("NODE_ENV", "development");
    expect(informationPreview("dev-s11")).not.toBeNull();
    expect(informationPreview("s11")).toBeNull();
  });
});
