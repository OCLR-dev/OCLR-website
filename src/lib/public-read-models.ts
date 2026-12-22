import { publicSeasonSettings, seasonSettings } from "./season-settings";
import { isActiveFixtureStatus } from "./fixture-status";
import { compareTournamentSeasons } from "./tournament-order";
import { db, readOnlyData } from "@/db";
import {
  registrations,
  importedPlayerRatings,
  sipRatingCache,
} from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";

import {
  readTournament,
  readTournamentSummaries,
  publicEditionSummary,
} from "./tournament-reads";
import { registrationAvailability } from "./registration-reads";
import { privacyContact, privacyReady } from "./auth/config";
import { readSiteSettings } from "./site-settings";
import { enrollmentState, type Edition } from "./editions";
import { publicPlayerFilters, publicPlayersForEditions } from "./players";
import { publicPlayerIntroductions } from "./player-messages";
import {
  cachedDirectoryStatistics,
  type DirectoryStatistics,
} from "./osu-profiles";
import { readCachedOtrRatings } from "./otr-rating-cache";
import { readDirectoryEtxRatings } from "./etx-rating";
import { historicalPlayerDirectorySeason } from "./historical-player-directory";
import { parseOsuProfile, type ProfileMode } from "./osu-profile-model";
import { readSavedPlayerProfile } from "./player-profiles";
import { defaultLocale, locales } from "@/i18n/config";
import { profileBws } from "./bws";
import { publishedTeams } from "./team-reads";
import { publicMappools } from "./mappool-reads";
import { publicStaff } from "./public-staff";
import { publicDraft, releasedDraftData } from "./draft-reads";
import { publicCompetition } from "./public-competition";
import { draftAwardTiers, awardTierLabel } from "./award-tiers";
import { archiveCounts, type HistoricalArchive } from "./historical-archive";
import {
  historicalRulebook,
  historicalRulebookSeason,
} from "./historical-rulebooks";
import { archiveKeyVisual } from "./archive-key-visual";
import { informationPreview } from "./tournament-information";
import { eventPreview } from "./event-preview";
import { DeveloperApiError } from "./developer-api";
import {
  historicalOverviewSchema,
  publicTournamentSchema,
  publicTournamentSummarySchema,
  publicPlayerSchema,
  publicPlayerProfileSchema,
  privateTournamentSchema,
  privateTournamentSummarySchema,
  savedProfileSchema,
  savedOsuProfileSchema,
  siteSchema,
  type ReadDataSource,
  type PublicPlayer,
  type PublicTournament,
} from "./read-api-contract";

