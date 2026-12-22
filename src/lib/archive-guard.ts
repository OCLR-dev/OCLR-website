import { eq, sql, getTableColumns } from "drizzle-orm";
import type { db } from "@/db";
import { editionState } from "@/db/schema";
import { HttpError } from "./http-error";

// Native seals retain the completed-season read model, including private workspaces.
const sealed = sql<boolean>`${editionState}.archive_seal IS NOT NULL`;
const archivePresent = sql<boolean>`${editionState.configuration}->'archive' IS NOT NULL AND ${editionState.configuration}->'archive' <> 'null'::jsonb`;

/** Only the operator seal moves an operational season to historical refresh. */
export async function sealedSeasonSlugs(
  reader: Pick<ReturnType<typeof db>, "select">,
) {
  const rows = await reader
    .select({ slug: editionState.slug })
    .from(editionState)
    .where(sealed);
  return new Set(rows.map((row) => row.slug));
}

/** Live-workspace eligibility needs an archive flag, not its source content. */
export async function editionOperationState(
  slug: string,
  reader: Pick<ReturnType<typeof db>, "select">,
) {
  const [row] = await reader
    .select({
      state: {
        ...getTableColumns(editionState),
        configuration: sql<
          (typeof editionState.$inferSelect)["configuration"]
        >`${editionState.configuration} - 'archive'`,
      },
      hasArchive: archivePresent,
    })
    .from(editionState)
    .where(eq(editionState.slug, slug));
  return row ? { ...row.state, hasArchive: row.hasArchive } : undefined;
}

/** Call under the edition row lock shared with archive import. */
export async function assertOperationalEdition(
  slug: string,
  reader: Pick<ReturnType<typeof db>, "select">,
) {
  const [state] = await reader
    .select({
      configured: sql<boolean>`jsonb_typeof(${editionState.configuration})='object'`,
      archive: archivePresent,
      sealed,
    })
    .from(editionState)
    .where(eq(editionState.slug, slug));
  if (!state?.configured) throw new HttpError(404, "Tournament not found.");
  if (state.sealed)
    throw new HttpError(409, "This tournament has been archived.");
  if (state.archive)
    throw new HttpError(
      409,
      "Historical archives are edited through the archive importer.",
    );
}
