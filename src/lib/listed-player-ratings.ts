import { and, eq, inArray, asc, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  editionState,
  importedPlayerRatings,
  registrations,
  sipRatingCache,
} from "@/db/schema";
import { readEtxRatingSnapshots } from "./etx-rating";
import { seasonSettings, type SeasonSettings } from "./season-settings";
import { eventPreview } from "./event-preview";
import {
  legacyProfileEtxSchema,
  profileCsvTotalSchema,
  profileEtxSchema,
  profileSipApiSchema,
  type ProfileRatings,
} from "./profile-ratings-model";

async function acceptedCsv(osuIds: number[], slugs: string[]) {
  return db()
    .select({
      slug: importedPlayerRatings.editionSlug,
      season: sql<string | null>`${editionState.configuration}->>'season'`,
      settings: sql<SeasonSettings | null>`${editionState.configuration}->'seasonSettings'`,
      osuId: importedPlayerRatings.userId,
      source: importedPlayerRatings.source,
      value: importedPlayerRatings.value,
      importedAt: importedPlayerRatings.importedAt,
      provisional: importedPlayerRatings.provisional,
      outdated: importedPlayerRatings.outdated,
      mods: importedPlayerRatings.etxMods,
    })
    .from(importedPlayerRatings)
    .innerJoin(
      editionState,
      and(
        eq(editionState.slug, importedPlayerRatings.editionSlug),
        sql`${editionState.configuration}->>'published' = 'true' AND NOT (${editionState.configuration} ? 'archive')`,
      ),
    )
    .innerJoin(
      registrations,
      and(
        eq(registrations.editionSlug, importedPlayerRatings.editionSlug),
        eq(registrations.userId, importedPlayerRatings.userId),
        eq(registrations.status, "accepted"),
      ),
    )
    .where(
      and(
        inArray(importedPlayerRatings.editionSlug, slugs),
        inArray(importedPlayerRatings.userId, osuIds),
      ),
    )
    .orderBy(
      sql`${importedPlayerRatings.importedAt} ASC NULLS FIRST`,
      asc(importedPlayerRatings.editionSlug),
    );
}

/** Caller supplies only IDs from a publication-checked profile or season directory,
 * in the same read snapshot. CSV eligibility also requires an accepted registration in the source season. */
export async function readListedPlayerRatings(
  osuIds: number[],
  csvEditions: string[],
  legacy = false,
) {
  const result = new Map<number, Pick<ProfileRatings, "sip" | "etx">>();
  if (!osuIds.length) return result;
  const csv = csvEditions.length ? await acceptedCsv(osuIds, csvEditions) : [];
  // The overall view uses the most recent eligible observation per provider.
  // A selected edition never inherits another edition's fallback.
  const imported = new Map(
    csv
      .filter(
        ({ slug, settings }) =>
          !eventPreview(slug) &&
          seasonSettings({ slug, seasonSettings: settings ?? undefined })
            .ratings,
      )
      .map((row) => [row.osuId + ":" + row.source, row]),
  );

  const etxSnapshots = await readEtxRatingSnapshots(osuIds);
  const sipRows = await db()
    .select({
      osuId: sipRatingCache.osuId,
      value: sipRatingCache.value,
      snapshot: sipRatingCache.snapshot,
      fetchedAt: sipRatingCache.fetchedAt,
    })
    .from(sipRatingCache)
    .where(inArray(sipRatingCache.osuId, osuIds));
  const caches = new Map(sipRows.map((row) => [row.osuId, row]));
  const etxSchema = legacy ? legacyProfileEtxSchema : profileEtxSchema;
  for (const osuId of osuIds) {
    const cache = caches.get(osuId);
    const etxSnapshot = etxSnapshots.get(osuId);
    const sip = imported.get(osuId + ":sip");
    const etx = imported.get(osuId + ":etx");
    const api = profileSipApiSchema.safeParse(
      cache && {
        value: cache.value,
        snapshot: cache.snapshot,
        fetchedAt: cache.fetchedAt.toISOString(),
      },
    );
    const csvTotal = profileCsvTotalSchema.safeParse(
      sip && {
        value: sip.value,
        ...(!legacy && {
          editionSlug: sip.slug,
          ...(sip.season && { editionSeason: sip.season }),
        }),
        importedAt: sip.importedAt?.toISOString() ?? null,
      },
    );
    const saved = etxSnapshot?.rating;
    const providerStars = etxSchema.safeParse(
      saved && {
        value: saved.value,
        provisional: saved.provisional ?? null,
        outdated: saved.outdated ?? null,
        importedAt: etxSnapshot.fetchedAt.toISOString(),
        mods: saved.mods ?? null,
        ...(!legacy && { source: "api" }),
      },
    );
    // The older wire format cannot represent an unknown provider flag.
    const stars = providerStars.success
      ? providerStars
      : etxSchema.safeParse(
          etx && {
            value: etx.value,
            provisional: etx.provisional,
            outdated: etx.outdated,
            importedAt: etx.importedAt?.toISOString() ?? null,
            mods: etx.mods,
            ...(!legacy && {
              source: "csv",
              editionSlug: etx.slug,
              ...(etx.season && { editionSeason: etx.season }),
            }),
          },
        );
    result.set(osuId, {
      sip: {
        api: api.success ? api.data : null,
        csv: csvTotal.success ? csvTotal.data : null,
      },
      etx: stars.success ? stars.data : null,
    });
  }
  return result;
}
