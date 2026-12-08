import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  archiveEventMatches,
  archiveScheduleGroups,
} from "../../src/lib/archive-event-matches";
import { archiveBracket } from "../../src/lib/archive-bracket";
import {
  historicalArchiveSchema,
  recordedArchiveMatch,
} from "../../src/lib/historical-archive";
import { historicalArchive } from "../fixtures/historical-archive";

vi.mock("../../src/data/streamer-channels.json", () => ({
  default: {
    live: {},
    archive: {
      "history-test": {
        one: {
          streamer: "Historical Streamer",
          url: "https://stream.example.test/123",
        },
        alternative: {
          streamer: "Historical Streamer",
          url: "javascript:alert(1)",
        },
      },
    },
  },
}));

const href = (section: string, id?: string) =>
  `/tournaments/history/${section}/${id}`;
describe("historical schedule adapter", () => {
  it("links only the archived match and streamer with a reviewed HTTPS room", () => {
    const [recorded, alternative] = historicalArchive.matches;
    const streamer = "Historical Streamer";
    const [matched, changed, unrelated, unsafe] = archiveEventMatches(
      historicalArchive,
      [
        { ...recorded, streamer, commentators: "Historical Host · Guest" },
        { ...recorded, streamer: "Another Streamer" },
        { ...recorded, id: "other-match", streamer },
        { ...alternative, streamer },
      ],
      href,
      "Asia/Shanghai",
      "en",
    );
    expect(matched).toMatchObject({
      streamer,
      streamerUrl: "https://stream.example.test/123",
      commentators: "Historical Host · Guest",
    });
    expect(changed.streamerUrl).toBeUndefined();
    expect(unrelated.streamerUrl).toBeUndefined();
    expect(unsafe.streamerUrl).toBeUndefined();
  });

  for (const season of [7, 8, 9, 10])
    it(`preserves S${season} published evidence`, () => {
      const archive = historicalArchiveSchema.parse(
        JSON.parse(
          readFileSync(`docs/imports/s${season}-archive.json`, "utf8"),
        ),
      );
      const source = archive.matches.filter(recordedArchiveMatch);
      const matches = archiveEventMatches(
        archive,
        source,
        href,
        "Asia/Shanghai",
        "en",
      );
      expect(matches).toHaveLength(source.length);
      expect(matches.map((m) => m.stage)).toEqual(source.map((m) => m.stage));
      expect(matches.map((m) => m.score)).toEqual(source.map((m) => m.score));
      expect(matches.map((m) => m.mps)).toEqual(source.map((m) => m.mpUrls));
      expect(matches.filter((m) => m.commentators)).toHaveLength(
        source.filter((m) => m.commentators).length,
      );
      expect(matches.map((m) => m.scheduledAt ?? null)).toEqual(
        source.map((m) => m.scheduledAt),
      );
      const groups = archiveScheduleGroups(archive, null);
      expect(
        groups
          .flatMap((group) => group.rows.map((row) => [group.key, row.team.id]))
          .sort(),
      ).toEqual(archive.standings.map((row) => [row.group, row.teamId]).sort());
      expect(matches.every((m) => m.sourceRed === undefined)).toBe(true);
      if (season === 7) {
        expect(matches.every((m) => m.poolHref === undefined)).toBe(true);
        const reviewed = { ...source[0], poolId: "gs" };
        expect(
          archiveEventMatches(
            archive,
            [reviewed],
            href,
            "Asia/Shanghai",
            "en",
          )[0].poolHref,
        ).toBe(href("mappools", "gs"));
      }
      if (season === 10) expect(matches).toHaveLength(30);
    });
  it("keeps forfeits, multiple rooms, time zone and preview links without altering records", () => {
    const source = {
      ...historicalArchive.matches[0],
      score: null,
      forfeitWinner: 1 as const,
      mpUrls: ["https://osu.ppy.sh/mp/123", "https://osu.ppy.sh/mp/456"],
    };
    const matches = archiveEventMatches(
      historicalArchive,
      [source],
      (s, id) => `/preview?section=${s}&id=${id}`,
      "Asia/Shanghai",
      "en",
    );
    expect(matches[0]).toMatchObject({
      winner: 1,
      forfeit: true,
      score: null,
      mps: source.mpUrls,
      href: "/preview?section=matches&id=one",
      redHref: "/preview?section=teams&id=alpha",
    });
    expect(matches[0].time).toContain("UTC+8");
    expect(source.score).toBeNull();
  });
});

