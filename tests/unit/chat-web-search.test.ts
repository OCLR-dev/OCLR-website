import { afterEach, describe, expect, it, vi } from "vitest";
import { searchChatWeb, webSearchQuery } from "@/lib/chat-web-search";
import { officialProfileTarget } from "@/lib/chat-osu-profile";
import { officialBeatmap } from "@/lib/chat-osu-beatmap";
import {
  parsePublicPage,
  fetchPublicPage,
  officialPage,
} from "@/lib/chat-public-page";

describe("Liru public page evidence", () => {
  const signal = new AbortController().signal;
  afterEach(() => vi.unstubAllGlobals());
  it("resolves player names, follows up and extracts only matching public fields", async () => {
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
    const html =
      '<div data-initial-data="' +
      JSON.stringify({
        user: {
          id: 3367476,
          username: "Knd",
          page: {
            html: "<b>DT specialist</b> <script>hidden</script> person@example.com",
          },
          playstyle: ["tablet"],
          discord: "private",
        },
      }).replaceAll('"', "&quot;") +
      '"></div>';
    const send = vi
      .fn()
      .mockResolvedValue(
        new Response(html, { headers: { "content-type": "text/html" } }),
      );
    vi.stubGlobal("fetch", send);
    const lookup = await fetchPublicPage(url, signal);
    expect(lookup?.text).toContain("DT specialist");
    expect(lookup?.text).toContain("tablet");
    expect(lookup?.text).not.toMatch(/private|hidden|example.com|<b>/);
    expect(send).toHaveBeenCalledWith(
      url,
      expect.objectContaining({ redirect: "error", credentials: "omit" }),
    );
    expect(parsePublicPage("https://osu.ppy.sh/users/51", html)).toBeNull();
    expect(
      parsePublicPage(
        url,
        html.replace("3367476", "3367476,&quot;is_restricted&quot;:true"),
      ),
    ).toBeNull();
  });
  it("only accepts canonical public pages and ignores unrelated page content", async () => {
    const send = vi.fn();
    vi.stubGlobal("fetch", send);
    for (const url of [
      "https://osu.ppy.sh.invalid/wiki/en/Mods",
      "https://osu.ppy.sh@evil.example/users/1",
      "https://oclr.org/admin",
      "https://osu.ppy.sh/users/1?test",
      "https://osu.ppy.sh/wiki/en/../admin",
      "http://osu.ppy.sh/users/1",
    ]) {
      expect(officialPage(url)).toBe(false);
      await expect(fetchPublicPage(url, signal)).rejects.toThrow();
    }
    expect(send).not.toHaveBeenCalled();
    expect(webSearchQuery("聯網查詢：osu! Mods")).toBe("osu! Mods");
    expect(
      parsePublicPage(
        "https://osu.ppy.sh/wiki/en/Mods",
        '<nav>menu</nav><div class="wiki-page__content">Mods &amp; play</div>',
      )?.text,
    ).toBe("Mods & play");
  });
  it("resolves beatmap titles and rejects mismatched sets and ambiguous BIDs", async () => {
    expect((await officialBeatmap("查詢譜面 Test Song", ""))?.target).toEqual({
      kind: "title",
      title: "Test Song",
    });
    expect(await officialBeatmap("BID 123 和 BID 456", "")).toBeNull();
    expect(
      await officialBeatmap("https://evil.example/beatmaps/42", ""),
    ).toBeNull();
    const html =
      '<script id="json-beatmapset">' +
      JSON.stringify({
        id: 12,
        artist: "Artist",
        title: "Song",
        creator: "Mapper",
        tags: "rock",
        description: { description: "<div>Map notes</div>" },
      }) +
      "</script>";
    expect(
      parsePublicPage("https://osu.ppy.sh/beatmapsets/12", html)?.text,
    ).toContain("Map notes");
    expect(
      parsePublicPage("https://osu.ppy.sh/beatmapsets/13", html),
    ).toBeNull();
  });
  it("rejects sensitive queries and propagates cancellation or rate limits", async () => {
    const send = vi.fn();
    vi.stubGlobal("fetch", send);
    for (const query of [
      "site:example.com",
      "token=example",
      "https://other.example/",
    ])
      expect((await searchChatWeb(query, signal)).status).toBe("invalid");
    expect(send).not.toHaveBeenCalled();
    send.mockResolvedValueOnce(new Response(null, { status: 429 }));
    await expect(
      fetchPublicPage("https://osu.ppy.sh/users/12", signal),
    ).rejects.toMatchObject({ status: 429 });
    await expect(
      searchChatWeb("osu!", AbortSignal.abort()),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
