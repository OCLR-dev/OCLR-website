import { prepareArtwork, saveArtwork } from "./edition-artwork";
import { readCopyPreview, saveCopiedRounds } from "./season-copy-server";
import { applyRegistrationSettings } from "./registration-template";
import { selectedOptions } from "./season-copy";
import { assertPlayoffTemplateChange } from "./playoff-operations";
import { prepareNextMatchNotices } from "./discord-next-match-queue";
import { db } from "@/db";
import {
  draftSessions,
  editionEvents,
  editionRevisions,
  editionState,
  registrations,
  memberships,
  teams,
  tournamentStages,
} from "@/db/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { z } from "zod";
import { correctS2PoolArchive } from "./archive-pool-correction-model";
import { archiveEditionStates } from "./archive-relations";
import { syncArchiveRelations } from "./archive-relation-writes";
import { confirmArchiveStaffIdentity } from "./archive-staff-identity-model";
import { privacyReady } from "./auth/config";
import type { User } from "./auth/sessions";
import { assertCapability } from "./auth/staff";
import { draftSetupProtection } from "./draft-setup";
import { refreshDraftSnapshot } from "./draft-snapshot";
import {
  canEndRegistration,
  editionSchema,
  registrationBlockers,
  suggestEditionSlug,
  type Edition,
} from "./editions";
import {
  addArchiveSubstitute,
  approveArchiveMatches,
  confirmS1TierFourRoster,
  exchangeArchivePlayers,
  resolveArchiveIdentity,
} from "./historical-archive";
import { HttpError } from "./http-error";
import { storedEdition, tournamentForAdmin } from "./tournament-reads";
import {
  changeTournamentWrite,
  createTournamentWrite,
} from "./tournament-write-contracts";

