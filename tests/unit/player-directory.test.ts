import { describe, expect, it } from "vitest";
import {
  directoryErrors,
  directoryOptions,
  directoryPlayersCsv,
  directoryState,
  selectDirectoryPlayers,
  type DirectoryPlayer,
} from "../../src/lib/player-directory";

const alpha = { id: "alpha", name: "Published Alpha" };
const beta = { id: "beta", name: "Published Beta" };
const players: DirectoryPlayer[] = [
  {
    id: 4,
    name: "Bravo",
    teams: [beta],
    roles: ["player"],
    rank: null,
    pp: null,
  },
  {
    id: 3,
    name: "Alpha",
    aliases: ["Former Name"],
    teams: [alpha],
    roles: ["player", "coach"],
    rank: 100,
    pp: 20,
  },
  {
    id: 2,
    name: "alpha",
    teams: [alpha],
    roles: ["captain"],
    rank: 100,
    pp: 20,
  },
  { id: 1, name: "Zulu", teams: [], roles: ["player"], rank: 1000, pp: 0 },
  {
    id: 5,
    name: "Echo",
    teams: [],
    roles: ["free_agent"],
    freeAgent: true,
    rank: 0,
    pp: null,
  },
];
const state = (query = "") => directoryState(new URLSearchParams(query));
const ids = (query: string, source = players, teamOrder?: string[]) =>
  selectDirectoryPlayers(source, state(query), teamOrder).map((p) => p.id);