type StoredTournament = NonNullable<Awaited<ReturnType<typeof readTournament>>>;
export function editionDataSource(
  row: StoredTournament,
  archive: Pick<HistoricalArchive, "capturedOn"> | undefined = row.edition
    .archive,
): ReadDataSource {
  return {
    kind: archive
      ? "historical_archive"
      : informationPreview(row.edition.slug)
        ? "preview"
        : "database",
    revision: row.revision,
    updatedAt: row.updatedAt.toISOString(),
    capturedOn: archive?.capturedOn ?? null,
  };
}
/** Server-only common context. API callers must project through the schemas below. */
export async function publicEditionContext(slug: string) {
  if (!process.env.DATABASE_URL)
    throw new DeveloperApiError(404, "NOT_FOUND", "Tournament not found.");
  const row = await readTournament(slug, db(), true);
  if (!row)
    throw new DeveloperApiError(404, "NOT_FOUND", "Tournament not found.");
  return { ...row, source: editionDataSource(row) };
}
export function historicalTournamentOverview(
  edition: Edition,
  archive: HistoricalArchive,
) {
  const { teams, players, results, pools, maps } = archiveCounts(archive);
  return historicalOverviewSchema.parse({
    kind: "historical_archive",
    counts: { teams, players, results, pools, maps },
    keyVisual: archiveKeyVisual(archive, edition.branding.keyVisual) ?? null,
    rulebook: historicalRulebook(archive, edition.rules),
    rulebookSeason: historicalRulebook(archive, edition.rules)
      ? (historicalRulebookSeason(
          historicalRulebook(archive, edition.rules)!,
        ) ?? null)
      : null,
  });
}
function summary(
  row: StoredTournament,
  availability: Awaited<ReturnType<typeof registrationAvailability>>,
  archive: Pick<HistoricalArchive, "capturedOn" | "sourceUrl"> | undefined = row
    .edition.archive,
) {
  const fields = publicEditionSummary(row.edition, availability);
  return publicTournamentSummarySchema.parse({
    source: editionDataSource(row, archive),
    slug: fields.slug,
    name: fields.name,
    season: fields.season,
    ...(row.edition.community && { community: row.edition.community }),
    ...(row.edition.timeline && { timeline: row.edition.timeline }),
    ...(row.edition.seasonSettings && {
      seasonSettings: publicSeasonSettings(row.edition.seasonSettings),
    }),
    summary: fields.summary,
    status: fields.status,
    timeZone: fields.timeZone,
    branding: {
      ...fields.branding,
      logo:
        fields.branding.logo ??
        (archive ? (archiveKeyVisual(archive, null)?.src ?? null) : null),
    },
    defaultAppearance: row.edition.defaultAppearance ?? null,
    registration: fields.registration,
  });
}
function listRegistrationState(row: StoredTournament, asOf: Date) {
  const state = enrollmentState(row.edition, asOf);
  if (state !== "open") return state;
  if (!privacyReady()) return "unavailable";
  return row.registrationPaused ? "closed" : "open";
}

