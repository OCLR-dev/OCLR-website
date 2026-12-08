import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { searchChatWeb, webSearchQuery } from "@/lib/chat-web-search";
import { officialProfileTarget } from "@/lib/chat-osu-profile";
import { officialBeatmap } from "@/lib/chat-osu-beatmap";

describe("Liru public web evidence", () => {
  const signal = new AbortController().signal;
  const send = vi.fn<typeof fetch>();
  beforeEach(() => {
    send.mockReset();
    vi.stubGlobal("fetch", send);
    vi.stubEnv("OCLR_CHAT_TAVILY_API_KEY", "synthetic-search-key");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("resolves named players without a web command and submits only the canonical user URL", async () => {
    for (const q of [
      "查詢玩家knd",
      "knd是誰？",
      "knd 的真實水平如何？",
      "user knd",
    ])
      expect(officialProfileTarget(q, "")).toEqual({
        username: "knd",
        mode: "osu",
      });
    expect(
      officialProfileTarget("他的個人簡介寫了什麼？", "查詢玩家knd"),
    ).toEqual({ username: "knd", mode: "osu" });
    const url = "https://osu.ppy.sh/users/3367476";
    send.mockResolvedValue(
      Response.json({ results: [{ url, raw_content: "Example user page" }] }),
    );
    const lookup = await searchChatWeb({ kind: "player", id: 3367476 }, signal);
    expect(lookup.sources[0]).toMatchObject({ url, text: "Example user page" });
    expect(send.mock.calls[0][0]).toBe("https://api.tavily.com/extract");
    expect(JSON.parse(String(send.mock.calls[0][1]?.body)).urls).toEqual([url]);
  });

  it("rejects a different player and unrelated sites even if the provider returns them", async () => {
    send.mockResolvedValueOnce(
      Response.json({
        results: [{ url: "https://osu.ppy.sh/users/52", raw_content: "other" }],
      }),
    );
    expect(
      (await searchChatWeb({ kind: "player", id: 51 }, signal)).sources,
    ).toEqual([]);
    const urls = [
      "https://oclr.org/wiki/liru",
      "https://osu.ppy.sh/wiki/en/Mods",
      "https://osu.ppy.sh/wiki/en/Mods#duplicate",
      "https://osu.ppy.sh.invalid/wiki",
      "https://oclr.org@evil.example/wiki",
      "https://sub.oclr.org/wiki",
      "http://osu.ppy.sh/wiki",
      "https://oclr.org/admin",
      "https://oclr.org/tournaments/s8/players",
    ];
    send.mockResolvedValueOnce(
      Response.json({
        results: urls.map((url) => ({
          url,
          title: "Example",
          content: "Test",
        })),
      }),
    );
    const query = webSearchQuery("聯網查詢：osu! Mods")!;
    expect(query).toBe("osu! Mods");
    const hit = await searchChatWeb(query, signal);
    expect(hit.sources.map((s) => s.url)).toEqual(urls.slice(0, 2));
    expect(JSON.parse(String(send.mock.calls[1][1]?.body))).toMatchObject({
      query,
      include_domains: ["oclr.org", "osu.ppy.sh"],
      include_domains_mode: "restrict",
    });
  });

  it("limits title searches to beatmap pages and skips ambiguous or untrusted targets", async () => {
    const map = await officialBeatmap("查詢譜面 Test Song", "");
    expect(map?.target).toEqual({ kind: "title", title: "Test Song" });
    expect(await officialBeatmap("BID 123 和 BID 456", "")).toBeNull();
    expect(
      await officialBeatmap("https://evil.example/beatmaps/42", ""),
    ).toBeNull();
    const urls = [
      "https://osu.ppy.sh/beatmapsets/12",
      "https://osu.ppy.sh/users/12",
      "https://oclr.org/wiki/liru",
    ];
    send.mockResolvedValueOnce(
      Response.json({
        results: urls.map((url) => ({
          url,
          title: "Example",
          content: "Test",
        })),
      }),
    );
    const hit = await searchChatWeb(map!.target, signal);
    expect(hit.sources.map((s) => s.url)).toEqual(urls.slice(0, 1));
    expect(
      JSON.parse(String(send.mock.calls[0][1]?.body)).include_domains,
    ).toEqual(["osu.ppy.sh"]);
  });

  it("keeps credentials and invalid queries out of search and fails safely on upstream errors", async () => {
    for (const query of [
      "site:example.com",
      "token=example",
      "https://other.example/",
    ])
      expect((await searchChatWeb(query, signal)).status).toBe("invalid");
    vi.stubEnv("OCLR_CHAT_TAVILY_API_KEY", "");
    expect((await searchChatWeb("osu!", signal)).status).toBe("disabled");
    expect(send).not.toHaveBeenCalled();
    vi.stubEnv("OCLR_CHAT_TAVILY_API_KEY", "synthetic");
    send.mockResolvedValueOnce(new Response(null, { status: 429 }));
    expect(await searchChatWeb("osu!", signal)).toMatchObject({
      status: "unavailable",
      httpStatus: 429,
      sources: [],
    });
    await expect(
      searchChatWeb("osu!", AbortSignal.abort()),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
