import { beforeEach, describe, expect, it, vi } from "vitest";
import { chatEvidence } from "@/lib/chat-sources";
import { officialProfileTarget } from "@/lib/chat-osu-profile";
import { normalizeOsuProfile } from "@/lib/osu-profile-model";
import { getOsuProfileByUsername, getOsuUserProfile } from "@/lib/osu-profiles";
import { chatPlayerProfile } from "@/lib/chat-player-profile";
import { HttpError } from "@/lib/http-error";

vi.mock("@/lib/content", () => ({
  getPublicEdition: () => ({ slug: "s11", name: "S11" }),
}));
vi.mock("@/lib/osu-profiles", () => ({
  getOsuUserProfile: vi.fn(),
  getOsuProfileByUsername: vi.fn(),
}));
vi.mock("@/lib/chat-player-profile", async (original) => ({
  ...(await original<typeof import("@/lib/chat-player-profile")>()),
  chatPlayerProfile: vi.fn(),
}));

const url = "https://osu.ppy.sh/users/42/mania";
const snapshot = {
  profile: normalizeOsuProfile(
    { id: 42, username: "Sample", statistics: { pp: 123 } },
    42,
    "mania",
  ),
  stale: true,
  notice: null,
};

describe("official osu! player evidence", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(chatPlayerProfile).mockResolvedValue(null);
  });

  it("resolves only explicit profile targets and preserves the requested ruleset in follow-ups", () => {
    expect(officialProfileTarget("請問 Sample 的全球排名？", "")).toEqual({
      username: "Sample",
      mode: "osu",
    });
    expect(officialProfileTarget("osu! UID 42 的 PP 是多少？", "")).toEqual({
      id: 42,
      mode: "osu",
    });
    expect(officialProfileTarget("我的準確率？", "", 17)).toEqual({
      id: 17,
      mode: "osu",
    });
    expect(officialProfileTarget("他的 PP 呢？", url)).toEqual({
      id: 42,
      mode: "mania",
    });
    expect(officialProfileTarget("查詢 osu! 玩家 Sample", "")).toEqual({
      username: "Sample",
      mode: "osu",
    });
    expect(officialProfileTarget("那他的 taiko PP 呢？", url)).toEqual({
      id: 42,
      mode: "taiko",
    });
    for (const q of [
      "誰是隊長？",
      "Sample 的 SIP",
      "https://example.com/users/42",
      url + "/../7",
      url + "?other=123",
      url + " " + url,
      "osu UID 999999999999 的 PP",
    ]) {
      expect(officialProfileTarget(q, "")).toBeNull();
    }
  });

  it("answers for a player without tournament participation with dated official statistics", async () => {
    vi.mocked(getOsuUserProfile).mockResolvedValue(snapshot);
    const result = await chatEvidence("s11", url + " 的 PP 是多少？", "");
    expect(getOsuUserProfile).toHaveBeenCalledWith(42, "mania");
    expect(chatPlayerProfile).toHaveBeenCalledWith(
      expect.anything(),
      "/players/42",
      "",
    );
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0].url).toBe(url);
    expect(JSON.parse(result.sources[0].text)).toMatchObject({
      ruleset: "mania",
      stale: true,
      fetchedAt: snapshot.profile.fetchedAt,
      statistics: { pp: 123 },
    });
  });

  it("keeps published OCLR evidence available on provider failures", async () => {
    vi.mocked(getOsuProfileByUsername).mockRejectedValue(
      new HttpError(429, "busy"),
    );
    const saved = {
      title: "Sample",
      url: "/players/42",
      text: "Published participation",
    };
    vi.mocked(chatPlayerProfile).mockResolvedValue(saved);
    const result = await chatEvidence("s11", "Sample 的 osu! 官網排名？", "");
    expect(getOsuProfileByUsername).toHaveBeenCalledWith("Sample");
    expect(result).toMatchObject({
      officialProfile: "unavailable",
      sources: [saved],
    });
  });
});