it("uses the early archive's recorded A/B matches for membership", () => {
  const archive = {
    ...historicalArchive,
    sourceUrl:
      "https://docs.google.com/spreadsheets/d/10OvY6V2_nJpmv3LekQJZw6Eo5Hy1V-ggSoOQIxIdm6I/edit",
    standings: historicalArchive.standings.map((row) => ({
      ...row,
      group: "最終排名（全賽事戰績）",
      scope: "final" as const,
    })),
    matches: historicalArchive.matches.map((row) => ({
      ...row,
      stage: "小组赛 A组",
    })),
  };
  expect(
    archiveScheduleGroups(
      archive,
      archiveBracket(archive, (id) => href("matches", id)),
    ),
  ).toEqual([
    {
      key: "A",
      name: "A",
      rows: archive.teams.map(({ id }) => ({ team: { id } })),
    },
  ]);
});

it("links verified pools within the edition and preserves unknown relationships", () => {
  const a = historicalArchiveSchema.parse(
    JSON.parse(readFileSync("docs/imports/s10-archive.json", "utf8")),
  );
  const rows = archiveEventMatches(a, a.matches, href, "Asia/Shanghai", "en");
  expect(rows.find((m) => m.id === "match-21")?.poolHref).toBe(
    href("mappools", "sf"),
  );
  expect(rows.find((m) => m.id === "match-1")?.poolHref).toBe(
    href("mappools", "gs1"),
  );
  expect(rows.find((m) => m.id === "match-6")?.poolHref).toBe(
    href("mappools", "gs2"),
  );
  const explicit = { ...a.matches[0], poolId: "gs1" };
  expect(
    archiveEventMatches(a, [explicit], href, "Asia/Shanghai", "en")[0].poolHref,
  ).toBe(href("mappools", "gs1"));
  expect(
    historicalArchiveSchema.safeParse({
      ...a,
      matches: [{ ...explicit, poolId: "missing" }],
    }).success,
  ).toBe(false);
  expect(
    archiveEventMatches(
      { ...a, sourceUrl: "https://example.com/other" },
      a.matches,
      href,
      "Asia/Shanghai",
      "en",
    ).every((m) => m.poolHref === undefined),
  ).toBe(true);
  for (const season of [8, 9]) {
    const archive = historicalArchiveSchema.parse(
      JSON.parse(readFileSync(`docs/imports/s${season}-archive.json`, "utf8")),
    );
    expect(
      archiveEventMatches(
        archive,
        archive.matches,
        href,
        "Asia/Shanghai",
        "en",
      ).every((m) => m.poolHref),
    ).toBe(true);
  }
});

it("verifies all S10 group pool assignments using exclusive played map evidence", async () => {
  const evidence = JSON.parse(
    readFileSync("src/content/s10-match-pools.json", "utf8"),
  );
  const archive = historicalArchiveSchema.parse(
    JSON.parse(readFileSync("docs/imports/s10-archive.json", "utf8")),
  );
  expect(evidence.matches).toHaveLength(20);
  for (const entry of evidence.matches) {
    const pool = archive.pools.find((p) => p.id === entry.poolId)!;
    const other = archive.pools.find(
      (p) => p.id === (entry.poolId === "gs1" ? "gs2" : "gs1"),
    )!;
    const played = new Set<number>(
      entry.games.map((g: { beatmapId: number }) => g.beatmapId),
    );
    const exclusive = pool.maps.filter(
      (m) =>
        m.beatmapId &&
        played.has(m.beatmapId) &&
        !other.maps.some((o) => o.beatmapId === m.beatmapId),
    );
    expect(exclusive.length).toBeGreaterThanOrEqual(5);
    expect(
      other.maps.filter(
        (m) =>
          m.beatmapId &&
          played.has(m.beatmapId) &&
          !pool.maps.some((p) => p.beatmapId === m.beatmapId),
      ),
    ).toHaveLength(0);
    expect(entry.complete).toBe(true);
  }
});
