import { z } from "zod";
import { chatProxyFetch } from "./chat-proxy";
import type { ChatSource } from "./chat-retrieval";
import { readJson } from "./http-body";
import { publicNews } from "./public-news";

const hosts = ["oclr.org", "osu.ppy.sh"];
const result = z.object({
  title: z.string().trim().min(1),
  url: z.string().max(2048),
  content: z.string().trim().min(1),
});
const searchResponse = z.object({ results: z.array(z.unknown()).max(20) });

export type WebSearch = {
  status: "disabled" | "invalid" | "unavailable" | "empty" | "ok";
  sources: ChatSource[];
  httpStatus?: number;
};

export function webSearchQuery(question: string) {
  const prefix =
    /^(?:(?:[請请](?:[幫帮]我)?|[幫帮]我)?(?:[聯联][網网]|上[網网])(?:搜[尋寻索]|查[詢询]|查一下|查|搜)?|(?:please\s+)?(?:search the web(?: for)?|web search|search online(?: for)?)\b)\s*[:：,，]?\s*/i;
  const trimmed = question.trim();
  const match = prefix.exec(trimmed);
  return match ? trimmed.slice(match[0].length).trim() || null : null;
}

function publicUrl(value: string) {
  const url = URL.parse(value);
  if (
    !url ||
    url.protocol !== "https:" ||
    !hosts.includes(url.hostname) ||
    url.username ||
    url.password ||
    url.port ||
    url.search
  )
    return null;
  // OCLR tournament and player records must go through the publication-aware
  // local loaders. Search snippets may outlive a withdrawn publication.
  const allowed =
    url.hostname === "oclr.org"
      ? /^\/(?:wiki|news|about)(?:\/[\w-]+)?\/?$/
      : /^\/(?:wiki|home|beatmapsets|beatmaps|users|rankings|community|tournaments|help|news|changelog)(?:\/|$)/;
  if (!allowed.test(url.pathname)) return null;
  url.hash = "";
  return url;
}

async function webSources(items: unknown[], beatmapsOnly: boolean) {
  const sources = new Map<string, ChatSource>();
  let news: Awaited<ReturnType<typeof publicNews>> | undefined;
  for (const item of items) {
    const parsed = result.safeParse(item);
    if (!parsed.success) continue;
    const url = publicUrl(parsed.data.url);
    if (!url || sources.has(url.href)) continue;
    if (
      beatmapsOnly &&
      (url.hostname !== "osu.ppy.sh" ||
        !/^\/(?:beatmapsets|beatmaps)\/[1-9]\d*\/?$/.test(url.pathname))
    )
      continue;
    let { title, content } = parsed.data;
    if (url.hostname === "oclr.org" && url.pathname.startsWith("/news")) {
      const slug = url.pathname.split("/")[2];
      if (!slug) continue;
      news ??= await publicNews();
      const current = news.find((article) => article.slug === slug);
      if (!current) continue;
      title = current.title;
      content = [
        current.at,
        current.summary,
        ...current.sections.map((s) => s.body),
      ].join("\n");
    }
    sources.set(url.href, {
      title: url.hostname + " · " + title.slice(0, 150),
      url: url.href,
      text: content.slice(0, 1200),
    });
    if (sources.size === 4) break;
  }
  return [...sources.values()];
}

export type WebTarget =
  | { kind: "player" | "set"; id: number }
  | { kind: "beatmap"; id: number; setId?: number }
  | { kind: "title"; title: string };

const extractedPage = z.object({
  url: z.string().max(2048),
  raw_content: z.string().trim().min(1),
});

function pageFor(target: Exclude<WebTarget, { kind: "title" }>) {
  if (target.kind === "player") return "https://osu.ppy.sh/users/" + target.id;
  if (target.kind === "beatmap" && !target.setId)
    return "https://osu.ppy.sh/beatmaps/" + target.id;
  return (
    "https://osu.ppy.sh/beatmapsets/" +
    (target.kind === "beatmap" ? target.setId : target.id)
  );
}

export async function searchChatWeb(
  target: string | WebTarget,
  signal: AbortSignal,
  proxyURL?: string,
): Promise<WebSearch> {
  const key = process.env.OCLR_CHAT_TAVILY_API_KEY?.trim();
  if (!key) return { status: "disabled", sources: [] };
  const page =
    typeof target !== "string" && target.kind !== "title"
      ? pageFor(target)
      : undefined;
  const query =
    typeof target === "string"
      ? target
      : target.kind === "title"
        ? target.title
        : "";
  if (
    !page &&
    (!query ||
      query.length > 300 ||
      /(?:\bsite\s*:|:\/\/|@|Bearer\s+|(?:api[_ -]?key|password|token)\s*[:=]|(?:sk|tvly)-[\w-]{10,})/i.test(
        query,
      ))
  )
    return { status: "invalid", sources: [] };
  signal.throwIfAborted();
  const deadline = AbortSignal.any([
    signal,
    AbortSignal.timeout(page ? 12000 : 6000),
  ]);
  const body = page
    ? {
        urls: [page],
        extract_depth: "advanced",
        timeout: 10,
        query: page.includes("/users/")
          ? "player profile userpage about me play style achievements badges"
          : "beatmap description song artist mapper tags difficulties",
        chunks_per_source: 3,
        format: "text",
        include_images: false,
      }
    : {
        query,
        include_domains: typeof target === "string" ? hosts : ["osu.ppy.sh"],
        include_domains_mode: "restrict",
        search_depth: "basic",
        max_results: 8,
        include_answer: false,
        include_raw_content: false,
      };
  try {
    const send = chatProxyFetch(proxyURL) ?? fetch;
    const response = await send(
      page ? "https://api.tavily.com/extract" : "https://api.tavily.com/search",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        redirect: "error",
        cache: "no-store",
        signal: deadline,
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      return {
        status: "unavailable",
        httpStatus: response.status,
        sources: [],
      };
    }
    const { results } = searchResponse.parse(
      await readJson(response, 256 * 1024),
    );
    if (page) {
      const hit = extractedPage.safeParse(results[0]);
      if (!hit.success || hit.data.url !== page)
        return { status: "empty", sources: [] };
      return {
        status: "ok",
        sources: [
          {
            url: page,
            title: page.includes("/users/")
              ? "osu! · Userpage"
              : "osu! · Beatmap",
            text: hit.data.raw_content.slice(0, 4000),
          },
        ],
      };
    }
    const sources = await webSources(results, typeof target !== "string");
    deadline.throwIfAborted();
    return { status: sources.length ? "ok" : "empty", sources };
  } catch {
    signal.throwIfAborted();
    return { status: "unavailable", sources: [] };
  }
}
