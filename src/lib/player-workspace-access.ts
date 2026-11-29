import { db } from "@/db";
import { captains, editionState, registrations } from "@/db/schema";
import { and, eq, isNotNull, or } from "drizzle-orm";

export type WorkspaceEdition = {
  slug: string;
  name: string;
  captain: boolean;
};

export function playerWorkspaceAccess(
  userId: number,
  slug?: string,
  reader: Pick<ReturnType<typeof db>, "select"> = db(),
) {
  return reader
    .select({ slug: editionState.slug, captainId: captains.userId })
    .from(editionState)
    .leftJoin(
      registrations,
      and(
        eq(registrations.editionSlug, editionState.slug),
        eq(registrations.userId, userId),
        eq(registrations.status, "accepted"),
      ),
    )
    .leftJoin(
      captains,
      and(
        eq(captains.editionSlug, editionState.slug),
        eq(captains.userId, userId),
        eq(captains.published, true),
      ),
    )
    .where(
      and(
        slug ? eq(editionState.slug, slug) : undefined,
        or(isNotNull(registrations.id), isNotNull(captains.userId)),
      ),
    );
}
