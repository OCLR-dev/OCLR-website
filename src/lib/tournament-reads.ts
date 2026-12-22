import { db } from "@/db";
import { draftSessions, editionState, registrations, teams } from "@/db/schema";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { tournamentNavigation } from "./admin-navigation";
import { archiveEditionStates } from "./archive-relations";
import { supportsArchiveStatistics } from "./archive-statistics-model";
import { privacyReady } from "./auth/config";
import type { User } from "./auth/sessions";
import {
  assertReadCapability,
  canRead,
  permits,
  staffAccess,
  type StaffGrant,
} from "./auth/staff";
import type { SavedTournament } from "./configuration-read-contracts";
import { remoteMode } from "./data-source";
import {
  editionSchema,
  enrollmentState,
  normalizeEditionBranding,
  type Edition,
} from "./editions";
import type { ExplicitReadData } from "./explicit-read-contracts";
import { assertRemoteSubject, frontendResource } from "./frontend-resource";
import {
  historicalArchiveSchema,
  publicHistoricalArchive,
} from "./historical-archive";
import { HttpError } from "./http-error";
import { inReadChannel } from "./read-channel";
import { compareTournamentSeasons } from "./tournament-order";
import { playerWorkspaceAccess } from "./player-workspace-access";
import { canViewStreaming } from "./streaming-staff";

type Reader = Pick<ReturnType<typeof db>, "select">;
export function storedEdition(
  row: Pick<
    typeof editionState.$inferSelect,
    | "configuration"
    | "slug"
    | "configurationVersion"
    | "createdAt"
    | "configurationUpdatedAt"
    | "registrationPausedAt"
  >,
): SavedTournament | undefined {
  if (!row.configuration) return undefined;
  return {
    edition: editionSchema.parse(
      normalizeEditionBranding({ ...row.configuration, slug: row.slug }),
    ),
    revision: row.configurationVersion,
    createdAt: row.createdAt,
    updatedAt: row.configurationUpdatedAt,
    registrationPaused: Boolean(row.registrationPausedAt),
  };
}
export async function readTournament(
  slug: string,
  reader?: Reader,
  publicOnly = false,
): Promise<SavedTournament | undefined> {
  if (remoteMode())
    return frontendResource<SavedTournament | undefined>(
      publicOnly ? "publicEnrollment" : "privateSavedTournament",
      { slug },
    );
  const [row] = await archiveEditionStates(reader ?? db(), publicOnly, slug);
  const saved = row ? storedEdition(row) : undefined;
  return saved && publicOnly && saved.edition.archive
    ? {
        ...saved,
        edition: {
          ...saved.edition,
          archive: publicHistoricalArchive(saved.edition.archive),
        },
      }
    : saved;
}
export async function readTournaments(publicOnly = false) {
  if (!process.env.DATABASE_URL) return [];
  const rows = await archiveEditionStates(db(), publicOnly);
  const result: SavedTournament[] = [];
  for (const row of rows) {
    const saved = storedEdition(row)!;
    result.push(
      publicOnly && saved.edition.archive
        ? {
            ...saved,
            edition: {
              ...saved.edition,
              archive: publicHistoricalArchive(saved.edition.archive),
            },
          }
        : saved,
    );
  }
  return result;
}

const archiveHeaderSchema = z.object({
  formatVersion: historicalArchiveSchema.shape.formatVersion,
  editionSlug: historicalArchiveSchema.shape.editionSlug,
  sourceUrl: historicalArchiveSchema.shape.sourceUrl,
  capturedOn: historicalArchiveSchema.shape.capturedOn,
});

/** The list needs source provenance and branding, without the saved archive body. */
export async function readTournamentSummaries(publicOnly = false) {
  if (!process.env.DATABASE_URL) return [];
  const configuration = editionState.configuration;
  const rows = await db()
    .select({
      slug: editionState.slug,
      configuration: sql<
        typeof editionState.$inferSelect.configuration
      >`${configuration} - 'archive'`,
      configurationVersion: editionState.configurationVersion,
      createdAt: editionState.createdAt,
      configurationUpdatedAt: editionState.configurationUpdatedAt,
      registrationPausedAt: editionState.registrationPausedAt,
      archive: sql`CASE WHEN ${configuration} ? 'archive' THEN
        jsonb_build_object(
          'formatVersion', ${configuration}->'archive'->'formatVersion',
          'editionSlug', ${configuration}->'archive'->'editionSlug',
          'sourceUrl', ${configuration}->'archive'->'sourceUrl',
          'capturedOn', ${configuration}->'archive'->'capturedOn'
        ) END`,
    })
    .from(editionState)
    .where(
      and(
        isNotNull(configuration),
        publicOnly ? sql`${configuration}->>'published' = 'true'` : undefined,
      ),
    )
    .orderBy(desc(editionState.configurationUpdatedAt), editionState.slug);
  return rows.map(({ archive, ...row }) => {
    const saved = storedEdition(row)!;
    const header = archiveHeaderSchema.nullable().parse(archive);
    if (
      header &&
      (header.editionSlug !== saved.edition.slug ||
        saved.edition.status !== "completed" ||
        saved.edition.registration)
    )
      throw new Error(
        "Historical archives require a matching completed edition without registration.",
      );
    return { ...saved, archive: header ?? undefined };
  });
}

