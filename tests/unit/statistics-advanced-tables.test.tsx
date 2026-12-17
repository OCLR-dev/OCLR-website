import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import en from "../../messages/en";
import {
  StatisticsBeatmapPlayerScores,
  StatisticsBeatmapTeamScores,
  StatisticsMappoolScores,
  StatisticsPlacementMatrix,
} from "../../src/components/statistics-advanced-tables";
import type { EventScore } from "../../src/lib/event-statistics";
import {
  buildBeatmapArtMap,
  buildBeatmapPlayerRows,
  buildBeatmapTeamRows,
  buildMappoolScoreSections,
  buildPlacementMatrix,
  type StatisticsPool,
} from "../../src/lib/statistics-tables-model";

const samplePools: StatisticsPool[] = [
  {
    id: "pool-gs",
    roundId: "r-gs",
    name: "Group Stage Pool",
    stage: "group",
    fmMode: null,
    mappackUrl: null,
    entries: [
      {
        id: "e-nm1",
        poolId: "pool-gs",
        beatmapId: 1001,
        category: "NM",
        position: 1,
        downloadMirror: null,
        metadata: {
          setId: 5001,
          title: "Fatima",
          artist: "Ito Kanako",
          difficulty: "El Psy Congroo",
          mapper: "sanairrt",
          stars: 6.4,
          bpm: 179,
          duration: 238,
          cs: 4.1,
          ar: 9.2,
          od: 9.0,
          hp: 5.0,
        },
      },
      {
        id: "e-hd1",
        poolId: "pool-gs",
        beatmapId: 1002,
        category: "HD",
        position: 1,
        downloadMirror: null,
        metadata: {
          setId: 5002,
          title: "NightTheater",
          artist: "*wakadori",
          difficulty: "Ducky-'s Extra",
          mapper: "Ducky-",
          stars: 6.5,
          bpm: 182,
          duration: 210,
          cs: 4.0,
          ar: 9.3,
          od: 9.0,
          hp: 5.0,
        },
      },
      {
        id: "e-tb",
        poolId: "pool-gs",
        beatmapId: 1009,
        category: "TB",
        position: 1,
        downloadMirror: null,
        metadata: {
          setId: 5009,
          title: "Picture Perfect Love",
          artist: "m-flo",
          difficulty: "Tiebreaker",
          mapper: "mapper",
          stars: 6.8,
          bpm: 185,
          duration: 310,
          cs: 4.0,
          ar: 9.4,
          od: 9.0,
          hp: 5.0,
        },
      },
    ],
  } as unknown as StatisticsPool,
];

const sampleScores: EventScore[] = [
  {
    osuId: 101,
    teamId: "t-a",
    player: "Alice",
    team: "Alpha",
    round: "Group Stage",
    roundId: "r-gs",
    slot: "NM1",
    title: "Fatima",
    mapId: 1001,
    score: 900_000,
    accuracy: 0.992,
    combo: 1200,
    mods: "NF",
    mp: 123456,
    game: "g1",
    fixture: "f1",
    fixtureLabel: "A-1",
  },
  {
    osuId: 102,
    teamId: "t-a",
    player: "Bob",
    team: "Alpha",
    round: "Group Stage",
    roundId: "r-gs",
    slot: "NM1",
    title: "Fatima",
    mapId: 1001,
    score: 700_000,
    accuracy: 0.98,
    combo: 900,
    mods: "NF",
    mp: 123456,
    game: "g1",
    fixture: "f1",
    fixtureLabel: "A-1",
  },
  {
    osuId: 201,
    teamId: "t-b",
    player: "Carol",
    team: "Beta",
    round: "Group Stage",
    roundId: "r-gs",
    slot: "NM1",
    title: "Fatima",
    mapId: 1001,
    score: 650_000,
    accuracy: 0.975,
    combo: 800,
    mods: "NF",
    mp: 123456,
    game: "g1",
    fixture: "f1",
    fixtureLabel: "A-1",
  },
  {
    osuId: 101,
    teamId: "t-a",
    player: "Alice",
    team: "Alpha",
    round: "Group Stage",
    roundId: "r-gs",
    slot: "NM1",
    title: "Fatima",
    mapId: 1001,
    score: 820_000,
    accuracy: 0.988,
    combo: 1100,
    mods: "NF",
    mp: 123999,
    game: "g2",
    fixture: "f2",
    fixtureLabel: "A-2",
  },
  {
    osuId: 101,
    teamId: "t-a",
    player: "Alice",
    team: "Alpha",
    round: "Group Stage",
    roundId: "r-gs",
    slot: "HD1",
    title: "NightTheater",
    mapId: 1002,
    score: 950_000,
    accuracy: 0.995,
    combo: 1400,
    mods: "HD NF",
    mp: 123456,
    game: "g3",
    fixture: "f1",
    fixtureLabel: "A-1",
  },
];

