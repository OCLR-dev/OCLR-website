import { db } from "@/db";
import {
  editionState,
  fixtureCommentators,
  fixtureReferees,
  fixtureStreams,
  fixtures,
  staffRoles,
  userProfileCache,
  users,
} from "@/db/schema";
import {
  and,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import type { RatingReader } from "./approved-rating-games";
import { bootstrapAdminIds } from "./auth/staff";
import { remoteMode } from "./data-source";
import { frontendResource } from "./frontend-resource";
import type { ExplicitReadData } from "./explicit-read-contracts";
type PublicStaff = ExplicitReadData<"publicStaff">;
const publishedStaffGrant = and(
  eq(staffRoles.aboutPublished, true),
  isNull(staffRoles.revokedAt),
);

export async function publicFixtureStaff(tx: RatingReader, slug: string) {
  const bootstrapAdmins = bootstrapAdminIds();
  function assignments(
    table:
      | typeof fixtureReferees
      | typeof fixtureStreams
      | typeof fixtureCommentators,
    role: "referee" | "streamer" | "commentator",
  ) {
    const activeRole = exists(
      tx
        .select({ id: staffRoles.id })
        .from(staffRoles)
        .where(
          and(
            eq(staffRoles.userId, table.userId),
            role === "referee"
              ? inArray(staffRoles.role, ["referee", "admin"])
              : eq(staffRoles.role, role),
            isNull(staffRoles.revokedAt),
            or(
              isNull(staffRoles.editionSlug),
              eq(staffRoles.editionSlug, slug),
            ),
          ),
        ),
    );
    const authorized =
      role === "referee" && bootstrapAdmins.length > 0
        ? or(activeRole, inArray(table.userId, bootstrapAdmins))
        : activeRole;
    return tx
      .select({
        fixtureId: table.fixtureId,
        name: users.username,
        osuId: users.osuId,
      })
      .from(table)
      .innerJoin(fixtures, eq(fixtures.id, table.fixtureId))
      .innerJoin(users, eq(users.osuId, table.userId))
      .where(
        and(
          eq(fixtures.editionSlug, slug),
          isNotNull(fixtures.publishedAt),
          authorized,
        ),
      )
      .orderBy(users.username, users.osuId);
  }
  const referees = await assignments(fixtureReferees, "referee");
  const streams = await assignments(fixtureStreams, "streamer");
  const commentators = await assignments(fixtureCommentators, "commentator");
  return {
    refereesByFixture: Map.groupBy(referees, ({ fixtureId }) => fixtureId),
    commentatorsByFixture: Map.groupBy(
      commentators,
      ({ fixtureId }) => fixtureId,
    ),
    streamerByFixture: new Map(
      streams.map(({ fixtureId, name, osuId }) => [fixtureId, { name, osuId }]),
    ),
  };
}

async function databasePublicStaff(): Promise<PublicStaff> {
  if (!process.env.DATABASE_URL) return [];
  const rows = await db()
    .select({
      osuId: users.osuId,
      username: users.username,
      countryCode: sql<
        string | null
      >`${userProfileCache.profile}->>'countryCode'`,
      role: staffRoles.role,
      editionSlug: staffRoles.editionSlug,
      editionName: sql<string | null>`${editionState.configuration}->>'name'`,
    })
    .from(staffRoles)
    .innerJoin(users, eq(users.osuId, staffRoles.userId))
    .leftJoin(
      userProfileCache,
      and(
        eq(userProfileCache.osuId, users.osuId),
        eq(userProfileCache.mode, "osu"),
        sql`${userProfileCache.errorStatus} IS DISTINCT FROM 404`,
      ),
    )
    .leftJoin(editionState, eq(editionState.slug, staffRoles.editionSlug))
    .where(
      and(
        publishedStaffGrant,
        or(
          isNull(staffRoles.editionSlug),
          sql`${editionState.configuration}->>'published' = 'true'`,
        ),
      ),
    )
    .orderBy(users.username, staffRoles.role, staffRoles.editionSlug);
  const people = new Map<number, PublicStaff[number]>();
  for (const row of rows) {
    if (row.editionSlug && !row.editionName) continue;
    const person = people.get(row.osuId) ?? {
      osuId: row.osuId,
      username: row.username,
      countryCode: row.countryCode,
      roles: [],
    };
    person.roles.push({
      role: row.role,
      edition: row.editionSlug
        ? { slug: row.editionSlug, name: row.editionName! }
        : null,
    });
    people.set(row.osuId, person);
  }
  return [...people.values()];
}
export async function publicStaff(): Promise<PublicStaff> {
  if (remoteMode()) {
    return frontendResource<PublicStaff>("publicStaff");
  }
  return databasePublicStaff();
}
