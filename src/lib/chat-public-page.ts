import { DomUtils, parseDocument } from "htmlparser2";
import { z } from "zod";
import { chatProxyFetch } from "./chat-proxy";
import type { ChatSource } from "./chat-retrieval";
import { remoteMode } from "./data-source";
import { readBoundedBody } from "./http-body";
import { HttpError } from "./http-error";
import { inReadChannel } from "./read-channel";

const id = z.number().int().positive();
const name = z.string().trim().min(1).max(300);
const userPage = z.object({
  user: z.object({
    id,
    username: name,
    is_deleted: z.boolean().optional(),
    is_restricted: z.boolean().optional(),
    playstyle: z.array(z.string()).nullish(),
    badges: z.array(z.object({ description: z.string() })).nullish(),
    page: z
      .object({ html: z.string().nullish(), raw: z.string().nullish() })
      .nullish(),
  }),
});
const mapPage = z.object({
  id,
  title: name,
  artist: name,
  creator: name,
  deleted_at: z.string().nullish(),
  tags: z.string().nullish(),
  source: z.string().nullish(),
  description: z.object({ description: z.string().nullish() }).nullish(),
  beatmaps: z.array(z.object({ version: z.string() })).optional(),
});

// Validate persisted URLs too. Never follow redirects or links found in a document.
export function officialPage(url: string) {
  return (
    /^https:\/\/osu\.ppy\.sh\/(?:(?:users|beatmapsets)\/[1-9]\d{0,15}|wiki\/[a-z]{2}(?:-[a-z]{2})?\/[\w()-]+(?:\/[\w()-]+)*)$/.test(
      url,
    ) && url.length <= 350
  );
}

function plainText(html: string) {
  const root = parseDocument(html);
  for (const node of DomUtils.findAll(
    (el) => ["script", "style", "noscript", "iframe"].includes(el.name),
    root.children,
  ))
    DomUtils.removeElement(node);
  return DomUtils.getText(root.children).replace(/\s+/g, " ").trim();
}

function clean(text: string) {
  return text
    .replace(/https?:\/\/\S+|\S+@\S+|(?:sk|tvly)-[\w-]{10,}/gi, "")
    .replace(/\p{Cc}+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 4000);
}

export function parsePublicPage(url: string, html: string): ChatSource | null {
  if (!officialPage(url)) throw new Error("Invalid page URL");
  const doc = parseDocument(html);
  const find = (attribute: string, value?: string) =>
    DomUtils.findOne(
      (el) =>
        value === undefined
          ? Object.hasOwn(el.attribs, attribute)
          : el.attribs[attribute] === value,
      doc.children,
    );
  const expected = Number(url.split("/").at(-1));
  if (url.includes("/users/")) {
    const data = find("data-initial-data")?.attribs["data-initial-data"];
    if (!data) throw new Error("Missing player data");
    const { user } = userPage.parse(JSON.parse(data));
    if (user.id !== expected || user.is_restricted || user.is_deleted)
      return null;
    const intro = user.page?.html
      ? plainText(user.page.html)
      : (user.page?.raw ?? "").replace(/\[[^\]]{1,300}\]/g, " ");
    const text = clean(
      [
        user.playstyle?.length && "Playstyle: " + user.playstyle.join(", "),
        user.badges?.length &&
          "Badges: " +
            user.badges
              .slice(0, 12)
              .map((b) => b.description)
              .join(", "),
        intro && "Userpage (self-description): " + intro,
      ]
        .filter(Boolean)
        .join(" · "),
    );
    return text ? { url, title: "osu! · " + user.username, text } : null;
  }
  if (url.includes("/beatmapsets/")) {
    const script = find("id", "json-beatmapset");
    if (script?.name !== "script") throw new Error("Missing beatmapset data");
    const set = mapPage.parse(JSON.parse(DomUtils.textContent(script)));
    if (set.id !== expected || set.deleted_at) return null;
    const text = clean(
      [
        "Mapper: " + set.creator,
        set.source,
        set.tags,
        set.beatmaps?.map((b) => b.version).join(", "),
        plainText(set.description?.description ?? ""),
      ]
        .filter(Boolean)
        .join(" · "),
    );
    return { url, title: set.artist + " – " + set.title, text };
  }
  const article = DomUtils.findOne(
    (el) =>
      el.attribs.class?.split(/\s+/).includes("wiki-page__content") ?? false,
    doc.children,
  );
  if (!article) throw new Error("Missing wiki article");
  const text = clean(plainText(DomUtils.getInnerHTML(article)));
  return text
    ? {
        url,
        title: "osu! Wiki · " + url.split("/").at(-1)!.replaceAll("_", " "),
        text,
      }
    : null;
}

export async function fetchPublicPage(
  url: string,
  signal: AbortSignal,
  proxyURL?: string,
) {
  if (remoteMode() || inReadChannel() || !officialPage(url))
    throw new Error("Invalid page request");
  const response = await (chatProxyFetch(proxyURL) ?? fetch)(url, {
    signal,
    redirect: "error",
    cache: "no-store",
    credentials: "omit",
    headers: { Accept: "text/html" },
  });
  if (
    !response.ok ||
    !response.headers.get("content-type")?.startsWith("text/html")
  ) {
    await response.body?.cancel();
    if ([404, 410].includes(response.status)) return null;
    throw new HttpError(response.status || 502, "Public page unavailable");
  }
  return parsePublicPage(
    url,
    (await readBoundedBody(response, 2 * 1024 * 1024)).toString("utf8"),
  );
}
