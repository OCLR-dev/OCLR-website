import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chatPublicPages as pages } from "@/db/schema";
import { chatConfiguration } from "./chat-config";
import { fetchPublicPage, officialPage } from "./chat-public-page";
import {
  chatTerms,
  fuseRankings,
  rankedSources,
  type ChatSource,
} from "./chat-retrieval";
import {
  embeddingProvider,
  normalizedEmbeddings,
  pgvectorMaxDimensions,
} from "./chat-vectors";
import { remoteMode } from "./data-source";
import { inReadChannel } from "./read-channel";
import { english } from "@/i18n/translate";
import {
  mascotArticle,
  wikiArticles,
  wikiHref,
  type WikiText,
} from "./wiki-articles";

const fields = { url: pages.url, title: pages.title, text: pages.content };
const fresh = sql`${pages.checkedAt} > now() - interval '24 hours'`;
const local = sql`${pages.url} like 'https://oclr.org/%'`;

export function localWiki() {
  const flatten = (v: WikiText) =>
    typeof v === "string"
      ? v
      : v.map((x) => (typeof x === "string" ? x : x.label)).join("");
  return [...wikiArticles(english), mascotArticle(english)].map((a) => ({
    title: (a.slug === "liru" ? "OCLR · " : "OCLR Wiki · ") + a.title,
    url: "https://oclr.org" + wikiHref(a.slug),
    text: [
      a.intro,
      ...a.sections.flatMap((s) => [
        s.title,
        ...(s.paragraphs ?? []).map(flatten),
        ...(s.items ?? []),
        ...(s.table?.rows.flat().map(flatten) ?? []),
      ]),
    ]
      .filter(Boolean)
      .join("\n")
      .slice(0, 4000),
  }));
}

async function savePage(
  source: ChatSource,
  checkedAt: Date,
  requested: boolean,
) {
  const { url, title, text: content } = source;
  const keywords = chatTerms(title + " " + content);
  const same = sql`${pages.title} = excluded.title and ${pages.content} = excluded.content`;
  await db()
    .insert(pages)
    .values({ url, title, content, keywords, checkedAt, lastUsedAt: checkedAt })
    .onConflictDoUpdate({
      target: pages.url,
      set: {
        title,
        content,
        keywords: sql`excluded.keywords`,
        checkedAt,
        retryAt: null,
        ...(requested && { lastUsedAt: checkedAt }),
        embedding: sql`case when ${same} then ${pages.embedding} end`,
        model: sql`case when ${same} then ${pages.model} end`,
        embeddingAttemptAt: sql`case when ${same} then ${pages.embeddingAttemptAt} end`,
      },
      setWhere: sql`${pages.checkedAt} <= excluded.checked_at`,
    });
}

export async function readPage(
  url: string,
  signal: AbortSignal,
  proxyURL?: string,
  refresh = false,
) {
  if (!officialPage(url) || remoteMode() || inReadChannel())
    throw new Error("Invalid public page");
  const checkedAt = new Date();
  if (!refresh) {
    const [hit] = await db()
      .update(pages)
      .set({ lastUsedAt: checkedAt })
      .where(and(eq(pages.url, url), fresh))
      .returning(fields);
    if (hit) return hit;
  }
  const source = await fetchPublicPage(url, signal, proxyURL);
  signal.throwIfAborted();
  if (source) await savePage(source, checkedAt, !refresh);
  else
    await db()
      .delete(pages)
      .where(and(eq(pages.url, url), sql`${pages.checkedAt} <= ${checkedAt}`));
  return source;
}