describe("statistics advanced tables models", () => {
  it("builds mappool score sections including unplayed tiebreakers", () => {
    const sections = buildMappoolScoreSections({
      pools: samplePools,
      scores: sampleScores,
    });
    expect(sections).toHaveLength(1);
    expect(sections[0].matchCount).toBe(2);
    expect(sections[0].rows.map((r) => r.slot)).toEqual(["NM1", "HD1", "TB"]);
    expect(sections[0].rows[0].bestPlayer?.username).toBe("Alice");
    expect(sections[0].rows[0].bestTeam?.score).toBe(1_600_000);
    expect(sections[0].rows[2].playCount).toBe(0);
    expect(sections[0].rows[2].bestPlayer).toBeNull();
  });

  it("marks personal bests accurately in all-plays player rows", () => {
    const art = buildBeatmapArtMap(samplePools);
    const rows = buildBeatmapPlayerRows(sampleScores, art);
    const aliceNm1 = rows.filter((r) => r.osuId === 101 && r.slot === "NM1");
    expect(aliceNm1).toHaveLength(2);
    expect(aliceNm1.find((r) => r.score === 900_000)?.isPb).toBe(true);
    expect(aliceNm1.find((r) => r.score === 820_000)?.isPb).toBe(false);
  });

  it("aggregates team map scores into one row per team game with opponent margin and sorted roster", () => {
    const art = buildBeatmapArtMap(samplePools);
    const rows = buildBeatmapTeamRows(sampleScores, art);
    const alphaG1 = rows.find((r) => r.teamId === "t-a" && r.total === 1_600_000);
    expect(alphaG1).toBeDefined();
    expect(alphaG1?.opponent).toBe("Beta");
    expect(alphaG1?.margin).toBe(950_000);
    expect(alphaG1?.outcome).toBe("win");
    expect(alphaG1?.roster.map((m) => m.player)).toEqual(["Alice", "Bob"]);

    // Filtering by Beta retains Alpha as opponent and negative margin
    const betaFiltered = buildBeatmapTeamRows(sampleScores, art, "t-b");
    expect(betaFiltered).toHaveLength(1);
    expect(betaFiltered[0].opponent).toBe("Alpha");
    expect(betaFiltered[0].margin).toBe(-950_000);
    expect(betaFiltered[0].outcome).toBe("loss");
  });

  it("computes placement matrix with global ranks, category scoping, and minMaps threshold", () => {
    const full = buildPlacementMatrix({
      eligibleScores: sampleScores,
      mode: "player",
    });
    expect(full.maps.map((m) => m.slot)).toEqual(["NM1", "HD1"]);
    const alice = full.rows.find((r) => r.osuId === 101);
    expect(alice?.mapsPlayed).toBe(2);
    expect(alice?.firstPlaceCount).toBe(2);
    expect(alice?.avgPlacement).toBe(1);

    const thresholded = buildPlacementMatrix({
      eligibleScores: sampleScores,
      mode: "player",
      minMaps: 2,
    });
    expect(thresholded.rows.map((r) => r.name)).toEqual(["Alice"]);

    // Team filter keeps global rank (#3 for Carol on NM1)
    const betaOnly = buildPlacementMatrix({
      eligibleScores: sampleScores,
      mode: "player",
      teamFilter: "t-b",
    });
    expect(betaOnly.rows).toHaveLength(1);
    expect(betaOnly.rows[0].avgPlacement).toBe(3);
  });
});

describe("statistics advanced tables SSR", () => {
  const wrap = (node: React.ReactNode) =>
    renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        {node}
      </NextIntlClientProvider>,
    );

  it("renders all five modernized views cleanly", () => {
    const mappoolsHtml = wrap(
      <StatisticsMappoolScores
        stages={["group"]}
        pools={samplePools}
        scores={sampleScores}
        edition="s11"
      />,
    );
    expect(mappoolsHtml).toContain("Group Stage Pool");
    expect(mappoolsHtml).toContain("Overview");
    expect(mappoolsHtml).toContain("Player records");
    expect(mappoolsHtml).toContain("Team records");

    const playerHtml = wrap(
      <StatisticsBeatmapPlayerScores
        plays={sampleScores}
        pools={samplePools}
        edition="s11"
      />,
    );
    expect(playerHtml).toContain("Personal bests only");
    expect(playerHtml).toContain("Alice");

    const teamHtml = wrap(
      <StatisticsBeatmapTeamScores
        eligibleScores={sampleScores}
        pools={samplePools}
        edition="s11"
      />,
    );
    expect(teamHtml).toContain("Alpha");
    expect(teamHtml).toContain("vs Beta");
    expect(teamHtml).toContain("+950,000");
    // No EX games in sampleScores -> EX mode switcher stays hidden
    expect(teamHtml).not.toContain('aria-label="Match mode"');

    // When EX games exist, buildBeatmapTeamRows marks exMode and the toolbar shows the 3-state switcher + EX badge
    const withExScores: EventScore[] = [
      ...sampleScores,
      {
        osuId: 101,
        teamId: "t-a",
        player: "Alice",
        team: "Alpha",
        round: "Group Stage",
        roundId: "r-gs",
        slot: "HD1",
        title: "NightTheater",
        mapId: 1002,
        score: 880_000,
        accuracy: 0.99,
        combo: 1200,
        mods: "HD NF",
        mp: 123456,
        exMode: true,
        game: "g-ex-1",
        fixture: "f1",
        fixtureLabel: "A-1",
      },
    ];
    const exRows = buildBeatmapTeamRows(
      withExScores,
      buildBeatmapArtMap(samplePools),
    );
    expect(exRows.filter((r) => r.exMode)).toHaveLength(1);
    const teamWithExHtml = wrap(
      <StatisticsBeatmapTeamScores
        eligibleScores={withExScores}
        pools={samplePools}
        edition="s11"
      />,
    );
    expect(teamWithExHtml).toContain('aria-label="Match mode"');
    expect(teamWithExHtml).toContain(">Regular<");
    expect(teamWithExHtml).toContain(">EX<");
    expect(teamWithExHtml).toContain('title="EX mode"');

    const matrixHtml = wrap(
      <StatisticsPlacementMatrix
        eligibleScores={sampleScores}
        mode="player"
        edition="s11"
      />,
    );
    expect(matrixHtml).toContain("Rank + Score");
    expect(matrixHtml).toContain("Rank heatmap");
    expect(matrixHtml).toContain("#1");
  });
});
