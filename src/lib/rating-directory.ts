import { sealedSeasonSlugs } from "./archive-guard";
import { db, readOnlyData } from "@/db";
import { registrations } from "@/db/schema";
import { and, asc, eq, inArray } from "drizzle-orm";
import { readTournamentSummaries } from "./tournament-reads";
import { seasonSettings } from "./season-settings";
import { eventPreview } from "./event-preview";
import { historicalDirectoryPlayerIds } from "./public-player-ids";

export async function ratingDirectory() {
  return readOnlyData(async () => {
    const sealed = await sealedSeasonSlugs(db());
    const slugs = (await readTournamentSummaries(true))
      .filter(
        ({ edition, archive }) =>
          !archive &&
          !sealed.has(edition.slug) &&
          !edition.slug.startsWith("dev-") &&
          !eventPreview(edition.slug) &&
          seasonSettings(edition).ratingRefresh,
      )
      .map(({ edition }) => edition.slug);
    const rows = slugs.length
      ? await db()
          .selectDistinct({ id: registrations.userId })
          .from(registrations)
          .where(
            and(
              inArray(registrations.editionSlug, slugs),
              eq(registrations.status, "accepted"),
            ),
          )
          .orderBy(asc(registrations.userId))
      : [];
    const current = new Set(rows.map((r) => r.id));
    const historicalIds = (await historicalDirectoryPlayerIds()).filter(
      (id) => !current.has(id),
    );
    return {
      current,
      historicalIds,
      available: slugs.length > 0 || historicalIds.length > 0,
    };
  });
}