export async function publicTournamentListModel(at = Date.now()) {
  const asOf = new Date(at);
  return (await readTournamentSummaries(true))
    .map((row) => summary(row, listRegistrationState(row, asOf), row.archive))
    .sort(compareTournamentSeasons);
}
export async function privateTournamentListModel(at = Date.now()) {
  const asOf = new Date(at);
  return (await readTournamentSummaries())
    .map((row) =>
      privateTournamentSummarySchema.parse({
        ...summary(row, listRegistrationState(row, asOf), row.archive),
        published: row.edition.published,
        registrationPaused: row.registrationPaused,
      }),
    )
    .sort(compareTournamentSeasons);
}
export async function privateTournamentModel(slug: string) {
  const row = await readTournament(slug);
  if (!row)
    throw new DeveloperApiError(404, "NOT_FOUND", "Tournament not found.");
  const { archive, ...configuration } = row.edition;
  return privateTournamentSchema.parse({
    source: editionDataSource(row),
    configuration,
    registrationPaused: row.registrationPaused,
    archive: archive
      ? {
          sourceUrl: archive.sourceUrl,
          capturedOn: archive.capturedOn,
          counts: historicalTournamentOverview(row.edition, archive).counts,
        }
      : null,
  });
}
export async function publicSiteModel() {
  const settings = await readSiteSettings();
  return siteSchema.parse({
    name: "osu! Chinese League Rookie (OCLR)",
    defaultAppearance: settings.defaultAppearance,
    defaultLocale,
    locales: [...locales],
    privacyContact: privacyContact(),
  });
}
/** Calls may contain nested transactions. Serial execution preserves savepoint isolation. */
async function databaseOverview(
  slug: string,
): Promise<Extract<PublicTournament["overview"], { kind: "database" }>> {
  const unavailable: Extract<
    PublicTournament["overview"],
    { kind: "database" }
  >["unavailable"] = [];
  async function load<T>(
    name: (typeof unavailable)[number],
    read: () => Promise<T>,
    fallback: T,
  ): Promise<T> {
    try {
      return await read();
    } catch {
      unavailable.push(name);
      return fallback;
    }
  }
  const teams = await load("teams", () => publishedTeams(slug), []);
  const pools = await load("pools", () => publicMappools(slug), []);
  const staff = await load("staff", publicStaff, []);
  const draft = await load("draft", () => publicDraft(slug), null);
  const competition = await load(
    "competition",
    () => publicCompetition(slug),
    null,
  );
  const next = competition?.fixtures
    .filter(
      (fixture) => !fixture.result && isActiveFixtureStatus(fixture.status),
    )
    .sort((a, b) =>
      (a.scheduledAt ?? "9999").localeCompare(b.scheduledAt ?? "9999"),
    )[0];
  const organization = new Map<string, { name: string; href: string }[]>();
  for (const person of staff)
    for (const grant of person.roles) {
      if (grant.edition && grant.edition.slug !== slug) continue;
      const members = organization.get(grant.role) ?? [];
      const href = `https://osu.ppy.sh/users/${person.osuId}`;
      if (!members.some((member) => member.href === href))
        members.push({ name: person.username, href });
      organization.set(grant.role, members);
    }
  return {
    kind: "database",
    unavailable,
    hasFixtures: Boolean(competition?.fixtures.length),
    teams: teams.map((team) => ({
      id: team.id,
      name: team.name,
      captainId: team.captainId,
      captainName: team.captainName,
      members:
        team.members?.map((person) => ({
          osuId: person.osuId,
          username: person.username,
        })) ?? null,
    })),
    pools: pools.map((pool) => ({
      id: pool.id,
      roundName: pool.roundName,
      entries: pool.entries.map((entry) => ({
        category: entry.category,
        title: `${entry.metadata.artist} — ${entry.metadata.title} [${entry.metadata.difficulty}]`,
        href: `https://osu.ppy.sh/beatmaps/${entry.beatmapId}`,
      })),
    })),
    organization: [...organization].map(([role, members]) => ({
      role,
      members,
    })),
    draft: draft ? { state: draft.state } : null,
    nextFixture: next
      ? {
          id: next.id,
          roundName: next.roundName,
          scheduledAt: next.scheduledAt,
        }
      : null,
  };
}
export async function publicTournamentModel(slug: string) {
  const row = await publicEditionContext(slug);
  const preview = informationPreview(slug);
  const overview = row.edition.archive
    ? historicalTournamentOverview(row.edition, row.edition.archive)
    : preview
      ? { kind: "preview" as const, document: preview }
      : await databaseOverview(slug);
  const availability = await registrationAvailability(row.edition);
  const publicFields = publicEditionSummary(row.edition, availability);
  return publicTournamentSchema.parse({
    ...summary(row, availability),
    rules: publicFields.rules,
    eligibility: publicFields.eligibility,
    automaticEligibility: publicFields.automaticEligibility,
    rankGraceRange: publicFields.rankGraceRange,
    schedule: publicFields.schedule,
    seasonWindow: row.edition.archive?.season ?? null,
    overview,
  });
}
/** Source choice is shared with historical SSR; current cache never overwrites history. */
export function historicalPlayerModel(
  edition: Edition,
  archive: HistoricalArchive,
  source: ReadDataSource,
  exactOsuId?: number,
) {
  const players =
    exactOsuId === undefined
      ? archive.players
      : archive.players.filter((player) => player.osuId === exactOsuId);
  return players.map((player) =>
    publicPlayerSchema.parse({
      source,
      osuId: player.osuId,
      username: player.username,
      editionSlug: edition.slug,
      editionName: edition.name,
      team: player.teamId
        ? {
            id: player.teamId,
            name: archive.teams.find((team) => team.id === player.teamId)!.name,
          }
        : null,
      captain: player.role === "captain",
      role: player.role,
      participation: "historical",
      coachedTeams: [],
      tier: player.tier,
      tierLabel: player.tier === null ? null : awardTierLabel(player.tier),
      bio: null,
      statistics: {
        globalRank: null,
        pp: null,
        fetchedAt: null,
        state: "not_recorded",
      },
    }),
  );
}
async function releasedTiers(
  slug: string,
  identities: { osuId: number; captain: boolean }[],
) {
  const captainIds = identities
    .filter((player) => player.captain)
    .map((player) => player.osuId);
  const draft = await releasedDraftData(slug, true);
  if (!draft) return new Map(captainIds.map((id) => [id, 0]));
  const picks = draft.snapshot.picks.map((pick) => ({
    playerId: pick.player.osuId,
    teamId: pick.team.id,
    turnIndex: pick.turnIndex,
  }));
  // Held-back snapshots do not establish the current custom turn sequence.
  return new Map(
    draftAwardTiers(draft.turnSequence, picks, captainIds).map((tier) => [
      tier.userId,
      tier.tier,
    ]),
  );
}
function directoryStatistics(
  saved: DirectoryStatistics | undefined,
  unavailable: boolean,
): PublicPlayer["statistics"] {
  return {
    globalRank:
      saved?.globalRank && saved.globalRank > 0 ? saved.globalRank : null,
    pp: saved?.pp ?? null,
    fetchedAt: saved?.fetchedAt ?? null,
    state: saved
      ? saved.stale
        ? "stale"
        : "fresh"
      : unavailable
        ? "unavailable"
        : "missing",
  };
}