export function tournamentReadiness(e: Edition) {
  return [
    { label: "Registration dates", ready: Boolean(e.registration) },
    { label: "Privacy configuration", ready: privacyReady() },
  ];
}
export function tournamentLinks(
  grants: Awaited<ReturnType<typeof staffAccess>>,
  slug: string,
) {
  const can = (cap: Parameters<typeof permits>[1]) =>
    canRead(grants, cap, slug);
  return tournamentNavigation.flatMap((group) =>
    group.items
      .filter(
        (item) =>
          (!item.capabilities || item.capabilities.some(can)) &&
          (item.path !== "statistics" || supportsArchiveStatistics(slug)) &&
          (item.path !== "pickem" ||
            (!inReadChannel() &&
              permits(grants, "configure_tournament", slug))),
      )
      .map((item) => ({
        href: `/admin/tournaments/${slug}${item.path ? `/${item.path}` : ""}`,
        label: item.label,
        group: group.label,
        exact: item.path === "",
      })),
  );
}
type TournamentList =
  import("./explicit-read-contracts").ExplicitReadData<"tournamentList">;
async function databaseTournamentList(actor: User): Promise<TournamentList> {
  const grants = await staffAccess(actor);
  if (!grants.length) throw new HttpError(403, "Staff access is required.");
  const rows = await readTournamentSummaries();
  return {
    canCreate: permits(grants, "configure_tournament"),
    rows: rows
      .filter((row) =>
        grants.some(
          (g) => !g.editionSlug || g.editionSlug === row.edition.slug,
        ),
      )
      .map((row) => ({
        slug: row.edition.slug,
        name: row.edition.name,
        season: row.edition.season,
        status: row.edition.status,
        published: row.edition.published,
        brandPreset:
          row.edition.seasonSettings?.artwork?.dashboard ??
          row.edition.seasonSettings?.branding,
        registrationState: !row.edition.registration
          ? "not_configured"
          : row.registrationPaused ||
              row.edition.status === "completed" ||
              enrollmentState(row.edition) === "closed"
            ? "closed"
            : row.edition.registration.enabled === false
              ? "paused"
              : enrollmentState(row.edition) === "open" && !privacyReady()
                ? "unavailable"
                : enrollmentState(row.edition),
        registration: row.edition.registration
          ? {
              opensAt: row.edition.registration.opensAt,
              closesAt: row.edition.registration.closesAt,
            }
          : null,
        timeZone: row.edition.timeZone,
        updatedAt: row.updatedAt,
        links: tournamentLinks(grants, row.edition.slug),
      }))
      .sort(compareTournamentSeasons),
  };
}
export async function tournamentList(actor: User): Promise<TournamentList> {
  if (remoteMode()) {
    await assertRemoteSubject(actor.osuId);
    return frontendResource<TournamentList>("tournamentList");
  }
  return databaseTournamentList(actor);
}

