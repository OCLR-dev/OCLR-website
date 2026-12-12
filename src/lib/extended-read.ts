import { z } from "zod";
import { HttpError } from "./http-error";
import type { DeveloperReadPrincipal } from "./developer-api";
const slugSchema = z
  .string()
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const idSchema = z.uuid();
/** Only registered resources can reach their existing, independently authorized read service. */
export async function extendedRead(
  id: string,
  params: Record<string, string>,
  query: URLSearchParams,
  principal: DeveloperReadPrincipal | null,
): Promise<unknown> {
  const slug = params.edition ? slugSchema.parse(params.edition) : "";
  const target = params.id ? idSchema.parse(params.id) : "";
  const playerId = params.osuId
    ? z.coerce
        .number()
        .int()
        .positive()
        .max(Number.MAX_SAFE_INTEGER)
        .parse(params.osuId)
    : 0;
  const actor = principal?.subject;
  const filters = Object.fromEntries(query);
  switch (id) {
    case "playerLeaderboard":
      return (await import("./player-leaderboard")).databasePlayerLeaderboard();
    case "teamLeaderboard":
      return (await import("./saved-rankings")).databaseTeamLeaderboard();
    case "careerLeaderboard":
      return (await import("./saved-rankings")).databaseCareerLeaderboard();
    case "beatmapLeaderboard":
      return (await import("./saved-rankings")).databaseBeatmapLeaderboard();
    case "playerDominanceGraph":
      return (await import("./player-dominance")).databasePlayerDominanceGraph(
        slugSchema.optional().parse(query.get("edition") ?? undefined),
      );
    case "publicPlayerMra":
      return (await import("./player-leaderboard")).databasePublicPlayerMra(
        playerId,
      );
    case "nextStreamingRead":
      return (await import("./streaming-read")).nextStreamingRead(
        actor!,
        slug,
        filters,
      );
    case "publicContributors":
      return (await import("./contributors")).publicContributors();
    case "contributorsForAdmin":
      return (await import("./contributors")).contributorsForAdmin(actor!);
    case "publicPlayerParticipation":
      return (await import("./players")).publicPlayer(
        playerId,
        query.get("edition") || undefined,
      );
    case "publicStaff":
      return (await import("./public-staff")).publicStaff();
    case "publicCompetition":
      return (await import("./public-competition")).publicCompetition(slug);
    case "publicBracket":
      return (await import("./brackets")).publicBracket(slug);
    case "publicMappools":
      return (await import("./mappool-reads")).publicMappools(
        slug,
        query.get("poolId") ?? undefined,
      );
    case "publishedTeams":
      return (await import("./team-reads")).publishedTeams(slug);
    case "publicCaptains":
      return (await import("./captain-reads")).publicCaptains(slug);
    case "publicDraft":
      return (await import("./draft-reads")).publicDraft(slug);
    case "publicBroadcastDraft":
      return (await import("./broadcast")).publicBroadcastDraft(slug);
    case "publicSeasonSeries":
      return (await import("./ratings")).publicSeasonSeries(
        slug,
        filters.statistics === "1",
      );
    case "publicRoundRatings":
      return (await import("./ratings")).publicRoundRatings(slug);
    case "publicAwards":
      return (await import("./award-reads")).publicAwards(slug);
    case "publicArchiveStatistics":
      return (
        await import("./archive-statistics-reads")
      ).publicArchiveStatistics(slug, query.get("fixtureId") ?? undefined);
    case "publicFixture":
      return (await import("./public-competition")).publicFixture(slug, target);
    case "publicMatchRating":
      return (await import("./ratings")).publicMatchRating(slug, target);
    case "publicPlayerMessages":
      return (await import("./player-messages")).publicPlayerMessages(
        slug,
        playerId,
      );
    case "publicLiruGalleryMessages":
      return (
        await import("./liru-gallery-messages")
      ).publicLiruGalleryMessages();
    case "tournamentForAdmin":
      return (await import("./tournament-reads")).tournamentForAdmin(
        actor!,
        slug,
      );
    case "captainSetup":
      return (await import("./captain-reads")).captainSetup(actor!, slug);
    case "staffTeams":
      return (await import("./team-reads")).staffTeams(actor!, slug);
    case "staffDraft":
      return (await import("./draft-reads")).staffDraft(actor!, slug);
    case "selectionWorkspace":
      return (await import("./mappool-workbench-reads")).selectionWorkspace(
        actor!,
        slug,
      );
    case "candidateHistory":
      return (await import("./mappool-history")).candidateHistory(
        actor!,
        slug,
        target,
      );
    case "candidateComments":
      return (await import("./mappool-workbench-reads")).candidateComments(
        actor!,
        slug,
        target,
      );
    case "mappoolWorkspace":
      return (await import("./mappool-reads")).mappoolWorkspace(actor!, slug);
    case "staffFixtures":
      return (await import("./fixture-reads")).staffFixtures(actor!, slug);
    case "awardWorkspace":
      return (await import("./award-reads")).awardWorkspace(actor!, slug);
    case "statisticsWorkspace":
      return (await import("./archive-statistics-reads")).statisticsWorkspace(
        actor!,
        slug,
        query.get("fixtureId") ?? "",
      );
    case "streamingWorkspace":
      return (await import("./streaming-workspace")).streamingWorkspace(
        actor!,
        slug,
        Object.fromEntries([...query].filter(([key]) => key !== "fixtureId")),
        query.get("fixtureId") ?? undefined,
      );
    case "matchRatingWorkspace":
      return (await import("./ratings")).matchRatingWorkspace(
        actor!,
        slug,
        target,
      );
    case "refereeWorkspace":
      return (await import("./referee-workspace")).refereeWorkspace(
        actor!,
        slug,
        target,
      );
    case "refereeReconciliation":
      return (await import("./referee-reconciliation")).refereeReconciliation(
        actor!,
        slug,
        target,
      );
    case "matchReview":
      return (await import("./result-review")).matchReview(
        actor!,
        slug,
        target,
      );
    case "replayList":
      return (await import("./mappool-replays")).replayList(
        actor!,
        slug,
        target,
      );
    case "tournamentList":
      return (await import("./tournament-reads")).tournamentList(actor!);
    case "listStaffRoles":
      return (await import("./staff-roles")).listStaffRoles(actor!);
    case "siteSettingsForAdmin":
      return (await import("./site-settings")).siteSettingsForAdmin(actor!);
    case "listApplications":
      return (await import("./staff-registration-reads")).listApplications(
        actor!,
        filters,
      );
    case "applicationDetails":
      return (await import("./staff-registration-reads")).applicationDetails(
        actor!,
        target,
      );
    case "auditLog":
      return (await import("./audit")).auditLog(actor!, filters);
    case "staffAccess":
      return (await import("./auth/staff")).staffAccess(actor!);
    case "playerApplications":
      return (await import("./dashboard")).playerApplications(actor!.osuId);
    case "ownRegistrations":
      return (await import("./registration-reads")).ownRegistrations(
        actor!.osuId,
      );
    case "ownTeam":
      return (await import("./team-reads")).ownTeam(actor!.osuId, slug);
    case "captainAppointment":
      return (await import("./captain-reads")).captainAppointment(
        actor!.osuId,
        slug,
      );
    case "captainDraft":
      return (await import("./draft-reads")).captainDraft(actor!, slug);
    case "publicEnrollment":
      return (await import("./frontend-read-models")).publicConfigurationModel(
        slug,
      );
    case "privateSavedTournament":
      return (await import("./frontend-read-models")).privateSavedTournament(
        slug,
      );
    case "publicNewsModel":
      return (await import("./frontend-read-models")).publicNewsModel(
        query.get("locale") ?? "en",
      );
    case "captainIdentities":
      return (await import("./frontend-read-models")).captainIdentities(
        actor!,
        slug,
      );
    case "publicEnrollmentState":
      return (await import("./frontend-read-models")).publicEnrollmentState(
        slug,
      );
    case "ownSavedProfile":
      return (await import("./frontend-read-models")).ownSavedProfile(
        actor!,
        z
          .enum(["osu", "taiko", "fruits", "mania"])
          .parse(query.get("mode") ?? "osu"),
      );
    case "ownEligibility":
      return (await import("./frontend-read-models")).ownEligibility(
        actor!,
        slug,
      );
    case "fixtureForReview":
      return (await import("./fixture-reads")).fixtureForReview(
        actor!,
        slug,
        target,
        undefined,
        true,
      );
    case "staffBws":
      return (await import("./bws")).staffBws(
        actor!,
        slug,
        target,
        query.get("mode"),
      );
    case "ownRegistrationForm":
      return (await import("./frontend-read-models")).ownRegistrationForm(
        actor!,
        slug,
      );
    default:
      throw new HttpError(404, "Read resource not found.");
  }
}
