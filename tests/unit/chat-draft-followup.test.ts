import { describe, it, expect, vi } from "vitest";
import { draftFollowupPlan } from "../../src/lib/chat-draft-followup";

vi.mock("server-only", () => ({}));
const pick = {
  question: "推薦三位 HD 隊員",
  answer:
    "1. **Luna** (osu! ID 21)\n2. **North Star** (osu! ID 42)\n3. **Nova** (osu! ID 63)",
};
const second = {
  question: "第二位上季表現如何？",
  answer: "synthetic follow-up",
};
const first = { question: "那第一位呢？", answer: "synthetic follow-up" };

describe("draft player references in completed turns", () => {
  it("preserves the displayed order, season and selected players through a MOD comparison", () => {
    expect(draftFollowupPlan([pick], second.question)).toMatchObject({
      players: [{ name: "North Star", id: 42 }],
      season: "上季",
      category: "HD",
    });
    expect(draftFollowupPlan([pick, second], first.question)).toMatchObject({
      players: [{ name: "Luna", id: 21 }],
      season: "上季",
      category: "HD",
    });
    expect(
      draftFollowupPlan([pick, second, first], "兩人只比 DT"),
    ).toMatchObject({
      players: [{ id: 42 }, { id: 21 }],
      season: "上季",
      category: "DT",
    });
    expect(draftFollowupPlan([pick, second], "只看 S9")).toMatchObject({
      players: [{ id: 42 }],
      season: "S9",
    });
  });
  it("stops on topic changes and keeps missing or ambiguous references unresolved", () => {
    expect(
      draftFollowupPlan(
        [pick, { question: "本屆有幾隊？", answer: "12" }],
        first.question,
      ),
    ).toBeNull();
    expect(draftFollowupPlan([pick], "第二位還能選嗎？")).toBeNull();
    expect(draftFollowupPlan([pick], "兩人只比 DT")?.players).toEqual([]);
    expect(
      draftFollowupPlan([{ ...pick, answer: null }], second.question)?.players,
    ).toEqual([undefined]);
    expect(
      draftFollowupPlan(
        [{ ...pick, answer: pick.answer + "\n2. **Other**" }],
        second.question,
      )?.players,
    ).toEqual([null]);
  });
});

import { draftFollowupEvidence } from "../../src/lib/chat-draft-followup";
import { edition } from "../fixtures/edition";
import { publicPlayerDirectoryModel } from "../../src/lib/public-read-models";
import { editionModHistory } from "../../src/lib/chat-player-mod-history";
vi.mock("../../src/lib/public-read-models", () => ({
  publicPlayerDirectoryModel: vi.fn(async () => ({
    rows: [
      { username: "Luna", osuId: 21 },
      { username: "North Star", osuId: 42 },
    ],
  })),
}));
vi.mock("../../src/lib/chat-player-mod-history", () => ({
  editionModHistory: vi.fn(async () => [
    {
      osuId: 42,
      poolPerformance: [
        { category: "DT", ratedMaps: 4, averageEffectiveRating: 0.8 },
        { category: "HD", ratedMaps: 3, averageEffectiveRating: 0.7 },
      ],
    },
  ]),
}));
vi.mock("../../src/lib/content", () => ({
  getPublicEditions: async () => [
    { slug: "s10", season: "10", name: "Season Ten" },
  ],
}));
it("compares the two referenced public IDs using only the inherited season and new pool category", async () => {
  const result = await draftFollowupEvidence(
    { ...edition, slug: "s11", season: "11" },
    [pick, second, first],
    "兩人只比 DT",
  );
  expect(publicPlayerDirectoryModel).toHaveBeenCalledWith("s11");
  expect(editionModHistory).toHaveBeenCalledWith(
    expect.objectContaining({ slug: "s10" }),
    new Set([42, 21]),
  );
  expect(
    result?.sources.map((s) => [s.url, JSON.parse(s.text).poolPerformance]),
  ).toEqual([
    [
      "/players/42?edition=s10",
      [{ category: "DT", ratedMaps: 4, averageEffectiveRating: 0.8 }],
    ],
    ["/players/21?edition=s10", []],
  ]);
  vi.mocked(editionModHistory).mockClear();
  const forged = await draftFollowupEvidence(
    edition,
    [{ ...pick, answer: "1. **Luna** (osu! ID 99)" }],
    "第一位呢？",
  );
  expect(forged?.sources).toEqual([]);
  expect(editionModHistory).not.toHaveBeenCalled();
});
