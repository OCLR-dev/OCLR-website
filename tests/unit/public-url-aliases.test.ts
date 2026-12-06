import { afterEach, expect, it, vi } from "vitest";
import { frontendResource } from "../../src/lib/frontend-resource";
import { publicFixtureForPage } from "../../src/lib/public-competition";
import {
  publicMappoolHref,
  publicMappoolReferences,
  publicMatchHref,
  publicMatchReferences,
} from "../../src/lib/public-url-aliases";

vi.mock("../../src/lib/frontend-resource", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/frontend-resource")>()),
  frontendResource: vi.fn(),
}));

const matchId = "82f73372-cdd6-476a-90ec-7fd0a6259c6d";
const poolId = "2e0734a8-1373-4fb6-afb5-a94989acb2ba";
const match = { id: matchId, label: "A · 9" };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("uses the saved match code and preserves stored IDs", () => {
  const matches = publicMatchReferences([match, { id: "old-final", label: "GF1" }]);
  expect(publicMatchHref("s11", matches.referenceFor(matchId)))
    .toBe("/tournaments/s11/matches/A9");
  expect(matches.resolve("A9")).toBe(matchId);
  expect(matches.resolve("a9")).toBe(matchId);
  expect(matches.resolve(matchId)).toBe(matchId);
  expect(matches.resolve("old-final")).toBe("old-final");
  expect(matches.referenceFor("old-final")).toBe("GF1");
});

it("keeps the IDs when match codes collide with each other or a legacy ID", () => {
  const matches = publicMatchReferences([
    match,
    { id: "duplicate", label: "a9" },
    { id: "W1", label: "Historic match" },
    { id: "new", label: "W1" },
  ]);
  expect(matches.resolve("A9")).toBeUndefined();
  expect(matches.referenceFor(matchId)).toBe(matchId);
  expect(matches.referenceFor("duplicate")).toBe("duplicate");
  expect(matches.resolve("W1")).toBe("W1");
  expect(matches.referenceFor("new")).toBe("new");
});

it("links to a stage's only pool and distinguishes multiple pools by name and round", () => {
  const groupPool = { id: poolId, name: "Mappool", stage: "group", roundName: "Week 1" } as const;
  const single = publicMappoolReferences([groupPool]);
  expect(publicMappoolHref("s11", single.referenceFor(poolId)))
    .toBe("/tournaments/s11/mappools?pool=group-stage");
  expect(single.resolve("group-stage")).toBe(poolId);
  expect(single.resolve(poolId)).toBe(poolId);

  const multiple = publicMappoolReferences([
    groupPool,
    { ...groupPool, id: "second-pool", roundName: "Week 2" },
    { ...groupPool, id: "third-pool", name: "Week 3 Pool" },
  ]);
  expect(multiple.resolve("week-1-mappool")).toBe(poolId);
  expect(multiple.resolve("week-2-mappool")).toBe("second-pool");
  expect(multiple.resolve("week-3-pool")).toBe("third-pool");
  expect(multiple.resolve("mappool")).toBeUndefined();
  expect(multiple.resolve(poolId)).toBe(poolId);
});

it("passes the resolved fixture ID to the remote read resource and skips unknown codes", async () => {
  vi.stubEnv("OCLR_DATA_SOURCE", "remote");
  const read = vi.mocked(frontendResource);
  const fixture = { ...match, status: "ended", scheduledAt: null, result: null };
  read.mockImplementation(async (resource) =>
    resource === "publicCompetition" ? { fixtures: [fixture] } : fixture,
  );

  expect(await publicFixtureForPage("s11", "A9")).toMatchObject({ id: matchId });
  expect(read.mock.calls).toEqual([
    ["publicCompetition", { slug: "s11" }],
    ["publicFixture", { slug: "s11", id: matchId }],
  ]);
  read.mockClear();
  expect(await publicFixtureForPage("s11", matchId)).toMatchObject({ id: matchId });
  expect(read.mock.calls).toEqual([["publicFixture", { slug: "s11", id: matchId }]]);
  read.mockClear();
  expect(await publicFixtureForPage("s11", "B99")).toBeNull();
  expect(read.mock.calls).toEqual([["publicCompetition", { slug: "s11" }]]);
});
