import { beforeAll, afterAll, it, vi, expect } from "vitest";
import { sql, eq } from "drizzle-orm";
import { db, closeDb } from "@/db";
import { chatPublicPages as pages } from "@/db/schema";
import { readPage, refreshPageIndex, searchPages } from "@/lib/chat-page-index";
import { searchChatWeb } from "@/lib/chat-web-search";
import { assertTestDatabase } from "../database";

vi.mock("server-only", () => ({}));
const connection = process.env.TEST_DATABASE_URL;
const signal = new AbortController().signal;
const url = "https://osu.ppy.sh/users/938123";
beforeAll(async () => {
  if (!connection) return;
  assertTestDatabase(connection);
  vi.stubEnv("DATABASE_URL", connection);
  vi.stubEnv("OCLR_CHAT_BASE_URL", "https://synthetic.invalid/v1");
  vi.stubEnv("OCLR_CHAT_MODEL", "test");
  vi.stubEnv("OCLR_CHAT_PROXY_URL", "");
  vi.stubEnv("OCLR_CHAT_EMBEDDING_MODEL", "synthetic");
  await db().delete(pages);
});
afterAll(async () => {
  if (connection) await db().delete(pages);
  await closeDb();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.skipIf(!connection)(
  "serves cold and warm pages, retries embeddings and retracts expired or removed pages",
  async () => {
    let intro = "Rhapsody";
    let unavailable = false;
    let reads = 0;
    const send = vi.fn(async (address: string, init: RequestInit) => {
      if (address === url) {
        reads++;
        if (!intro) return new Response(null, { status: 404 });
        return new Response(
          '<div data-initial-data="' +
            JSON.stringify({
              user: { id: 938123, username: "Fixture", page: { raw: intro } },
            }).replaceAll('"', "&quot;") +
            '"></div>',
          { headers: { "content-type": "text/html" } },
        );
      }
      expect(address).toBe("https://synthetic.invalid/v1/embeddings");
      if (unavailable) return new Response(null, { status: 503 });
      const values = JSON.parse(String(init.body)).input as string[];
      return Response.json({
        object: "list",
        data: values.map((s, index) => ({
          index,
          object: "embedding",
          embedding: s.includes("Rhapsody") || s === "狂想曲" ? [1, 0] : [0, 1],
        })),
        model: "synthetic",
        usage: { prompt_tokens: 1, total_tokens: 1 },
      });
    });
    vi.stubGlobal("fetch", send);
    const page = await readPage(url, signal);
    expect(page?.text).toContain(intro);
    expect(await readPage(url, signal)).toEqual(page);
    expect(reads).toBe(1);
    expect(await searchPages(intro, false, signal)).toContainEqual(page);
    expect(await searchPages(intro, true, signal)).toEqual([]);
    expect((await refreshPageIndex()).embedded).toBeGreaterThan(0);
    expect(await searchPages("狂想曲", false, signal)).toEqual([page]);
    expect((await refreshPageIndex()).embedded).toBe(0);
    unavailable = true;
    expect(await searchPages(intro, false, signal)).toContainEqual(page);
    const due = () =>
      db()
        .update(pages)
        .set({ checkedAt: sql`now()-interval '25 hours'` })
        .where(eq(pages.url, url));
    await due();
    expect(await searchPages(intro, false, signal)).not.toContainEqual(page);
    intro = "RevisedFixtureSignature";
    expect(await refreshPageIndex()).toMatchObject({
      refreshed: 1,
      failed: 1,
      pending: 1,
    });
    expect((await searchPages(intro, false, signal))[0].text).toContain(intro);
    unavailable = false;
    expect(await refreshPageIndex()).toMatchObject({
      embedded: 1,
      failed: 0,
      pending: 0,
    });
    await due();
    expect(await refreshPageIndex()).toMatchObject({
      refreshed: 1,
      embedded: 0,
    });
    await due();
    intro = "";
    expect((await refreshPageIndex()).removed).toBe(1);
    expect(await db().$count(pages, eq(pages.url, url))).toBe(0);
  },
);

it.skipIf(!connection)(
  "discovers a title and Wiki page through fixed official paths and reuses the indexed set",
  async () => {
    vi.stubEnv("OSU_CLIENT_ID", "77");
    vi.stubEnv("OSU_CLIENT_SECRET", "fixture");
    vi.stubEnv("OCLR_CHAT_EMBEDDING_MODEL", "");
    const send = vi.fn(async (address: string) => {
      if (address === "https://osu.ppy.sh/oauth/token")
        return Response.json({
          token_type: "Bearer",
          access_token: "fixture",
          expires_in: 3600,
        });
      if (
        address ===
        "https://osu.ppy.sh/api/v2/beatmapsets/search?q=Synthetic%20Song"
      )
        return Response.json({ beatmapsets: [{ id: 427 }] });
      if (
        address ===
        "https://osu.ppy.sh/api/v2/search?mode=wiki_page&query=Hidden"
      )
        return Response.json({
          wiki_page: {
            data: [
              { path: "Gameplay/Hidden", locale: "en" },
              { path: "../admin" },
            ],
          },
        });
      const html =
        address === "https://osu.ppy.sh/beatmapsets/427"
          ? '<script id="json-beatmapset">' +
            JSON.stringify({
              id: 427,
              title: "Synthetic Song",
              creator: "Test",
              artist: "Sample",
            }) +
            "</script>"
          : address === "https://osu.ppy.sh/wiki/en/Gameplay/Hidden"
            ? '<div class="wiki-page__content">Hidden mod</div>'
            : null;
      if (!html) throw new Error("Unexpected URL");
      return new Response(html, { headers: { "content-type": "text/html" } });
    });
    vi.stubGlobal("fetch", send);
    const target = { kind: "title" as const, title: "Synthetic Song" };
    const first = await searchChatWeb(target, signal);
    expect(first.sources[0]?.url).toBe("https://osu.ppy.sh/beatmapsets/427");
    expect(await searchChatWeb(target, signal)).toEqual(first);
    expect(send).toHaveBeenCalledTimes(3);
    const wiki = await searchChatWeb("osu! Wiki Hidden", signal);
    expect(wiki.sources[0]?.text).toBe("Hidden mod");
    expect(send).toHaveBeenCalledTimes(5);
  },
  15000,
);