export async function searchPages(
  query: string,
  mapsOnly: boolean,
  signal: AbortSignal,
) {
  const scope = and(
    fresh,
    mapsOnly
      ? sql`${pages.url} like 'https://osu.ppy.sh/beatmapsets/%'`
      : undefined,
  );
  const tokens = sql`${sql.param(chatTerms(query))}::text[]`;
  const rows = await db()
    .select(fields)
    .from(pages)
    .where(and(scope, sql`${pages.keywords} && ${tokens}`))
    .orderBy(
      sql`cardinality(array(select unnest(${pages.keywords}) intersect select unnest(${tokens}))) desc`,
      pages.url,
    )
    .limit(48);
  const lexical = rankedSources(rows, query, 12);
  const provider = embeddingProvider();
  let semantic: ChatSource[] = [];
  if (
    provider &&
    (
      await db()
        .select({ url: pages.url })
        .from(pages)
        .where(and(scope, eq(pages.model, provider.key)))
        .limit(1)
    ).length
  ) {
    try {
      const [v] = await normalizedEmbeddings(
        provider,
        [query],
        AbortSignal.any([signal, AbortSignal.timeout(3500)]),
      );
      if (v.length <= pgvectorMaxDimensions) {
        const distance = sql`case when public.vector_dims(${pages.embedding}) = ${v.length} then ${pages.embedding} operator(public.<=>) ${JSON.stringify(v)}::public.vector end`;
        semantic = await db()
          .select(fields)
          .from(pages)
          .where(
            and(scope, eq(pages.model, provider.key), sql`${distance} < 0.65`),
          )
          .orderBy(distance, pages.url)
          .limit(10);
      }
    } catch {
      signal.throwIfAborted();
    } // Keyword hits remain available.
  }
  const wiki = mapsOnly ? [] : localWiki();
  const hits = fuseRankings(lexical, semantic, (s) => s.url);
  return hits.filter(
    (s) =>
      officialPage(s.url) ||
      wiki.some(
        (w) => w.url === s.url && w.text === s.text && w.title === s.title,
      ),
  );
}

export async function refreshPageIndex() {
  if (remoteMode() || inReadChannel()) throw new Error("Local indexing only");
  const provider = embeddingProvider();
  const stats = {
    refreshed: 0,
    removed: 0,
    embedded: 0,
    failed: 0,
    pending: 0,
  };
  // Count a page once even when content and its embedding change together.
  const updated = new Set<string>();
  const wiki = localWiki();
  const saved = await db().select(fields).from(pages).where(local);
  for (const source of wiki) {
    await savePage(source, new Date(), false);
    const old = saved.find((s) => s.url === source.url);
    if (old?.title !== source.title || old.text !== source.text)
      updated.add(source.url);
  }
  stats.removed =
    (
      await db()
        .delete(pages)
        .where(
          sql`case when ${local} then not (${pages.url} = any(${sql.param(wiki.map((w) => w.url))}::text[])) else ${pages.lastUsedAt} < now() - interval '30 days' end`,
        )
    ).rowCount ?? 0;
  const due = await db()
    .select(fields)
    .from(pages)
    .where(
      sql`not ${local} and ${pages.checkedAt} <= now() - interval '20 hours' and (${pages.retryAt} is null or ${pages.retryAt} <= now())`,
    )
    .orderBy(pages.checkedAt)
    .limit(12);
  for (const { url, title, text } of due) {
    try {
      const source = await readPage(
        url,
        AbortSignal.timeout(7000),
        chatConfiguration()?.proxyURL,
        true,
      );
      if (source) {
        stats.refreshed++;
        if (source.title !== title || source.text !== text) updated.add(url);
      } else stats.removed++;
    } catch {
      stats.failed++;
      await db()
        .update(pages)
        .set({ retryAt: sql`now()+interval '1 hour'` })
        .where(eq(pages.url, url));
    }
  }
  if (!provider) return { ...stats, updated: updated.size };
  const pending = and(
    fresh,
    sql`(${pages.model} is distinct from ${provider.key} or ${pages.embedding} is null)`,
  );
  const queue = await db()
    .select(fields)
    .from(pages)
    .where(pending)
    .orderBy(sql`${pages.embeddingAttemptAt} asc nulls first`, pages.url)
    .limit(64);
  for (let i = 0; i < queue.length; i += 16) {
    const batch = queue.slice(i, i + 16);
    try {
      const vectors = await normalizedEmbeddings(
        provider,
        batch.map((s) => s.title + "\n" + s.text),
      );
      if (vectors.some((v) => v.length > pgvectorMaxDimensions))
        throw new Error("Incompatible embedding dimensions");
      for (const [j, s] of batch.entries()) {
        // A page may have changed while the provider was computing the batch.
        const written =
          (
            await db()
              .update(pages)
              .set({
                embedding: vectors[j],
                model: provider.key,
                embeddingAttemptAt: null,
              })
              .where(
                and(
                  eq(pages.url, s.url),
                  eq(pages.title, s.title),
                  eq(pages.content, s.text),
                ),
              )
          ).rowCount ?? 0;
        stats.embedded += written;
        if (written) updated.add(s.url);
      }
    } catch {
      stats.failed += batch.length;
      await db()
        .update(pages)
        .set({ embeddingAttemptAt: new Date() })
        .where(
          sql`${pages.url} = any(${sql.param(batch.map((s) => s.url))}::text[])`,
        );
    }
  }
  stats.pending = await db().$count(pages, pending);
  return { ...stats, updated: updated.size };
}