function invalid(parsed: { success: boolean; error?: z.ZodError }) {
  if (!parsed.success)
    throw new HttpError(
      400,
      parsed.error?.issues[0]
        ? `${parsed.error.issues[0].path.join(".")}: ${parsed.error.issues[0].message}`
        : "Check the tournament settings.",
    );
}
export async function createTournament(actor: User, input: unknown) {
  await assertCapability(actor, "configure_tournament");
  const parsed = createTournamentWrite.request.safeParse(input);
  invalid(parsed);
  if (!parsed.success) throw new HttpError(400, "Invalid tournament.");
  const {
    slug: requestedSlug,
    confirmed: _confirmed,
    copy,
    ...fields
  } = parsed.data;
  const slug =
    requestedSlug ??
    (suggestEditionSlug(fields.name) || `oclr-${randomUUID().slice(0, 8)}`);
  void _confirmed;
  if (copy && (!requestedSlug || !fields.season))
    throw new HttpError(400, "Enter a new season and permanent slug.");
  const blank = editionSchema.parse({
    slug,
    ...fields,
    published: false,
    status: "upcoming",
    coachesEnabled: false,
    rules: null,
    eligibility: null,
    registration: null,
    schedule: [],
  });

  try {
    await db().transaction(async (tx) => {
      await assertCapability(actor, "configure_tournament", undefined, tx);
      const preview = copy && (await readCopyPreview(tx, actor, copy.source));
      if (
        copy &&
        (copy.revision !== preview?.revision || copy.digest !== preview.digest)
      )
        throw new HttpError(
          409,
          "Source settings changed. Reload the preview.",
        );
      const chosen =
        preview && copy
          ? selectedOptions(preview.options, copy.sections)
          : undefined;
      const draftPreset = copy?.sections.includes("draft")
        ? preview?.advanced.draftPreset
        : undefined;
      if (
        copy?.sections.includes("draft") &&
        (!draftPreset ||
          (chosen?.fields.rosterCapacity != null &&
            draftPreset.rounds >= chosen.fields.rosterCapacity))
      )
        throw new HttpError(
          409,
          "Check the draft order and roster capacity before copying.",
        );
      const { slug: _slug, ...configuration } = editionSchema.parse({
        ...blank,
        ...chosen?.fields,
        ...(copy?.sections.includes("pickem") &&
          preview && { pickemPreset: preview.advanced.pickem }),
        ...(copy?.sections.includes("awardWeeks") &&
          preview?.advanced.awards.awardWeekTemplate && {
            awardWeekTemplate: preview.advanced.awards.awardWeekTemplate,
          }),
        ...(draftPreset && { draftPreset }),
      });
      void _slug;
      await tx
        .insert(editionState)
        .values({ slug, configuration, ...chosen?.fm });
      await tx
        .insert(editionRevisions)
        .values({ editionSlug: slug, version: 0, configuration });
      if (preview && copy)
        await saveCopiedRounds(
          tx,
          actor,
          slug,
          preview.advanced,
          copy.sections,
        );
      await tx.insert(editionEvents).values({
        editionSlug: slug,
        actorId: actor.osuId,
        kind: "tournament_create",
        detail: {
          entity: { type: "tournament", id: slug },
          ...(copy && { copy }),
          before: null,
          after: { configuration, revision: 0 },
        },
      });
    });
  } catch (error) {
    if ((error as { cause?: { code?: string } }).cause?.code === "23505")
      throw new HttpError(409, "That tournament slug already exists.");
    throw error;
  }
  return tournamentForAdmin(actor, slug);
}
export async function tournamentCommand(
  actor: User,
  slug: string,
  input: unknown,
) {
  await assertCapability(actor, "configure_tournament", slug);
  const parsed = changeTournamentWrite.request.safeParse(input);
  invalid(parsed);
  if (!parsed.success) throw new HttpError(400, "Invalid settings.");
  const c = parsed.data;
  const images =
    c.action === "general" ? await prepareArtwork(c.artworkUploads) : {};
  if (c.action === "resolve-archive-staff") {
    const { lookupArchiveStaffIdentity } =
      await import("./archive-staff-identity");
    const candidate = await lookupArchiveStaffIdentity(actor, slug, {
      staffIndex: c.staffIndex,
      username: c.username,
      expectedRevision: c.expectedRevision,
    });
    if (candidate.osuId !== c.osuId)
      throw new HttpError(
        409,
        "The verified osu! ID changed. Look up the username again.",
      );
  }
  await db().transaction(async (tx) => {
    await tx
      .select({ slug: editionState.slug })
      .from(editionState)
      .where(eq(editionState.slug, slug))
      .for("update");
    const [state] = await archiveEditionStates(tx, false, slug);
    const current = state && storedEdition(state);
    if (!current) throw new HttpError(404, "Tournament not found.");
    await assertCapability(actor, "configure_tournament", slug, tx);
    if (current.revision !== c.expectedRevision)
      throw new HttpError(
        409,
        "Tournament settings changed. Refresh before saving your changes.",
      );
    // Draft locks protect roster/pick structure, not versioned tournament content.
    // Existing applications keep their original revision and acknowledgments.
    const e = current.edition;
    const beforeFmPolicy = {
      fmMode: state.fmMode,
      fmRestrictions: state.fmRestrictions,
    };
    const fmPolicy =
      c.action === "general" ? (c.fmPolicy ?? beforeFmPolicy) : beforeFmPolicy;
    const fmSettingsChanged = !isDeepStrictEqual(beforeFmPolicy, fmPolicy);
    let next: Edition = e;
    let registrationPausedAt = state.registrationPausedAt;
    if (c.action === "resolve-archive-staff") {
      if (!e.archive || e.status !== "completed" || e.registration)
        throw new HttpError(
          409,
          "Select a completed historical archive without registration.",
        );
      try {
        next = {
          ...e,
          archive: confirmArchiveStaffIdentity(e.archive, {
            staffIndex: c.staffIndex,
            username: c.username,
            osuId: c.osuId,
            expectedRevision: c.expectedRevision,
            source: c.source,
            identityConfirmed: c.identityConfirmed,
          }),
        };
      } catch {
        throw new HttpError(
          409,
          "Select an unresolved historical staff member without conflicting identity evidence.",
        );
      }
    }
    if (c.action === "append-archive-mp") {
      if (!e.archive || e.status !== "completed" || e.registration)
        throw new HttpError(
          409,
          "Select a completed historical archive without registration.",
        );
      await assertCapability(actor, "approve_results", slug, tx);
      const { appendArchiveMp } = await import("./archive-statistics");
      next = {
        ...e,
        archive: await appendArchiveMp(tx, e.archive, c.fixtureId, c.match),
      };
    }
    if (c.action === "add-archive-substitute") {
      if (!e.archive || e.status !== "completed" || e.registration)
        throw new HttpError(
          409,
          "Select a completed historical archive without registration.",
        );
      await assertCapability(actor, "approve_results", slug, tx);
      try {
        next = {
          ...e,
          archive: addArchiveSubstitute(e.archive, {
            osuId: c.osuId,
            username: c.username,
            teamId: c.teamId,
            source: c.source,
            confirmationSource: c.confirmationSource,
          }),
        };
      } catch {
        throw new HttpError(
          409,
          "Select an unused substitute identity and a recorded team in a final-Tier archive.",
        );
      }
      // The edition row is already locked, as for every statistics command.
      const { preserveStatisticsForRosterAddition } =
        await import("./archive-statistics");
      await preserveStatisticsForRosterAddition(
        tx,
        actor,
        e.archive,
        next.archive!,
      );
    }
    if (c.action === "exchange-archive-players") {
      if (!e.archive || e.status !== "completed" || e.registration)
        throw new HttpError(
          409,
          "Select a completed historical archive without registration.",
        );
      await assertCapability(actor, "approve_results", slug, tx);
      const {
        firstOsuId,
        firstTeamId,
        secondOsuId,
        secondTeamId,
        confirmationSource,
      } = c;
      const confirmation = {
        firstOsuId,
        firstTeamId,
        secondOsuId,
        secondTeamId,
        confirmationSource,
      };
      try {
        next = {
          ...e,
          archive: exchangeArchivePlayers(e.archive, confirmation),
        };
      } catch {
        throw new HttpError(
          409,
          "Select two recorded players from different teams in a final-Tier archive. Refresh if their teams changed.",
        );
      }
      const { preserveStatisticsForRosterExchange } =
        await import("./archive-statistics");
      await preserveStatisticsForRosterExchange(
        tx,
        actor,
        e.archive,
        next.archive!,
        confirmation,
      );
    }
    if (c.action === "confirm-s1-tier-four-roster") {
      if (!e.archive || e.status !== "completed" || e.registration)
        throw new HttpError(
          409,
          "Select a completed historical archive without registration.",
        );
      try {
        next = { ...e, archive: confirmS1TierFourRoster(e.archive) };
      } catch {
        throw new HttpError(409, "Archive changed. Reload before retrying.");
      }
      const { preserveStatisticsForS1TierFourRoster } =
        await import("./archive-statistics");
      await preserveStatisticsForS1TierFourRoster(
        tx,
        actor,
        e.archive,
        next.archive!,
      );
    }
    if (c.action === "resolve-archive-identity") {
      if (!e.archive || e.status !== "completed" || e.registration)
        throw new HttpError(
          409,
          "Select a completed historical archive without registration.",
        );
      try {
        next = {
          ...e,
          archive: resolveArchiveIdentity(e.archive, c),
        };
      } catch {
        throw new HttpError(
          409,
          "Select an unresolved archive identity and an unused osu! ID.",
        );
      }
      const { preserveStatisticsForIdentityResolution } =
        await import("./archive-statistics");
      await preserveStatisticsForIdentityResolution(
        tx,
        actor,
        e.archive,
        next.archive!,
        c,
      );
    }
    if (c.action === "approve-archive-matches") {
      if (!e.archive || e.status !== "completed" || e.registration)
        throw new HttpError(
          409,
          "Select a completed historical archive without registration.",
        );
      try {
        next = {
          ...e,
          archive: approveArchiveMatches(e.archive, c.matchIds, {
            approvedOn: new Date().toISOString().slice(0, 10),
            source: "Admin approval",
          }),
        };
      } catch {
        throw new HttpError(
          409,
          "Only pending saved match reviews with a score can be approved.",
        );
      }
    }
    if (c.action === "archive") {
      if (e.published || e.status !== "completed" || e.registration)
        throw new HttpError(
          409,
          "Import archives into an unpublished, completed tournament without registration.",
        );
      // Serialize with live setup writers. Never disguise operational history as an archive.
      for (const table of [
        registrations,
        teams,
        draftSessions,
        tournamentStages,
      ]) {
        const rows = await tx
          .select({ slug: table.editionSlug })
          .from(table)
          .where(eq(table.editionSlug, slug))
          .limit(1);
        if (rows.length)
          throw new HttpError(
            409,
            "This tournament already has live competition data. Use a separate historical edition.",
          );
      }
      next = { ...e, archive: correctS2PoolArchive(c.archive) };
    }
    if (c.action === "end-registration") {
      const now = new Date();
      if (!e.registration || !canEndRegistration(e, now))
        throw new HttpError(
          409,
          "Only a started registration window that has not ended can be closed now.",
        );
      next = {
        ...e,
        registration: { ...e.registration, closesAt: now.toISOString() },
      };
    }
    if (c.action === "enrollment") {
      if (!c.paused) {
        const blockers = registrationBlockers(e, privacyReady());
        if (blockers.length || !e.registration)
          throw new HttpError(
            409,
            blockers.join(" ") || "Configure registration dates first.",
          );
      }
      registrationPausedAt = c.paused
        ? (state.registrationPausedAt ?? new Date())
        : null;
    }
    const revisions =
      c.action === "rules"
        ? await tx
            .select({
              rules: sql<
                Edition["rules"]
              >`${editionRevisions.configuration}->'rules'`,
            })
            .from(editionRevisions)
            .where(eq(editionRevisions.editionSlug, slug))
        : [];
    if (
      c.action === "general" &&
      c.rosterCapacity !== undefined &&
      c.rosterCapacity !== e.rosterCapacity
    ) {
      if ((await draftSetupProtection(tx, slug)).locked)
        throw new HttpError(409, "Roster capacity is locked for the draft.");
      const active = await tx
        .select()
        .from(teams)
        .where(and(eq(teams.editionSlug, slug), isNull(teams.archivedAt)));
      for (const team of active) {
        const roster = await tx
          .select()
          .from(memberships)
          .where(
            and(eq(memberships.teamId, team.id), isNull(memberships.leftAt)),
          );
        if (
          team.finalizedAt ||
          (c.rosterCapacity !== null && roster.length > c.rosterCapacity)
        )
          throw new HttpError(
            409,
            "Capacity cannot be smaller than the current roster or changed for finalized teams.",
          );
      }
      await tx
        .update(teams)
        .set({ capacity: c.rosterCapacity })
        .where(and(eq(teams.editionSlug, slug), isNull(teams.archivedAt)));
      await tx
        .update(editionState)
        .set({ setupVersion: state.setupVersion + 1 })
        .where(eq(editionState.slug, slug));
      await refreshDraftSnapshot(tx, slug);
    }
    if (c.action === "general")
      next = {
        ...e,
        ...(c.community !== undefined && { community: c.community }),
        ...(c.timeline !== undefined && { timeline: c.timeline }),
        ...(c.seasonSettings && {
          seasonSettings: { ...e.seasonSettings, ...c.seasonSettings },
        }),
        ...(c.streamerRooms && { streamerRooms: c.streamerRooms }),
        name: c.name,
        season: c.season,
        summary: c.summary,
        status: c.status,
        ...(c.rosterCapacity !== undefined
          ? { rosterCapacity: c.rosterCapacity }
          : {}),
        ...(c.coachesEnabled !== undefined
          ? { coachesEnabled: c.coachesEnabled }
          : {}),
        ...(c.ezScoreMultiplier !== undefined
          ? { ezScoreMultiplier: c.ezScoreMultiplier }
          : {}),
        timeZone: c.timeZone,
        branding: await saveArtwork(tx, e, c.branding, images),
        ...(c.defaultAppearance !== undefined
          ? { defaultAppearance: c.defaultAppearance }
          : {}),
        registration:
          e.registration && c.status === "completed"
            ? { ...e.registration, enabled: false }
            : e.registration,
      };
    if (c.action === "general") await assertPlayoffTemplateChange(tx, e, next);
    if (c.action === "rules") {
      if (
        c.rules &&
        revisions.some(
          (r) =>
            r.rules?.version === c.rules?.version &&
            !isDeepStrictEqual(r.rules, c.rules),
        )
      ) {
        throw new HttpError(
          409,
          "Use a new rules version when changing previously saved rules. Historical acknowledgments are preserved.",
        );
      }
      next = {
        ...e,
        rules: c.rules,
        eligibility: c.eligibility,
        automaticEligibility: c.automaticEligibility ?? null,
        rankGraceRange:
          c.rankGraceRange === undefined ? e.rankGraceRange : c.rankGraceRange,
      };
    }
    if (c.action === "registration") {
      if (c.registration?.enabled) {
        const blockers = registrationBlockers(e, privacyReady());
        if (blockers.length) throw new HttpError(409, blockers.join(" "));
      }
      next = applyRegistrationSettings(
        e,
        c.registration,
        c.confirmPublicIntroduction,
      );
    }
    if (c.action === "schedule") next = { ...e, schedule: c.schedule };
    if (c.action === "publication")
      next = {
        ...e,
        published: c.published,
        registration:
          e.registration && (!c.published || !e.published)
            ? { ...e.registration, enabled: false }
            : e.registration,
      };
    const validated = editionSchema.safeParse(next);
    invalid(validated);
    if (!validated.success)
      throw new HttpError(400, "Check the tournament settings.");
    next = validated.data;
    const { slug: _slug, ...configuration } = next;
    void _slug;
    if (
      isDeepStrictEqual(next, e) &&
      !fmSettingsChanged &&
      Boolean(registrationPausedAt) === Boolean(state.registrationPausedAt)
    )
      return;
    const queueNextMatches =
      !e.published &&
      next.published &&
      !next.archive &&
      next.status !== "completed"
        ? await prepareNextMatchNotices(tx, slug)
        : undefined;
    const revision = current.revision + 1;
    await tx
      .insert(editionRevisions)
      .values({ editionSlug: slug, version: revision, configuration });
    await tx
      .update(editionState)
      .set({
        configuration,
        configurationVersion: revision,
        configurationUpdatedAt: new Date(),
        registrationPausedAt,
        ...fmPolicy,
      })
      .where(eq(editionState.slug, slug));
    await tx.insert(editionEvents).values({
      editionSlug: slug,
      actorId: actor.osuId,
      kind: `tournament_${c.action}`,
      detail: {
        entity: { type: "tournament", id: slug },
        ...(c.action === "append-archive-mp"
          ? {
              fixtureId: c.fixtureId,
              mpUrl: next
                .archive!.matches.find((m) => m.id === c.fixtureId)!
                .mpUrls.at(-1),
            }
          : {}),
        ...(c.action === "resolve-archive-staff"
          ? {
              identityConfirmation: {
                staffIndex: c.staffIndex,
                historicalName: e.archive!.staff[c.staffIndex].username,
                currentUsername: c.username,
                osuId: c.osuId,
                source: c.source,
              },
            }
          : {}),
        before: {
          configuration: state.configuration,
          revision: current.revision,
          registrationPaused: Boolean(state.registrationPausedAt),
          ...(fmSettingsChanged ? { fmPolicy: beforeFmPolicy } : {}),
        },
        after: {
          configuration,
          revision,
          registrationPaused: Boolean(registrationPausedAt),
          ...(fmSettingsChanged ? { fmPolicy } : {}),
        },
      },
    });
    await syncArchiveRelations(
      tx,
      slug,
      false,
      configuration.archive ?? undefined,
    );
    await queueNextMatches?.();
  });
  return tournamentForAdmin(actor, slug);
}