export async function competitionStructureProtected(
  slug: string,
  locked: boolean,
  reader: Reader,
) {
  if (locked) return true;
  const [session] = await reader
    .select({ state: draftSessions.state })
    .from(draftSessions)
    .where(eq(draftSessions.editionSlug, slug));
  const [finalTeam] = await reader
    .select({ id: teams.id })
    .from(teams)
    .where(and(eq(teams.editionSlug, slug), isNotNull(teams.finalizedAt)))
    .limit(1);
  return (
    Boolean(finalTeam) ||
    Boolean(session && !["setup", "aborted"].includes(session.state))
  );
}
type TournamentForAdmin = ExplicitReadData<"tournamentForAdmin">;
async function databaseTournamentForAdmin(
  actor: User,
  slug: string,
): Promise<TournamentForAdmin> {
  return db().transaction(
    async (tx) => {
      await assertReadCapability(actor, "configure_tournament", slug, tx);
      const [state] = await archiveEditionStates(tx, false, slug);
      const row = state && storedEdition(state);
      if (!row) throw new HttpError(404, "Tournament not found.");
      const [applications] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(registrations)
        .where(eq(registrations.editionSlug, slug));
      return {
        ...row,
        fmPolicy: {
          fmMode: state.fmMode,
          fmRestrictions: state.fmRestrictions,
        },
        applications: applications.count,
        readiness: tournamentReadiness(row.edition),
        links: tournamentLinks(await staffAccess(actor, tx), slug),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
export async function tournamentForAdmin(
  actor: User,
  slug: string,
): Promise<TournamentForAdmin> {
  if (remoteMode()) {
    await assertRemoteSubject(actor.osuId);
    const workspace = await frontendResource<TournamentForAdmin>(
      "tournamentForAdmin",
      { slug },
    );
    return {
      ...workspace,
      // Older remote backends still include the retired check.
      readiness: workspace.readiness.filter(
        (item) => item.label !== "Registration unlocked",
      ),
    };
  }
  return databaseTournamentForAdmin(actor, slug);
}

export function publicEditionSummary(
  e: Edition,
  availability: ReturnType<typeof enrollmentState> | "unavailable",
) {
  return {
    slug: e.slug,
    name: e.name,
    season: e.season,
    summary: e.summary,
    status: e.status,
    timeZone: e.timeZone,
    branding: e.branding,
    rules: e.rules,
    eligibility: e.eligibility,
    automaticEligibility: e.automaticEligibility ?? null,
    rankGraceRange: e.rankGraceRange ?? null,
    schedule: e.schedule,
    registration: e.registration
      ? {
          opensAt: e.registration.opensAt,
          closesAt: e.registration.closesAt,
          withdrawUntil: e.registration.withdrawUntil,
          state: availability,
        }
      : null,
  };
}

export type WorkspaceEdition = {
  slug: string;
  name: string;
  player: boolean;
  captain: boolean;
  mappools: boolean;
  fixtures: boolean;
  streaming: boolean;
};

const siteEditionSchema = z.object({
  slug: editionSchema.shape.slug,
  name: editionSchema.shape.name,
  season: editionSchema.shape.season,
  status: editionSchema.shape.status,
  published: editionSchema.shape.published,
  defaultAppearance: editionSchema.shape.defaultAppearance,
  archived: z.boolean(),
});

async function readSiteEditions() {
  const configuration = editionState.configuration;
  const rows = await db()
    .select({
      slug: editionState.slug,
      name: sql`${configuration}->'name'`,
      season: sql`${configuration}->'season'`,
      status: sql`${configuration}->'status'`,
      published: sql`${configuration}->'published'`,
      defaultAppearance: sql`${configuration}->'defaultAppearance'`,
      archived: sql<boolean>`${configuration} ? 'archive'`,
    })
    .from(editionState)
    .where(isNotNull(configuration))
    .orderBy(desc(editionState.configurationUpdatedAt), editionState.slug);
  return rows.map((row) => siteEditionSchema.parse(row));
}

/** Resolve presentation data together so the root layout reads each edition once. */
export async function tournamentSiteContext(
  actor: User | null,
  chatEnabled = false,
  navigationGrants?: Promise<StaffGrant[]>,
) {
  const empty = {
    scopes: [],
    chatEditions: [],
    navigationEditions: [],
    workspaceEditions: [],
  };
  if (!process.env.DATABASE_URL) return empty;
  try {
    const [grants, tournaments, workspaceAccess] = await Promise.all([
      actor
        ? (navigationGrants?.catch(() => staffAccess(actor)) ??
          staffAccess(actor))
        : [],
      readSiteEditions(),
      actor ? playerWorkspaceAccess(actor.osuId).catch(() => []) : [],
    ]);
    const byEdition = new Map(
      workspaceAccess.map((access) => [access.slug, access]),
    );
    const statusOrder = { live: 0, upcoming: 1, completed: 2 };
    const workspaceEditions: WorkspaceEdition[] = tournaments
      .toSorted(
        (a, b) =>
          statusOrder[a.status] - statusOrder[b.status] ||
          compareTournamentSeasons(a, b),
      )
      .flatMap(({ slug, name, published, archived }) => {
        const player = published && !archived && byEdition.has(slug);
        const captain = player && byEdition.get(slug)?.captainId != null;
        const mappools = canRead(grants, "view_replays", slug);
        const fixtures =
          canRead(grants, "manage_fixtures", slug) ||
          canRead(grants, "record_results", slug);
        const streaming = canViewStreaming(grants, slug);
        return player || mappools || fixtures || streaming
          ? [{ slug, name, player, captain, mappools, fixtures, streaming }]
          : [];
      });
    const scopes = tournaments.flatMap((edition) => {
      const staff = grants.some(
        (g) => !g.editionSlug || g.editionSlug === edition.slug,
      );
      return edition.published || staff
        ? [
            {
              slug: edition.slug,
              defaultAppearance: edition.defaultAppearance ?? null,
              published: edition.published,
              staff,
            },
          ]
        : [];
    });
    const navigationEditions = tournaments.flatMap((edition) =>
      edition.published
        ? [
            {
              slug: edition.slug,
              name: edition.name,
              season: edition.season,
              status: edition.status,
            },
          ]
        : [],
    );
    return {
      scopes,
      chatEditions: chatEnabled ? navigationEditions : [],
      navigationEditions,
      workspaceEditions,
    };
  } catch {
    console.error(
      "Tournament appearance defaults are temporarily unavailable.",
    );
    return empty;
  }
}