describe("complete public player directory selection", () => {
  it("retains default source order and never paginates", () => {
    expect(ids("")).toEqual([4, 3, 2, 1, 5]);
    const many = Array.from({ length: 101 }, (_, i) => ({
      ...players[0],
      id: i + 1,
    }));
    expect(ids("", many)).toHaveLength(101);
  });
  it("sorts names and raw rank with ascending UID ties and missing values always last", () => {
    expect(ids("sort=name-asc")).toEqual([2, 3, 4, 5, 1]);
    expect(ids("sort=name-desc")).toEqual([1, 5, 4, 2, 3]);
    expect(ids("sort=rank-asc")).toEqual([2, 3, 1, 4, 5]);
    expect(ids("sort=rank-desc")).toEqual([1, 2, 3, 4, 5]);
    expect(ids("sort=pp-asc")).toEqual([1, 2, 3, 4, 5]);
    expect(ids("sort=pp-desc")).toEqual([2, 3, 1, 4, 5]);
  });
  it("maps legacy PP links to the corresponding rank direction", () => {
    expect(state("sort=pp-desc").sort).toBe("rank-asc");
    expect(state("sort=pp-asc").sort).toBe("rank-desc");
    const differingSnapshots = [
      { ...players[0], rank: 10, pp: 10 },
      { ...players[1], rank: 20, pp: 20 },
    ];
    expect(ids("sort=pp-desc", differingSnapshots)).toEqual([4, 3]);
    expect(ids("sort=pp-asc", differingSnapshots)).toEqual([3, 4]);
  });
  it("combines aliases, public team names, identities and data filters", () => {
    expect(ids("q=FORMER&team=alpha&role=coach")).toEqual([3]);
    expect(ids("q=Published+Alpha")).toEqual([3, 2]);
    expect(ids("q=3")).toEqual([3]);
    expect(ids("team=free_agent")).toEqual([5]);
    expect(ids("team=private-team")).toEqual([]);
  });
  it("ignores removed presence filters in legacy URLs", () => {
    expect(ids("ranked=1&hasPp=1")).toEqual(ids(""));
    expect(directoryErrors(state("ranked=yes&hasPp=invalid"))).toEqual([]);
  });
  it("uses inclusive ranges, includes PP zero, excludes unavailable values", () => {
    expect(ids("rankMin=100&rankMax=100&ppMin=20&ppMax=20")).toEqual([3, 2]);
    expect(ids("ppMin=0&ppMax=0")).toEqual([1]);
    expect(ids("ppMax=20")).toEqual([3, 2, 1]);
    expect(ids("rankMax=1000")).toEqual([3, 2, 1]);
  });
  it("combines o!TR ranges with team filters and sorts missing ratings last", () => {
    const rated = players.map((player) => ({
      ...player,
      otr: { 1: 1600, 2: 1572.48, 3: 1572.48, 5: 0 }[player.id],
    }));
    expect(directoryOptions(rated).otr).toBe(true);
    expect(ids("sort=otr-desc", rated)).toEqual([1, 2, 3, 5, 4]);
    expect(ids("sort=otr-asc", rated)).toEqual([5, 2, 3, 1, 4]);
    expect(
      ids("team=alpha&otrMin=1572.48&otrMax=1572.48&sort=otr-desc", rated),
    ).toEqual([2, 3]);
    expect(ids("otrMax=0", rated)).toEqual([5]);
  });
  it("combines SIP and ETX ranges and orders unscored players last", () => {
    const rated = [
      { ...players[0], sip: 5200, etx: 6.1 },
      { ...players[1], sip: 5500, etx: 6.1 },
      { ...players[2], sip: -2563, etx: 5.5 },
      players[3],
    ];
    expect(ids("sort=sip-desc", rated)).toEqual([3, 4, 2, 1]);
    expect(ids("sort=etx-asc", rated)).toEqual([2, 3, 4, 1]);
    expect(ids("sipMin=5200&etxMax=6.1&sort=sip-asc", rated)).toEqual([4, 3]);
    expect(ids("sipMax=-1", rated)).toEqual([2]);
  });
  it.each([
    "rankMin=2&rankMax=1",
    "rankMin=0",
    "rankMax=1.2",
    "ppMin=-1",
    "ppMax=NaN",
    "ppMax=Infinity",
    "ppMin=0x10",
    "ppMin=1e3",
    "otrMin=-1",
    "otrMin=1600&otrMax=1500",
    "sort=bad",
    "group=bad",
  ])("rejects invalid URL input: %s", (query) => {
    expect(directoryErrors(state(query)).length).toBeGreaterThan(0);
    expect(ids(query)).toEqual([]);
  });
  it("merges public historical facts by UID without losing roles, teams or names", () => {
    const source = [
      ...players,
      {
        ...players[1],
        name: "Historical Name",
        roles: ["captain"],
        teams: [beta],
      },
    ];
    expect(ids("role=captain&team=beta&q=Historical", source)).toEqual([3]);
    expect(ids("", source)).toHaveLength(5);
  });
  it("uses published team order and places teamless players last while sorting within groups", () => {
    const [bravo, alphaPlayer, alphaCaptain, zulu, freeAgent] = players;
    const source = [freeAgent, bravo, zulu, alphaPlayer, alphaCaptain];
    const teamOrder = [alpha.id, beta.id];
    expect(ids("group=team&sort=rank-desc", source, teamOrder)).toEqual([
      2, 3, 4, 1, 5,
    ]);
    expect(ids("group=team&role=player", source, teamOrder)).toEqual([3, 4, 1]);
    expect(ids("group=team", source)).toEqual([4, 3, 2, 5, 1]);
  });
  it("ignores old group values for a flat directory and honors other filters", () => {
    const flat = directoryState(
      new URLSearchParams("group=team&sort=rank-desc&team=alpha"),
      { grouping: false },
    );
    expect(flat.group).toBe("list");
    expect(selectDirectoryPlayers(players, flat).map(({ id }) => id)).toEqual([
      2, 3,
    ]);
    expect(
      directoryErrors(
        directoryState(new URLSearchParams("group=cards"), { grouping: false }),
      ),
    ).toEqual([]);
  });
  it("only offers facts found in the complete public source", () => {
    expect(directoryOptions(players).teams).toEqual([beta, alpha]);
    expect(
      directoryOptions(players, ["absent", alpha.id, beta.id]).teams,
    ).toEqual([alpha, beta]);
    expect(directoryOptions([players[0]])).toMatchObject({
      rank: false,
      pp: false,
      otr: false,
      freeAgent: false,
    });
    expect(directoryOptions([players[3]])).toMatchObject({
      rank: true,
      pp: true,
      freeAgent: false,
    });
    expect(directoryOptions([])).toEqual({
      teams: [],
      roles: [],
      rank: false,
      pp: false,
      otr: false,
      sip: false,
      etx: false,
      freeAgent: false,
    });
  });
});

it("exports each public player once by username with raw ratings and blank missing values", () => {
  const [bravo, alpha, lowerAlpha, zulu, echo] = players;
  const exported = directoryPlayersCsv([
    zulu,
    bravo,
    { ...alpha, pp: 20.125, otr: 1572.48, sip: -2563.25, etx: 6.1 },
    lowerAlpha,
    { ...echo, name: '中文 "選手", A' },
    { ...bravo, name: "Other name" },
  ]);
  expect(exported.split("\r\n")).toEqual([
    '\uFEFF"Username","Global rank (osu!standard)","PP","o!TR","SIP","ETX"',
    '"alpha","100","20","","",""',
    '"Alpha","100","20.125","1572.48","-2563.25","6.1"',
    '"Bravo","","","","",""',
    '"Zulu","1000","0","","",""',
    '"中文 ""選手"", A","","","","",""',
    "",
  ]);
});