async function currentHistoricalRatings(osuIds: number[], asOf?: number) {
  // Use serial savepoints so one unavailable cache leaves the roster and
  // other providers readable within the same publication snapshot.
  const statistics = await db()
    .transaction(() => cachedDirectoryStatistics(osuIds, asOf))
    .catch(() => undefined);
  const otr = await db()
    .transaction(() => readCachedOtrRatings(osuIds))
    .catch(() => undefined);
  const etx = await db()
    .transaction(() => readDirectoryEtxRatings(osuIds))
    .catch(() => undefined);
  const sipRows = osuIds.length
    ? await db()
        .transaction(() =>
          db()
            .select({
              osuId: sipRatingCache.osuId,
              value: sipRatingCache.value,
            })
            .from(sipRatingCache)
            .where(inArray(sipRatingCache.osuId, osuIds)),
        )
        .catch(() => [])
    : [];
  const sip = new Map(sipRows.map(({ osuId, value }) => [osuId, value]));
  return (player: PublicPlayer): PublicPlayer => ({
    ...player,
    statistics: directoryStatistics(
      statistics?.statistics.get(player.osuId),
      !statistics,
    ),
    currentRatings: {
      otr: otr?.get(player.osuId)?.value ?? null,
      sip: sip.get(player.osuId) ?? null,
      etx: etx?.get(player.osuId)?.value ?? null,
    },
  });
}

