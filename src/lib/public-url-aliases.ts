import type { CompetitionStageKind } from "./competition-stage";

function publicReferences<T extends { id: string }>(
  rows: readonly T[],
  candidate: (row: T) => string | undefined,
) {
  const ids = new Set(rows.map(({ id }) => id));
  const reserved = new Set(rows.map(({ id }) => id.toLowerCase()));
  const candidates = new Map<string, { id: string; alias: string } | null>();
  for (const row of rows) {
    const alias = candidate(row);
    if (!alias) continue;
    const key = alias.toLowerCase();
    if (reserved.has(key)) continue;
    candidates.set(key, candidates.has(key) ? null : { id: row.id, alias });
  }
  const aliasesById = new Map<string, string>();
  for (const entry of candidates.values()) {
    if (entry) aliasesById.set(entry.id, entry.alias);
  }
  return {
    referenceFor: (id: string) => aliasesById.get(id) ?? id,
    resolve(reference: string) {
      return ids.has(reference)
        ? reference
        : candidates.get(reference.toLowerCase())?.id;
    },
  };
}

export function publicMatchReferences(
  fixtures: readonly { id: string; label: string }[],
) {
  return publicReferences(fixtures, ({ label }) => {
    const code = label.trim();
    // The group scheduler saves codes like “A · 9”.
    const group = /^(?:Group\s+)?([a-z]{1,4})\s*·\s*(\d{1,4})$/i.exec(code);
    if (group) return `${group[1].toUpperCase()}${group[2]}`;
    return /^[a-z0-9][a-z0-9-]{0,19}$/i.test(code) ? code : undefined;
  });
}

const stageAliases = {
  group: "group-stage",
  knockout: "knockout-stage",
  exhibition: "exhibition",
} satisfies Record<CompetitionStageKind, string>;

function poolSlug(label: string | undefined) {
  const slug = label
    ?.normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug && slug.length <= 48 ? slug : undefined;
}

export function publicMappoolReferences(
  pools: readonly {
    id: string;
    name?: string;
    stage?: CompetitionStageKind;
    roundName?: string;
  }[],
) {
  const stageCounts = new Map<CompetitionStageKind, number>();
  for (const { stage } of pools) {
    if (stage) stageCounts.set(stage, (stageCounts.get(stage) ?? 0) + 1);
  }
  const named = pools.map((pool) => ({
    ...pool,
    alias:
      pool.stage && stageCounts.get(pool.stage) === 1
        ? stageAliases[pool.stage]
        : (poolSlug(pool.name) ?? poolSlug(pool.roundName)),
  }));
  const counts = new Map<string, number>();
  for (const { alias } of named) {
    if (alias) counts.set(alias, (counts.get(alias) ?? 0) + 1);
  }
  return publicReferences(named, ({ alias, roundName }) => {
    if (!alias || counts.get(alias) === 1) return alias;
    const round = poolSlug(roundName);
    return round && round !== alias
      ? (poolSlug(`${round}-${alias}`) ?? alias)
      : alias;
  });
}

export function publicMatchHref(slug: string, reference: string) {
  return `/tournaments/${encodeURIComponent(slug)}/matches/${encodeURIComponent(reference)}`;
}

export function publicMappoolHref(slug: string, reference: string) {
  return `/tournaments/${encodeURIComponent(slug)}/mappools?pool=${encodeURIComponent(reference)}`;
}
