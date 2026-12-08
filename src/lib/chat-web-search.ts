import { z } from "zod";
import { localWiki, readPage, searchPages } from "./chat-page-index";
import { officialPage } from "./chat-public-page";
import { rankedSources, type ChatSource } from "./chat-retrieval";
import { remoteMode } from "./data-source";
import { HttpError } from "./http-error";
import { osuApi } from "./osu-api";
import { publicNews } from "./public-news";
import { inReadChannel } from "./read-channel";

export type WebSearch = {
  status: "disabled" | "invalid" | "unavailable" | "empty" | "ok";
  sources: ChatSource[];
  httpStatus?: number;
};

export type WebTarget =
  | { kind: "player" | "set"; id: number }
  | { kind: "beatmap"; id: number; setId?: number }
  | { kind: "title"; title: string };

export function webSearchQuery(question: string) {
  const prefix =
    /^(?:(?:[請请](?:[幫帮]我)?|[幫帮]我)?(?:[聯联][網网]|上[網网])(?:搜[尋寻索]|查[詢询]|查一下|查|搜)?|(?:please\s+)?(?:search the web(?: for)?|web search|search online(?: for)?)\b)\s*[:：,，]?\s*/i;
  const trimmed = question.trim();
  const match = prefix.exec(trimmed);
  return match ? trimmed.slice(match[0].length).trim() || null : null;
}

const sets = z.object({
  beatmapsets: z.array(z.object({ id: z.number().int().positive() })),
});
const articles = z.object({
  wiki_page: z.object({
    data: z.array(
      z.object({ path: z.string(), locale: z.string().optional() }),
    ),
  }),
});

async function discover(query: string, mapsOnly: boolean, signal: AbortSignal) {
  const term = mapsOnly
    ? query
    : query.replace(/^osu!?\s*(?:wiki\s*)?/i, "").trim();
  if (!term) return [];
  const path =
    (mapsOnly ? "/beatmapsets/search?q=" : "/search?mode=wiki_page&query=") +
    encodeURIComponent(term);
  const result = await osuApi(path, undefined, signal);
  return (
    mapsOnly
      ? sets
          .parse(result)
          .beatmapsets.map((s) => "https://osu.ppy.sh/beatmapsets/" + s.id)
      : articles
          .parse(result)
          .wiki_page.data.map(
            (s) =>
              "https://osu.ppy.sh/wiki/" + (s.locale ?? "en") + "/" + s.path,
          )
  )
    .filter(officialPage)
    .slice(0, 2);
}

export async function searchChatWeb(
  target: string | WebTarget,
  signal: AbortSignal,
  proxyURL?: string,
): Promise<WebSearch> {
  signal.throwIfAborted();
  if (remoteMode() || inReadChannel())
    return { status: "disabled", sources: [] };
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(10000)]);
  const sources = new Map<string, ChatSource>();
  const add = (s: ChatSource | null) => {
    if (s && !sources.has(s.url)) sources.set(s.url, s);
  };
  let failure: unknown;
  try {
    if (typeof target !== "string" && target.kind !== "title") {
      // ID-based evidence must never drift to a different vector neighbour.
      const id = target.kind === "beatmap" ? target.setId : target.id;
      if (!id || !Number.isSafeInteger(id) || id < 1)
        return { status: "empty", sources: [] };
      add(
        await readPage(
          "https://osu.ppy.sh/" +
            (target.kind === "player" ? "users/" : "beatmapsets/") +
            id,
          deadline,
          proxyURL,
        ),
      );
    } else {
      const mapsOnly = typeof target !== "string";
      const query = (typeof target === "string" ? target : target.title).trim();
      if (
        !query ||
        query.length > 300 ||
        /(?:\bsite\s*:|:\/\/|@|Bearer\s+|(?:api[_ -]?key|password|token)\s*[:=]|(?:sk|tvly)-[\w-]{10,})/i.test(
          query,
        )
      )
        return { status: "invalid", sources: [] };
      const hits = await searchPages(query, mapsOnly, deadline);
      const localOnly = !mapsOnly && /\bOCLR\b/i.test(query);
      if (!mapsOnly && (localOnly || !/osu!/i.test(query))) {
        const news = (await publicNews()).map((n) => ({
          url: "https://oclr.org/docs/news/" + n.slug,
          title: n.title,
          text: [n.at, n.summary, ...n.sections.map((s) => s.body)]
            .join("\n")
            .slice(0, 1200),
        }));
        rankedSources([...localWiki(), ...news], query, 2).forEach(add);
      }
      const scoped = hits.filter(
        (s) => !localOnly || s.url.startsWith("https://oclr.org/"),
      );
      const match = query.replace(/^osu!?\s*wiki\s+/i, "").toLowerCase();
      const exact = scoped.filter((s) => s.title.toLowerCase().includes(match));
      exact.forEach(add);
      if (
        !localOnly &&
        !exact.length &&
        (mapsOnly || /osu!|wiki/i.test(query) || !hits.length)
      ) {
        try {
          const urls = await discover(query, mapsOnly, deadline);
          const pages = await Promise.allSettled(
            urls.map((url) => readPage(url, deadline, proxyURL)),
          );
          for (const page of pages) {
            if (page.status === "fulfilled") add(page.value);
            else failure = page.reason;
          }
        } catch (error) {
          failure = error;
        }
      }
      scoped.forEach(add);
    }
  } catch (error) {
    failure = error;
  }
  signal.throwIfAborted();
  return {
    status: sources.size ? "ok" : failure ? "unavailable" : "empty",
    sources: [...sources.values()].slice(0, 4),
    ...(failure instanceof HttpError && { httpStatus: failure.status }),
  };
}