/** Full SSR list, with bounded saved-cache reads and no provider refresh/claims. */
export async function publicPlayerDirectoryModel(
  slug: string,
  search: string | { osuId: number } = "",
  asOf?: number,
  historicalRatings = false,
) {
  if (!process.env.DATABASE_URL)
    throw new DeveloperApiError(404, "NOT_FOUND", "Tournament not found.");
  const q = typeof search === "string" ? search : "";
  const exactOsuId = typeof search === "string" ? undefined : search.osuId;
  return readOnlyData(() =>
    readPublicPlayerDirectory(slug, q, asOf, historicalRatings, exactOsuId),
  );
}
async function readPublicPlayerDirectory(
  slug: string,
  q: string,
  asOf: number | undefined,
  historicalRatings: boolean,
  exactOsuId?: number,
) {
  const row = await publicEditionContext(slug);
  if (row.edition.archive) {
    const all = historicalPlayerModel(
      row.edition,
      row.edition.archive,
      row.source,
      exactOsuId,
    );
    const aliases = await (
      await import("./player-identity")
    ).visiblePlayerNames(all.map((p) => p.osuId));
    const current = historicalRatings && historicalPlayerDirectorySeason(slug);
    const query = q.trim().toLowerCase();
    const players = all
      .map((player) => ({
        ...player,
        previousUsernames: [
          ...new Set(
            aliases
              .filter((n) => n.osuId === player.osuId)
              .map((n) => n.username),
          ),
        ],
      }))
      .filter(
        (player) =>
          `${player.username} ${player.osuId} ${current ? "" : (player.team?.name ?? "")}`
            .toLowerCase()
            .includes(query) ||
          player.previousUsernames.some((name) =>
            name.toLowerCase().includes(query),
          ),
      );
    const projectRatings = current
      ? await currentHistoricalRatings(
          players.map(({ osuId }) => osuId),
          asOf,
        )
      : undefined;
    return {
      source: row.source,
      rows: projectRatings ? players.map(projectRatings) : players,
      refreshIds: [] as number[],
      order: "archive-source" as const,
    };
  }
  const preview = eventPreview(slug);
  if (preview)
    return {
      source: row.source,
      rows: preview.players
        .filter((p) =>
          exactOsuId === undefined
            ? `${p.name} ${p.id} ${p.team ?? ""}`
                .toLowerCase()
                .includes(q.trim().toLowerCase())
            : p.id === exactOsuId,
        )
        .map((p) =>
          publicPlayerSchema.parse({
            source: row.source,
            osuId: p.id,
            username: p.name,
            editionSlug: slug,
            editionName: row.edition.name,
            team: p.team ? { id: p.team, name: p.team } : null,
            captain: p.captain,
            role: p.captain ? "captain" : "player",
            participation: "accepted",
            coachedTeams: [],
            tier: null,
            tierLabel: null,
            bio: p.bio ?? null,
            statistics: {
              globalRank: p.rank,
              pp: p.pp,
              fetchedAt: null,
              state: "preview",
            },
          }),
        ),
      refreshIds: [] as number[],
      order: "preview-source" as const,
    };
  const result = await publicPlayersForEditions(
    publicPlayerFilters({ edition: slug, q }),
    [row.edition],
    exactOsuId,
  );
  const aliases = await (
    await import("./player-identity")
  ).visiblePlayerNames(result.rows.map((p) => p.osuId));
  let statisticsUnavailable = false;
  // A saved-cache query failure should not abort the rest of the directory's
  // read-only transaction. Run it serially within a savepoint.
  const { statistics, refreshIds } = await db()
    .transaction(() =>
      cachedDirectoryStatistics(
        result.rows.map((player) => player.osuId),
        asOf,
      ),
    )
    .catch(() => {
      statisticsUnavailable = true;
      return { statistics: new Map(), refreshIds: [] as number[] };
    });
  const introductions = await publicPlayerIntroductions(
    slug,
    result.rows.map((player) => player.osuId),
    row.edition.registration?.publicIntroductionQuestionId,
  );
  const tiers = await releasedTiers(slug, result.rows);
  const imported = new Map<
    number,
    NonNullable<PublicPlayer["importedRatings"]>
  >();
  const directory = new Map<number, PublicPlayer["directoryRatings"]>();
  if (seasonSettings(row.edition).ratings && result.rows.length) {
    const ids = result.rows.map((player) => player.osuId);
    const otr = await db()
      .transaction(() => readCachedOtrRatings(ids))
      .catch(() => undefined);
    const etx = await db()
      .transaction(() => readDirectoryEtxRatings(ids))
      .catch(() => undefined);
    for (const id of ids)
      directory.set(id, {
        otr: otr?.get(id)?.value ?? null,
        etx: etx?.get(id),
      });
    const rows = await db()
      .select({
        userId: importedPlayerRatings.userId,
        value: importedPlayerRatings.value,
        provisional: importedPlayerRatings.provisional,
        outdated: importedPlayerRatings.outdated,
      })
      .from(importedPlayerRatings)
      .innerJoin(
        registrations,
        and(
          eq(registrations.userId, importedPlayerRatings.userId),
          eq(registrations.editionSlug, slug),
          eq(registrations.status, "accepted"),
        ),
      )
      .where(
        and(
          eq(importedPlayerRatings.editionSlug, slug),
          eq(importedPlayerRatings.source, "etx"),
          inArray(importedPlayerRatings.userId, ids),
        ),
      );
    for (const { userId, value, provisional, outdated } of rows)
      imported.set(userId, { etx: { value, provisional, outdated } });

    const sip = await db()
      .select({ osuId: sipRatingCache.osuId, value: sipRatingCache.value })
      .from(sipRatingCache)
      .where(inArray(sipRatingCache.osuId, ids));
    for (const { osuId, value } of sip)
      if (value !== null)
        imported.set(osuId, { ...imported.get(osuId), sip: value });
  }
  return {
    source: row.source,
    refreshIds,
    order: "username-then-osu-id" as const,
    rows: result.rows.map((player): PublicPlayer => {
      const saved = statistics.get(player.osuId);
      const tier = tiers.get(player.osuId) ?? null;
      const importedRatings = imported.get(player.osuId);
      return publicPlayerSchema.parse({
        ...player,
        ...(importedRatings && { importedRatings }),
        ...(directory.has(player.osuId) && {
          directoryRatings: directory.get(player.osuId),
        }),
        previousUsernames: aliases
          .filter((n) => n.osuId === player.osuId)
          .map((n) => n.username),
        role:
          player.participation === "coach"
            ? "coach"
            : player.captain
              ? "captain"
              : "player",
        source: row.source,
        coachedTeams: player.coachedTeams ?? [],
        tier,
        tierLabel: tier === null ? null : awardTierLabel(tier),
        bio: introductions.get(player.osuId) ?? null,
        statistics: directoryStatistics(saved, statisticsUnavailable),
      });
    }),
  };
}
export async function savedProfileModel(osuId: number, mode: ProfileMode) {
  const snapshot = await readSavedPlayerProfile(osuId, mode);
  const parsed = savedOsuProfileSchema.safeParse(snapshot?.profile);
  if (
    !snapshot ||
    !parsed.success ||
    parsed.data.osuId !== osuId ||
    parsed.data.ruleset !== mode
  )
    throw new DeveloperApiError(
      404,
      "PROFILE_SNAPSHOT_NOT_FOUND",
      "No saved profile is available.",
    );
  return savedProfileSchema.parse({
    source: {
      kind: "saved_profile",
      revision: null,
      updatedAt: parsed.data.fetchedAt,
      capturedOn: null,
    },
    state: snapshot.stale ? "stale" : "fresh",
    profile: parsed.data,
  });
}
export async function publicPlayerProfileModel(
  slug: string,
  input: string,
  mode: ProfileMode,
) {
  const identity = parseOsuProfile(input, mode);
  const {
    rows: [player],
  } = await publicPlayerDirectoryModel(slug, { osuId: identity.osuId });
  if (!player)
    throw new DeveloperApiError(
      404,
      "NOT_FOUND",
      "Published player not found.",
    );
  let snapshot = null;
  let bws = null;
  if (player.source.kind === "database") {
    try {
      snapshot = await savedProfileModel(identity.osuId, mode);
    } catch (error) {
      if (
        !(error instanceof DeveloperApiError) ||
        error.code !== "PROFILE_SNAPSHOT_NOT_FOUND"
      )
        throw error;
    }
    if (snapshot && mode === "osu")
      bws = await profileBws(
        {
          profile: snapshot.profile,
          stale: snapshot.state === "stale",
          notice: null,
        },
        slug,
      );
  }
  return publicPlayerProfileSchema.parse({
    player,
    requestedMode: mode,
    snapshot,
    bws,
  });
}
