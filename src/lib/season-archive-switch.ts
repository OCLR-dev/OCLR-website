import { sql } from "drizzle-orm";
import { db, inReadOnlyDataScope } from "@/db";
import { editionEvents } from "@/db/schema";
import { assertUserWriteChannel } from "./auth/staff";
import { ArchiveStop, seasonArchivePreview } from "./season-archive";

/** Maintenance CLI only. Use PostgreSQL role ownership, never a caller-supplied account. */
export async function switchSeasonArchive(
  action: "seal" | "restore",
  slug: string,
  revision: number,
  digest: string,
) {
  assertUserWriteChannel();
  if (
    (action !== "seal" && action !== "restore") ||
    inReadOnlyDataScope() ||
    !/^[0-9a-f]{64}$/.test(digest)
  )
    throw new ArchiveStop(
      "An operator session and a reviewed manifest digest are required.",
    );
  return db().transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL lock_timeout='5s'`);
    const {
      rows: [owner],
    } = await tx.execute<{ authorized: boolean; operator: string }>(sql`
      SELECT pg_has_role(current_user, relowner, 'USAGE') AS authorized, current_user AS operator
      FROM pg_class WHERE oid='edition_state'::regclass
    `);
    if (!owner?.authorized)
      throw new ArchiveStop(
        "Archive transitions require the database owner role.",
      );
    // Every change to the publication sources holds FOR KEY SHARE until commit.
    // Build a fresh read-only snapshot *after* all prior publications drain.
    const {
      rows: [current],
    } = await tx.execute<{ seal: string | null }>(sql`
      SELECT archive_seal AS seal FROM edition_state
      WHERE slug=${slug} AND configuration_version=${revision}
        AND configuration->>'published'='true' AND configuration->>'status'='completed'
        AND COALESCE(configuration->'archive', 'null'::jsonb) = 'null'::jsonb
      FOR UPDATE`);
    if (!current)
      throw new ArchiveStop(
        "The completed operational release or its version has changed.",
      );
    if (current.seal && current.seal !== digest)
      throw new ArchiveStop("A different archive is active.");
    if (action === "restore" && !current.seal)
      throw new ArchiveStop("No archive to restore.");
    const report = await seasonArchivePreview(slug, revision);
    if (!report.ready || report.digest !== digest)
      throw new ArchiveStop(
        "The release differs from the reviewed preview. Stop and compare manifests.",
      );
    if (action === "seal" && current.seal === digest)
      return { changed: false, digest };
    await tx.execute(
      sql`UPDATE edition_state SET archive_seal=${action === "seal" ? digest : null} WHERE slug=${slug}`,
    );
    await tx.insert(editionEvents).values({
      editionSlug: slug,
      kind:
        action === "seal" ? "season_archive_sealed" : "season_archive_restored",
      detail: {
        operator: owner.operator,
        revision,
        digest,
        manifest: report.manifest,
      },
    });
    return { changed: true, digest };
  });
}
