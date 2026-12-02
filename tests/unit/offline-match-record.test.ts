import { describe, expect, it } from "vitest";
import { buildOfflineMatchSource } from "../../src/lib/offline-match-record";
import { statisticsSnapshotSchema } from "../../src/lib/statistics-snapshot";

const record = () => ({
  format: "oclr-match-record",
  version: 1,
  edition: "s2",
  fixtureId: "gs-test",
  match: {
    id: null,
    title: "Synthetic offline fixture",
    roomCreatedAt: "2019-06-15T17:52:13+08:00",
  },
  source: {
    kind: "organizer stream montage",
    title: "Synthetic stream capture",
    capturedOn: "2026-12-03",
  },
  teams: { blue: "e", red: "d" },
  teamNames: { e: "Synthetic E", d: "Synthetic D" },
  series: { score: { e: 2, d: 0 }, mapsKnown: 2, mapsPending: 0 },
  games: [
    {
      index: 1,
      kind: "warmup",
      beatmapId: 1001,
      title: "Warmup",
      dataStatus: "complete",
      scores: [
        { osuId: 11, currentName: "Alpha", team: "e", score: 1000 },
        { osuId: 12, currentName: "Bravo", team: "d", score: 900 },
      ],
    },
    {
      index: 2,
      kind: "match",
      seriesMap: 1,
      beatmapId: 1002,
      title: "Scored map",
      dataStatus: "partial",
      scores: [
        // The same exact recorded name identifies Alpha elsewhere in the record.
        { osuId: null, currentName: "Alpha", team: "e", score: 2000 },
        { osuId: 12, currentName: "Bravo", team: "d", score: 1500 },
      ],
    },
    {
      index: 3,
      kind: "match",
      seriesMap: 2,
      beatmapId: 1003,
      title: "Winner-only map",
      dataStatus: "winner-only",
      scores: [],
    },
  ],
});

function build(input: ReturnType<typeof record> = record()) {
  return buildOfflineMatchSource({
    record: input,
    editionSlug: "s2",
    fixtureId: "gs-test",
    mpId: 52633792,
    coveredMpIds: [52633792],
    fixtureStartTime: "2019-06-15T18:00:00+08:00",
  });
}

describe("offline organizer match records", () => {
  it("marks the source as offline evidence and never as a provider response", () => {
    const { source, provenance } = build();
    expect(source.apiVersion).toBe("offline");
    expect(source.match.id).toBe(52633792);
    expect(source.events).toEqual([]);
    expect(source.firstEventId).toBe(0);
    expect(source.latestEventId).toBe(0);
    expect(source.pages).toBe(1);
    expect(source.complete).toBe(true);
    expect(provenance).toMatchObject({
      kind: "offline",
      evidence: "organizer stream montage",
      capturedOn: "2026-12-03",
      coveredMpIds: [52633792],
    });
    expect(provenance.recordHash).toMatch(/^[a-f0-9]{64}$/);
    expect(source.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(source.warnings).toContain(
      "Offline source reconstructed from organizer evidence; this is not an osu! MP response.",
    );
  });

  it("keeps unselectable games visible and resolves only exact recorded names", () => {
    const { source } = build();
    const warmup = source.games.find((game) => game.beatmapId === 1001)!;
    expect(warmup.problems).toContain(
      "Warmup games are retained for context only.",
    );
    const scored = source.games.find((game) => game.beatmapId === 1002)!;
    expect(scored.scores.map((score) => score.osuId)).toEqual([11, 12]);
    expect(scored.problems).toEqual([]);
    const winnerOnly = source.games.find((game) => game.beatmapId === 1003)!;
    expect(winnerOnly.scores).toEqual([]);
    expect(winnerOnly.problems).toContain(
      "Game score records are missing or unsupported.",
    );
    expect(new Set(source.games.map((game) => game.id)).size).toBe(
      source.games.length,
    );
  });

  it("validates only through the offline provenance boundary", () => {
    const { source } = build();
    const scoredGame = source.games.find((game) => game.beatmapId === 1002)!;
    const snapshot = {
      archiveKey: "a".repeat(64),
      source,
      poolId: "",
      included: [scoredGame.id],
    };
    expect(statisticsSnapshotSchema.safeParse(snapshot).success).toBe(true);
    expect(
      statisticsSnapshotSchema.safeParse({
        ...snapshot,
        source: { ...source, apiVersion: "20220705" },
      }).success,
    ).toBe(false);
    expect(
      statisticsSnapshotSchema.safeParse({
        ...snapshot,
        source: {
          ...source,
          provenance: {
            ...source.provenance!,
            coveredMpIds: [999],
          },
        },
      }).success,
    ).toBe(false);
  });

  it("rejects mismatched editions, fixtures and coverage", () => {
    for (const input of [
      { ...record(), edition: "s7" },
      { ...record(), fixtureId: "gs-other" },
    ])
      expect(() => build(input)).toThrow();
    expect(() =>
      buildOfflineMatchSource({
        record: record(),
        editionSlug: "s2",
        fixtureId: "gs-test",
        mpId: 52633792,
        coveredMpIds: [111],
      }),
    ).toThrow();
  });
});
