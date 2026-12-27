import { seasonSettings } from "./season-settings";
import {
  applyPlayoffResult,
  requirePlayoffSources,
} from "./playoff-operations";
import { playoffFormat } from "./playoff-format";
import { prepareNextMatchNotices } from "./discord-next-match-queue";
import { db } from "@/db";
import {
  editionState,
  fixtures,
  mappoolEvents,
  mappools,
  matchImports,
  matchResults,
  pickemWindows,
  refereeAutoReviews,
  refereeEvents,
  refereeMpScores,
  users,
  resultAuditEvents,
  resultGameClaims,
  resultRevisions,
} from "@/db/schema";
import { and, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { isDeepStrictEqual } from "node:util";
import type { User } from "./auth/sessions";
import { assertCapability } from "./auth/staff";
import { notifyLiveSnapshot, scheduleLiveChannel } from "./live-snapshot";
import { scheduleRankingRefresh } from "./ranking-refresh";
import { scoringRulesSchema } from "./competition-model";
import { fixtureForReview, type FixtureReviewContext } from "./fixture-reads";
import { HttpError } from "./http-error";
import {
  queueDiscordResult,
  queueDiscordResultRepost,
} from "./discord-result-settings";
import { slotLabel } from "./mappool-model";
import {
  reviewedResultSchema,
  SYSTEM_RESULT_APPROVER,
  hasMatchClosureEvent,
  type GameDecision,
  type MatchBan,
  type MatchSource,
  type ReviewedResult,
  type SupplementalMatchScore,
} from "./match-model";
import { changeMatchResultWrite } from "./match-result-write-contracts";
import {
  validateScoreSupplements,
  validateGameScores,
  withDraftScores,
} from "./match-score-supplement";
import { previewMatch, previewNewMpReview } from "./match-scoring";
import { checkedStoredMatchSource, compareMatchSources } from "./match-source";
import {
  hasResultCommandReceipt,
  resultRequestHash,
} from "./result-command-receipts";
import {
  matchReview,
  readRefereeEvidence,
  type MatchReview,
} from "./result-review";
import { computeInitialAutoReview } from "./match-review-auto";
import { fetchMatchSource, parseMatchId } from "./osu-matches";
import { lockRefereeIrc } from "./referee-irc-transaction";
import { gameHash } from "./referee-mp-model";
import { savedRefereeLinks } from "./referee-reconciliation";
import { storeMatchImport } from "./result-import";
import { readScoreDraft } from "./result-score-draft";
import {
  approvedResultMpSource,
  withSupplementSlots,
} from "./result-mp-evidence";
import { previewRefereeResult } from "./referee-result";
import { readRefereeWorkspace } from "./referee-workspace";

const retiredReviewWarnings = new Set([
  "Verify the configured Free Mod restrictions against the recorded player mods.",
  "Verify the configured Force Mod restrictions against the recorded player mods.",
  "Home team is understrength under the explicitly configured rule.",
  "Away team is understrength under the explicitly configured rule.",
]);

function proposalContext(context: FixtureReviewContext) {
  return {
    schemaVersion: 1 as const,
    fixtureVersion: context.fixture.version,
    roundId: context.fixture.roundId,
    poolSnapshot: context.pool
      ? {
          poolId: context.pool.id,
          fmMode: context.pool.fmMode,
          fmRestrictions: context.pool.fmRestrictions,
          entries: context.pool.entries
            .map(({ beatmapId, category, position }) => ({
              beatmapId,
              category,
              position,
            }))
            .sort(
              (a, b) =>
                a.category.localeCompare(b.category) || a.position - b.position,
            ),
        }
      : null,
    poolVersion: context.pool?.version ?? null,
    teamIds: [context.fixture.homeTeamId, context.fixture.awayTeamId],
    rosterSnapshot: context.teams
      .map((t) => ({
        teamId: t.id,
        osuIds: t.members.map((m) => m.osuId).sort((a, b) => a - b),
      }))
      .sort((a, b) => a.teamId.localeCompare(b.teamId)),
  };
}

export function normalizeReviewedBans(
  bans: readonly MatchBan[] | undefined,
  context: Pick<FixtureReviewContext, "fixture" | "pool">,
  playedBeatmapIds?: ReadonlySet<number>,
): MatchBan[] | undefined {
  if (!bans?.length) return undefined;
  const teamIds = new Set([
    context.fixture.homeTeamId,
    context.fixture.awayTeamId,
  ]);
  const seen = new Set<number>();
  const normalized: MatchBan[] = [];
  for (const ban of bans) {
    if (!teamIds.has(ban.teamId))
      throw new HttpError(400, "Banned beatmaps must belong to a match team.");
    if (seen.has(ban.beatmapId))
      throw new HttpError(400, "Each beatmap can only be banned once.");
    if (playedBeatmapIds?.has(ban.beatmapId))
      throw new HttpError(
        400,
        "A beatmap counted as played cannot also be recorded as banned.",
      );
    const poolEntries = context.pool?.entries ?? [];
    const matchedEntry =
      poolEntries.find(
        (e) =>
          e.beatmapId === ban.beatmapId &&
          e.category.toUpperCase() === ban.category.toUpperCase(),
      ) ?? poolEntries.find((e) => e.beatmapId === ban.beatmapId);
    if (context.pool && !matchedEntry)
      throw new HttpError(
        400,
        "Banned beatmaps must belong to the fixture mappool.",
      );
    const category =
      matchedEntry?.category ?? ban.category.trim().toUpperCase();
    if (category.toUpperCase() === "TB")
      throw new HttpError(400, "Tiebreaker beatmaps cannot be banned.");
    seen.add(ban.beatmapId);
    normalized.push({
      teamId: ban.teamId,
      beatmapId: ban.beatmapId,
      category,
      ...(matchedEntry
        ? { slot: slotLabel(matchedEntry.category, matchedEntry.position) }
        : ban.slot
          ? { slot: ban.slot }
          : {}),
      order: normalized.length + 1,
    });
  }
  return normalized;
}

function proposalFrom(
  context: FixtureReviewContext,
  source: MatchSource,
  decisions: GameDecision[],
  publicNote: string,
  useRoundRules = false,
  bans?: readonly MatchBan[],
  newMpReview = false,
  draft?: { importId: string; scores: SupplementalMatchScore[] },
): ReviewedResult {
  const snapshot = proposalContext(context);
  if (draft) {
    const included = new Set(
      decisions.filter((d) => d.included).map((d) => d.gameId),
    );
    validateGameScores(
      source.games.filter((g) => included.has(g.id)),
      snapshot,
      draft.scores,
    );
    source = withDraftScores(source, draft.scores);
  }
  const exhibitionMp = context.round.stage === "exhibition" && !useRoundRules;
  const preview = newMpReview
    ? previewNewMpReview(source, context, decisions)
    : previewMatch(source, context, decisions, useRoundRules);
  if (!preview.canSubmit)
    throw new HttpError(
      400,
      preview.blockers[0] ?? "Resolve the game review before submitting.",
    );
  const includedGames = preview.games.filter((g) => g.decision?.included);
  const playedBeatmapIds = new Set<number>(
    includedGames.flatMap((g) =>
      g.game.beatmapId !== null ? [g.game.beatmapId] : [],
    ),
  );
  const normalizedBans = normalizeReviewedBans(bans, context, playedBeatmapIds);
  return reviewedResultSchema.parse({
    ...(!exhibitionMp && context.exDeclarations.some((p) => p.exMode)
      ? { exDeclarations: context.exDeclarations }
      : {}),
    ...snapshot,
    ...(draft
      ? {
          scoreSupplement: {
            baseRevision: null,
            sourceImportId: draft.importId,
            sourceFingerprint: source.fingerprint,
            scores: draft.scores,
          },
        }
      : {}),
    rulesSnapshot: exhibitionMp
      ? null
      : scoringRulesSchema.parse(context.round.scoringRules),
    sourceFingerprint: source.fingerprint,
    ...(normalizedBans ? { bans: normalizedBans } : {}),
    decisions,
    publicNote,
    games: includedGames.map((g) => ({
      ...(g.exMode ? { exMode: true } : {}),
      gameId: g.game.id,
      confidence: g.confidence,
      attribution: g.players.map(({ osuId, teamId, evidence }) => ({
        osuId,
        teamId,
        evidence,
      })),
      warnings: g.warnings,
      beatmapId: g.game.beatmapId,
      beatmap: g.game.beatmap,
      mods: g.game.mods,
      scoringType: g.game.scoringType,
      homeScore: g.homeScore!,
      awayScore: g.awayScore!,
      winnerTeamId: g.winnerTeamId,
      tied: g.tied,
    })),
    series: preview.series,
  });
}

async function proposalFromReferee(
  tx: Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0],
  actor: User,
  slug: string,
  context: FixtureReviewContext,
  revision: number,
  dependencyFingerprint: string,
  publicNote: string,
  overrideBans?: readonly MatchBan[],
): Promise<ReviewedResult> {
  const review = previewRefereeResult(
    await readRefereeWorkspace(tx, actor, slug, context.fixture.id),
  );
  if (
    review?.revision !== revision ||
    review.dependencyFingerprint !== dependencyFingerprint
  )
    throw new HttpError(
      409,
      "The referee record changed. Refresh and review it again.",
    );
  if (review.blocker) throw new HttpError(409, review.blocker);

  const playedBeatmapIds = new Set(review.games.map((g) => g.beatmapId));
  const rawBans =
    overrideBans !== undefined
      ? overrideBans
      : review.bans?.filter((b) => !playedBeatmapIds.has(b.beatmapId));
  const normalizedBans = normalizeReviewedBans(
    rawBans,
    context,
    playedBeatmapIds,
  );
  return reviewedResultSchema.parse({
    ...proposalContext(context),
    rulesSnapshot: scoringRulesSchema.parse(context.round.scoringRules),
    sourceFingerprint: dependencyFingerprint,
    referee: { revision, games: review.games },
    ...(normalizedBans ? { bans: normalizedBans } : {}),
    decisions: [],
    publicNote,
    games: [],
    series: review.series,
  });
}

async function supplementalScoreProposal(
  tx: Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0],
  context: FixtureReviewContext,
  baseRevision: number,
  newScore: SupplementalMatchScore,
  bans?: readonly MatchBan[],
) {
  const fixtureId = context.fixture.id;
  const [base] = await tx
    .select()
    .from(resultRevisions)
    .where(
      and(
        eq(resultRevisions.fixtureId, fixtureId),
        eq(resultRevisions.revision, baseRevision),
      ),
    );
  const parsed = reviewedResultSchema.safeParse(base?.proposal);
  const record = await approvedResultMpSource(tx, fixtureId, baseRevision);
  if (!record || !parsed.success || context.fixture.openExhibition)
    throw new HttpError(
      409,
      "A published match with saved multiplayer evidence is required.",
    );

  const previous = await withSupplementSlots(
    tx,
    fixtureId,
    baseRevision,
    parsed.data,
  );
  const source = checkedStoredMatchSource(record.source, record.fingerprint);
  if (
    (previous.scoreSupplement &&
      previous.scoreSupplement.sourceFingerprint !== source.fingerprint) ||
    (!previous.referee && previous.sourceFingerprint !== source.fingerprint) ||
    !isDeepStrictEqual(previous.teamIds, [
      context.fixture.homeTeamId,
      context.fixture.awayTeamId,
    ]) ||
    previous.roundId !== context.fixture.roundId
  )
    throw new HttpError(
      409,
      "The published result or its source changed. Refresh and review it again.",
    );

  const scores = [...(previous.scoreSupplement?.scores ?? []), newScore];
  validateScoreSupplements(source.games, previous, scores);
  const { bans: previousBans, ...previousProposal } = previous;
  const reviewedBans = bans ?? previousBans;
  const proposal = previous.referee
    ? {
        ...previousProposal,
        ...(reviewedBans?.length ? { bans: [...reviewedBans] } : {}),
      }
    : proposalFrom(
        context,
        withDraftScores(source, scores),
        previous.decisions,
        previous.publicNote,
        previous.rulesSnapshot !== null,
        reviewedBans,
      );
  return {
    importId: base.importId,
    proposal: reviewedResultSchema.parse({
      ...proposal,
      scoreSupplement: {
        baseRevision,
        sourceImportId: record.id,
        sourceFingerprint: record.fingerprint,
        scores,
      },
    }),
  };
}

async function reviewImport(
  tx: Pick<ReturnType<typeof db>, "select">,
  fixtureId: string,
  importId: string,
  latestImportId: string | null,
) {
  const [record] = await tx
    .select()
    .from(matchImports)
    .where(
      and(eq(matchImports.id, importId), eq(matchImports.fixtureId, fixtureId)),
    );
  if (!record) throw new HttpError(404, "Import not found for this fixture.");
  if (record.id !== latestImportId) {
    // A saved referee-room snapshot is not on the review pointer yet.
    // Adopt it only when it is still the newest import for this fixture.
    const [newest] = await tx
      .select({ id: matchImports.id })
      .from(matchImports)
      .where(eq(matchImports.fixtureId, fixtureId))
      .orderBy(desc(matchImports.createdAt), desc(matchImports.id))
      .limit(1);
    if (newest?.id !== record.id)
      throw new HttpError(
        409,
        "The upstream source changed. Review the latest import explicitly.",
      );
  }
  const source = checkedStoredMatchSource(record.source, record.fingerprint);

  return { record, source };
}

type ResultRequest = ReturnType<typeof changeMatchResultWrite.request.parse>;

// Resolve a saved room server-side. Never hold the fixture or IRC lock during
// a provider lookup. The transaction checks both snapshots again afterwards.
async function fetchAutoReview(
  review: MatchReview,
  command: Extract<ResultRequest, { action: "auto_approve" }>,
  trigger?: CompletionTrigger,
) {
  const { fixture, result, round } = review.context;
  if (review.draftScores?.length)
    throw new HttpError(
      409,
      "Review the draft scores in the MP review before submitting.",
    );
  if (
    fixture.version !== command.expectedFixtureVersion ||
    (result?.version ?? 0) !== command.expectedVersion ||
    result?.currentRevision ||
    result?.publishedRevision ||
    fixture.status === "cancelled" ||
    round.stage === "exhibition"
  )
    throw new HttpError(
      409,
      "Automatic review requires a current fixture with no previous result proposal.",
    );
  const record = review.refereeReview;
  if (!record || record.blocker)
    throw new HttpError(
      409,
      "Complete the referee record before automatic review.",
    );
  const matchId = command.match
    ? parseMatchId(command.match)
    : (review.refereeMpId ?? review.source?.match.id);
  if (!matchId)
    throw new HttpError(409, "Enter a match ID or use a saved referee room.");
  if (review.refereeMpId && review.refereeMpId !== matchId)
    throw new HttpError(
      409,
      "The match ID differs from the saved referee room.",
    );
  if (
    trigger &&
    (record.revision !== trigger.revision ||
      (review.refereeMpId ?? null) !== trigger.room ||
      (!trigger.room && review.source?.match.id !== matchId))
  )
    throw new HttpError(
      409,
      "The referee record changed. Refresh and review it again.",
    );
  const source = await fetchMatchSource(matchId);
  if (
    trigger &&
    (!source.complete ||
      source.currentGameId !== null ||
      (!source.match.endTime && !hasMatchClosureEvent(source)))
  )
    throw new PendingMatchHistory();
  // An early import can gain the remaining games and a closure event.
  // Never silently replace a finished game or a closed snapshot.
  const prior = review.source;
  const diff =
    trigger &&
    prior &&
    prior.match.id === matchId &&
    !prior.match.endTime &&
    !hasMatchClosureEvent(prior)
      ? compareMatchSources(prior, source)
      : null;
  const appended = diff && !diff.removed.length && !diff.changed.length;
  if (
    source.match.id !== matchId ||
    review.diff ||
    review.sourceError ||
    (prior && prior.fingerprint !== source.fingerprint && !appended)
  )
    throw new HttpError(
      409,
      "The upstream source changed. Review the latest import explicitly.",
    );
  return { source, room: review.refereeMpId ?? null, record };
}

async function submitAutoReview(
  tx: Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0],
  actor: User,
  slug: string,
  context: FixtureReviewContext,
  evidence: Awaited<ReturnType<typeof fetchAutoReview>>,
) {
  const fixtureId = context.fixture.id;
  const { source, record, room } = evidence;
  const { refereeMpId, refereeReview, workspace } = await readRefereeEvidence(
    tx,
    actor,
    slug,
    fixtureId,
  );
  if (
    refereeMpId !== room ||
    !isDeepStrictEqual(refereeReview, record) ||
    !workspace?.projection.complete ||
    workspace.readiness.length ||
    workspace.projection.activeSelections.some(
      (pick) => pick.attempts.length > 1,
    )
  )
    throw new HttpError(
      409,
      "Check the referee room, configuration and completed attempts before automatic review.",
    );

  const decisions = computeInitialAutoReview(source, context, false);
  if (
    !source.games.length ||
    Object.keys(decisions).length !== source.games.length
  )
    throw new HttpError(
      409,
      "The MP history is incomplete or a game needs manual review. Open the match to check the games.",
    );
  const proposal = proposalFrom(
    context,
    source,
    source.games.map(({ id }) => ({
      ...decisions[id],
      complianceConfirmed: true,
    })),
    "",
    false,
    record.bans,
    true,
  );
  if (
    !isDeepStrictEqual(proposal.series, record.series) ||
    proposal.games.length !== record.games.length ||
    proposal.games.some((game, index) => {
      const pick = record.games[index];
      return (
        game.beatmapId !== pick.beatmapId ||
        game.winnerTeamId !== pick.winnerTeamId ||
        !context.pool?.entries.some(
          (entry) =>
            entry.beatmapId === pick.beatmapId &&
            entry.category === pick.category,
        )
      );
    })
  )
    throw new HttpError(
      409,
      "The MP maps, game winners or series score differ from the referee record. Review the match manually.",
    );

  // An existing attempt link or live MP score identifies a specific game.
  // The same map and winner in a different game cannot replace that evidence.
  const { links } = await savedRefereeLinks(tx, fixtureId);
  const receipts = await tx
    .select()
    .from(refereeMpScores)
    .where(
      or(
        inArray(
          refereeMpScores.attemptId,
          record.games.map((pick) => pick.attemptId),
        ),
        inArray(
          refereeMpScores.gameId,
          source.games.map((game) => game.id),
        ),
      ),
    );
  const gamesByAttempt = new Map(
    record.games.map((pick, index) => [pick.attemptId, source.games[index]]),
  );
  for (const receipt of receipts) {
    const game = gamesByAttempt.get(receipt.attemptId);
    if (
      !game ||
      receipt.fixtureId !== fixtureId ||
      receipt.review ||
      receipt.matchId !== source.match.id ||
      receipt.gameId !== game.id ||
      receipt.gameHash !== gameHash(game)
    )
      throw new HttpError(
        409,
        "Check the referee room, configuration and completed attempts before automatic review.",
      );
  }
  for (const [index, pick] of record.games.entries()) {
    const game = source.games[index];
    const link = links.find((row) => row.attemptId === pick.attemptId);
    if (
      link?.importId &&
      (link.sessionRevision !== record.revision ||
        link.dependencyFingerprint !== record.dependencyFingerprint ||
        link.gameId !== game.id ||
        link.sourceFingerprint !== source.fingerprint)
    )
      throw new HttpError(
        409,
        "The upstream source changed. Review the latest import explicitly.",
      );
  }

  const importId = await storeMatchImport(tx, fixtureId, actor, source);
  await tx.insert(resultRevisions).values({
    fixtureId,
    revision: 1,
    importId,
    proposal,
    createdBy: actor.osuId,
  });
  const [submitted] = await tx
    .update(matchResults)
    .set({ latestImportId: importId, currentRevision: 1, state: "submitted" })
    .where(eq(matchResults.fixtureId, fixtureId))
    .returning();
  return submitted;
}

export class PendingMatchHistory extends Error {}

type CompletionTrigger = {
  eventId: string;
  attempts: number;
  revision: number;
  room: number | null;
};

// The worker can only consume a stored completion event. It accepts neither
// a user identity nor an arbitrary result command from a caller.
export async function approveQueuedRefereeResult(
  eventId: string,
  attempts: number,
) {
  const [saved] = await db()
    .select({
      job: refereeAutoReviews,
      revision: refereeEvents.ordinal,
      actor: { osuId: users.osuId, username: users.username },
      slug: fixtures.editionSlug,
    })
    .from(refereeAutoReviews)
    .innerJoin(
      refereeEvents,
      and(
        eq(refereeEvents.id, refereeAutoReviews.eventId),
        eq(refereeEvents.fixtureId, refereeAutoReviews.fixtureId),
      ),
    )
    .innerJoin(users, eq(users.osuId, refereeEvents.actorId))
    .innerJoin(fixtures, eq(fixtures.id, refereeAutoReviews.fixtureId))
    .where(
      and(
        eq(refereeAutoReviews.eventId, eventId),
        eq(refereeAutoReviews.attempts, attempts),
      ),
    );
  if (!saved) return;
  const { job, actor, slug, revision } = saved;
  await fixtureForReview(actor, slug, job.fixtureId);
  const publicChanged = await executeResultCommand(
    actor,
    slug,
    job.fixtureId,
    {
      action: "auto_approve",
      confirmed: true,
      progressionAcknowledged: true,
      requestKey: eventId,
      match: String(job.matchId),
      expectedVersion: job.resultVersion,
      expectedFixtureVersion: job.fixtureVersion,
    },
    { eventId, attempts, revision, room: job.fromBinding ? job.matchId : null },
  );
  // This worker runs outside a Next.js request. Notify readers only after
  // the transaction has committed, without calling request-scoped APIs.
  if (publicChanged) {
    await notifyLiveSnapshot(scheduleLiveChannel(slug));
    scheduleRankingRefresh(queueMicrotask);
  }
}

export async function resultCommand(
  actor: User,
  slug: string,
  fixtureId: string,
  input: unknown,
): Promise<{ review: MatchReview; publicChanged: boolean }> {
  await fixtureForReview(actor, slug, fixtureId);
  const parsed = changeMatchResultWrite.request.safeParse(input);
  if (!parsed.success)
    throw new HttpError(
      400,
      "Confirm a valid result operation, complete review and current versions.",
    );
  const publicChanged = await executeResultCommand(
    actor,
    slug,
    fixtureId,
    parsed.data,
  );
  return { review: await matchReview(actor, slug, fixtureId), publicChanged };
}

async function executeResultCommand(
  actor: User,
  slug: string,
  fixtureId: string,
  command: ResultRequest,
  trigger?: CompletionTrigger,
) {
  const automatic = trigger && command.action === "auto_approve";
  const approver = automatic ? SYSTEM_RESULT_APPROVER : actor.osuId;
  const capability =
    automatic ||
    command.action === "add_draft_score" ||
    command.action === "remove_draft_score" ||
    command.action === "submit" ||
    command.action === "submit_referee" ||
    command.action === "submit_score_supplement"
      ? "record_results"
      : command.action === "publish" ||
          command.action === "unpublish" ||
          command.action === "repost_discord"
        ? "publish_results"
        : "approve_results";
  await assertCapability(actor, capability, slug);
  const requiresPublishGrant =
    command.action === "fill_supplement_slot" ||
    command.action === "approve_publish" ||
    (command.action === "auto_approve" && !trigger);
  if (requiresPublishGrant)
    await assertCapability(actor, "publish_results", slug);
  const hash = resultRequestHash(command);
  let publicationChanged = [
    "approve_publish",
    "publish",
    "unpublish",
    "void",
  ].includes(command.action);
  let autoReview: Awaited<ReturnType<typeof fetchAutoReview>> | undefined;
  if (command.action === "auto_approve") {
    const review = await matchReview(actor, slug, fixtureId);
    if (
      !trigger &&
      (await hasResultCommandReceipt(
        db(),
        actor,
        fixtureId,
        command.requestKey,
        hash,
      ))
    )
      return false;
    autoReview = await fetchAutoReview(review, command, trigger);
  }
  let publishedMetadataChanged = false;
  try {
    await db().transaction(async (tx) => {
      let c = command;
      if (c.action === "auto_approve") await lockRefereeIrc(tx);
      const [lockedEdition] = await tx
        .select()
        .from(editionState)
        .where(eq(editionState.slug, slug))
        .for("update");
      const playoffs = seasonSettings({
        slug,
        seasonSettings: lockedEdition?.configuration?.seasonSettings,
      }).playoffs;
      await tx
        .select()
        .from(fixtures)
        .where(eq(fixtures.id, fixtureId))
        .for("update");
      const context = await fixtureForReview(actor, slug, fixtureId, tx);
      await assertCapability(actor, capability, slug, tx);
      if (requiresPublishGrant)
        await assertCapability(actor, "publish_results", slug, tx);
      if (trigger) {
        // Consume the exact lease in the approval transaction. A correction,
        // replacement job or lost lease invalidates a late provider response.
        const [claimed] = await tx
          .delete(refereeAutoReviews)
          .where(
            and(
              eq(refereeAutoReviews.fixtureId, fixtureId),
              eq(refereeAutoReviews.eventId, trigger.eventId),
              eq(refereeAutoReviews.attempts, trigger.attempts),
            ),
          )
          .returning();
        if (!claimed) return;
      } else if (
        await hasResultCommandReceipt(tx, actor, fixtureId, c.requestKey, hash)
      )
        return;
      if (
        [
          "submit",
          "submit_referee",
          "auto_approve",
          "approve",
          "approve_publish",
          "publish",
        ].includes(c.action)
      )
        await requirePlayoffSources(tx, slug, context.fixture, playoffs);
      let state = context.result;
      if (
        !state &&
        (c.action === "add_draft_score" ||
          c.action === "submit" ||
          c.action === "submit_referee" ||
          c.action === "auto_approve") &&
        c.expectedVersion === 0 &&
        context.fixture.version === c.expectedFixtureVersion
      ) {
        [state] = await tx
          .insert(matchResults)
          .values({ fixtureId })
          .returning();
      }
      if (
        !state ||
        state.version !== c.expectedVersion ||
        context.fixture.version !== c.expectedFixtureVersion
      )
        throw new HttpError(
          409,
          "Fixture or result changed. Refresh and review the authoritative state.",
        );
      const before = { ...state };
      let detail: Record<string, unknown> = {};
      const draftScores = await readScoreDraft(tx, fixtureId, state);
      if (
        draftScores.length &&
        (c.action === "auto_approve" ||
          c.action === "submit_referee" ||
          c.action === "update_bans" ||
          c.action === "void")
      )
        throw new HttpError(
          409,
          "Review the draft scores in the MP review before submitting.",
        );
      if (c.action === "auto_approve") {
        if (
          !autoReview ||
          state.state !== "draft" ||
          state.currentRevision ||
          state.publishedRevision
        )
          throw new HttpError(
            409,
            "Automatic review requires a current fixture with no previous result proposal.",
          );
        state = await submitAutoReview(tx, actor, slug, context, autoReview);
        detail = {
          automatic: true,
          ...(trigger && {
            refereeEventId: trigger.eventId,
            triggeredBy: actor.osuId,
          }),
          importId: state.latestImportId,
          externalMatchId: autoReview.source.match.id,
          refereeRevision: autoReview.record.revision,
          dependencyFingerprint: autoReview.record.dependencyFingerprint,
          refereeGames: autoReview.record.games,
        };
        // Decide under the fixture lock. A private fixture stays private.
        publicationChanged = Boolean(context.fixture.publishedAt);
        c = {
          ...c,
          action: publicationChanged ? "approve_publish" : "approve",
          revision: state.currentRevision,
        };
      }
      const queueNextMatches =
        (c.action === "publish" || c.action === "approve_publish") &&
        context.round?.stage === "knockout"
          ? await prepareNextMatchNotices(tx, slug)
          : undefined;
      if (c.action === "add_draft_score" || c.action === "remove_draft_score") {
        if (
          context.fixture.openExhibition ||
          context.fixture.status === "cancelled" ||
          state.state !== "draft" ||
          state.publishedRevision !== null ||
          (state.latestImportId && state.latestImportId !== c.importId)
        )
          throw new HttpError(
            409,
            "Refresh the current MP draft before supplementing a score.",
          );
        const { source } = await reviewImport(
          tx,
          fixtureId,
          c.importId,
          state.latestImportId,
        );
        const target = c.action === "add_draft_score" ? c.score : c;
        const next =
          c.action === "add_draft_score"
            ? [...draftScores, c.score]
            : draftScores.filter(
                (s) => s.gameId !== target.gameId || s.osuId !== target.osuId,
              );
        if (next.length === draftScores.length || next.length > 3000)
          throw new HttpError(
            409,
            "Refresh the current MP draft before supplementing a score.",
          );
        if (c.action === "add_draft_score")
          validateGameScores(source.games, proposalContext(context), next);
        await tx
          .update(matchResults)
          .set({ latestImportId: c.importId, version: state.version + 1 })
          .where(eq(matchResults.fixtureId, fixtureId));
        detail = {
          importId: c.importId,
          gameId: target.gameId,
          osuId: target.osuId,
          draftScores: next,
        };
      } else if (
        c.action === "submit" ||
        c.action === "submit_referee" ||
        c.action === "submit_score_supplement"
      ) {
        let importId: string | null = null;
        let adoptImportId: string | null = null;
        let proposal: ReviewedResult;
        if (c.action === "submit_score_supplement") {
          if (
            !context.fixture.publishedAt ||
            context.fixture.status === "cancelled" ||
            state.publishedRevision !== c.publishedRevision ||
            (state.currentRevision !== state.publishedRevision &&
              state.state !== "draft")
          )
            throw new HttpError(
              409,
              "Resolve the active correction and refresh the published result before supplementing a score.",
            );
          ({ importId, proposal } = await supplementalScoreProposal(
            tx,
            context,
            c.publishedRevision,
            c.score,
          ));
        } else if (c.action === "submit_referee") {
          proposal = await proposalFromReferee(
            tx,
            actor,
            slug,
            context,
            c.refereeRevision,
            c.dependencyFingerprint,
            c.publicNote,
            c.bans,
          );
        } else {
          if (context.round.stage !== "exhibition" && c.rulesConfirmed !== true)
            throw new HttpError(
              400,
              "Confirm the approved scoring rules before submitting.",
            );
          if (draftScores.length && c.importId !== state.latestImportId)
            throw new HttpError(
              409,
              "The upstream source changed. Review the latest import explicitly.",
            );
          const { record, source } = await reviewImport(
            tx,
            fixtureId,
            c.importId,
            state.latestImportId,
          );
          if (state.latestImportId !== record.id) adoptImportId = record.id;
          const includedIds = new Set(
            c.decisions
              .filter((d) => d.included)
              .flatMap((d) => {
                const game = source.games.find((g) => g.id === d.gameId);
                return game?.beatmapId != null ? [game.beatmapId] : [];
              }),
          );
          const submittedBans =
            c.bans !== undefined
              ? c.bans
              : context.refereeBans?.filter(
                  (b) => !includedIds.has(b.beatmapId),
                );
          proposal = proposalFrom(
            context,
            source,
            c.decisions,
            c.publicNote,
            false,
            submittedBans,
            true,
            draftScores.length
              ? { importId: record.id, scores: draftScores }
              : undefined,
          );
          importId = record.id;
        }
        const revision = state.currentRevision + 1;
        await tx.insert(resultRevisions).values({
          fixtureId,
          revision,
          importId,
          proposal,
          createdBy: actor.osuId,
        });
        await tx
          .update(matchResults)
          .set({
            currentRevision: revision,
            state: "submitted",
            version: state.version + 1,
            ...(adoptImportId ? { latestImportId: adoptImportId } : {}),
          })
          .where(eq(matchResults.fixtureId, fixtureId));
        detail = {
          revision,
          importId,
          refereeRevision: proposal.referee?.revision ?? null,
          series: proposal.series,
          ...(c.action === "submit_score_supplement"
            ? {
                publishedRevision: c.publishedRevision,
                gameId: c.score.gameId,
                osuId: c.score.osuId,
              }
            : {}),
        };
      } else if (
        c.action === "approve" ||
        c.action === "publish" ||
        c.action === "approve_publish"
      ) {
        if (
          context.fixture.status === "cancelled" ||
          c.revision !== state.currentRevision ||
          state.state !== (c.action === "publish" ? "approved" : "submitted")
        )
          throw new HttpError(
            409,
            "Review the current submitted/approved revision before this action.",
          );
        const [revision] = await tx
          .select()
          .from(resultRevisions)
          .where(
            and(
              eq(resultRevisions.fixtureId, fixtureId),
              eq(resultRevisions.revision, c.revision),
            ),
          );
        const proposal = reviewedResultSchema.safeParse(revision?.proposal);
        if (
          !revision ||
          !proposal.success ||
          (proposal.data.referee
            ? revision.importId !== null
            : !revision.importId ||
              (proposal.data.scoreSupplement?.baseRevision == null &&
                revision.importId !== state.latestImportId))
        )
          throw new HttpError(
            409,
            "The proposal or source changed. Submit a fresh reviewed revision.",
          );
        const p = proposal.data;
        if (
          p.roundId !== context.fixture.roundId ||
          !isDeepStrictEqual(p.teamIds, [
            context.fixture.homeTeamId,
            context.fixture.awayTeamId,
          ]) ||
          (p.rulesSnapshot === null
            ? context.round.stage !== "exhibition"
            : !isDeepStrictEqual(p.rulesSnapshot, context.round.scoringRules))
        )
          throw new HttpError(
            409,
            "Fixture, mappool or scoring rules changed after review. Submit a fresh proposal.",
          );
        let reconstructed: ReviewedResult;
        if (p.scoreSupplement?.baseRevision != null) {
          const { baseRevision, scores } = p.scoreSupplement;
          if (
            baseRevision >= c.revision ||
            (state.publishedRevision !== null &&
              state.publishedRevision !== baseRevision)
          )
            throw new HttpError(
              409,
              "The published result changed. Submit a fresh supplemental score.",
            );
          const supplemented = await supplementalScoreProposal(
            tx,
            context,
            baseRevision,
            scores[scores.length - 1],
            p.bans ?? [],
          );
          if (supplemented.importId !== revision.importId)
            throw new HttpError(409, "The proposal's source changed.");
          reconstructed = supplemented.proposal;
        } else if (p.referee) {
          reconstructed = await proposalFromReferee(
            tx,
            actor,
            slug,
            context,
            p.referee.revision,
            p.sourceFingerprint,
            p.publicNote,
            p.bans ?? [],
          );
        } else {
          const [sourceRecord] = await tx
            .select()
            .from(matchImports)
            .where(
              and(
                eq(matchImports.id, revision.importId!),
                eq(matchImports.fixtureId, fixtureId),
              ),
            );
          if (!sourceRecord)
            throw new HttpError(409, "The proposal's source is missing.");
          const source = checkedStoredMatchSource(
            sourceRecord.source,
            sourceRecord.fingerprint,
          );
          reconstructed = proposalFrom(
            context,
            source,
            p.decisions,
            p.publicNote,
            p.rulesSnapshot !== null,
            p.bans,
            !!p.scoreSupplement,
            p.scoreSupplement
              ? { importId: sourceRecord.id, scores: p.scoreSupplement.scores }
              : undefined,
          );
        }
        if (
          !isDeepStrictEqual(
            {
              ...reconstructed,
              fixtureVersion: p.fixtureVersion,
              poolVersion: p.poolVersion,
            },
            {
              ...p,
              // Older proposals retain these notices in their saved evidence.
              games: p.games.map((game) =>
                game.warnings
                  ? {
                      ...game,
                      warnings: game.warnings.filter(
                        (warning) => !retiredReviewWarnings.has(warning),
                      ),
                    }
                  : game,
              ),
            },
          )
        )
          throw new HttpError(
            409,
            "The reviewed proposal no longer matches the verified source.",
          );
        if (
          playoffFormat(slug, playoffs) &&
          context.round?.stage === "knockout" &&
          (p.series.draw || !p.series.winnerTeamId)
        )
          throw new HttpError(
            409,
            "A playoff match needs a decisive published result.",
          );
        if (c.action !== "publish") {
          const [oldPublished] = state.publishedRevision
            ? await tx
                .select()
                .from(resultRevisions)
                .where(
                  and(
                    eq(resultRevisions.fixtureId, fixtureId),
                    eq(resultRevisions.revision, state.publishedRevision),
                  ),
                )
            : [];
          const old = reviewedResultSchema.safeParse(oldPublished?.proposal);
          const gameIds = [
            ...new Set([
              ...p.games.map((g) => g.gameId),
              ...(old.success ? old.data.games.map((g) => g.gameId) : []),
            ]),
          ];
          await tx
            .delete(resultGameClaims)
            .where(eq(resultGameClaims.fixtureId, fixtureId));
          if (gameIds.length)
            await tx.insert(resultGameClaims).values(
              gameIds.map((externalGameId) => ({
                fixtureId,
                editionSlug: slug,
                externalGameId,
              })),
            );
          await tx
            .update(resultRevisions)
            .set({ approvedAt: new Date(), approvedBy: approver })
            .where(
              and(
                eq(resultRevisions.fixtureId, fixtureId),
                eq(resultRevisions.revision, c.revision),
              ),
            );
          await tx
            .update(matchResults)
            .set({ state: "approved", version: state.version + 1 })
            .where(eq(matchResults.fixtureId, fixtureId));
          if (context.fixture.mappoolId) {
            const [pool] = await tx
              .select()
              .from(mappools)
              .where(eq(mappools.id, context.fixture.mappoolId))
              .for("update");
            if (pool && !pool.lockedAt) {
              const [locked] = await tx
                .update(mappools)
                .set({ lockedAt: new Date() })
                .where(eq(mappools.id, pool.id))
                .returning();
              await tx.insert(mappoolEvents).values({
                editionSlug: slug,
                poolId: pool.id,
                actorId: approver,
                action: "completed_fixture_lock",
                before: { pool },
                after: { pool: locked, fixtureId, revision: c.revision },
              });
            }
          }
        }
        if (c.action !== "approve") {
          if (
            (c.action === "publish" &&
              (!revision.approvedAt || !revision.approvedBy)) ||
            !context.fixture.publishedAt
          )
            throw new HttpError(
              409,
              "Publish the fixture and approve this revision before publishing its result.",
            );
          const publishedAt = new Date();
          await tx
            .update(matchResults)
            .set({
              publishedRevision: c.revision,
              publishedAt,
              version: state.version + 1,
            })
            .where(eq(matchResults.fixtureId, fixtureId));
          await tx
            .update(pickemWindows)
            .set({
              closesAt: publishedAt,
              version: sql`${pickemWindows.version} + 1`,
            })
            .where(
              and(
                eq(pickemWindows.fixtureId, fixtureId),
                isNull(pickemWindows.voidReason),
                gt(pickemWindows.closesAt, publishedAt),
              ),
            );
          await tx
            .delete(resultGameClaims)
            .where(eq(resultGameClaims.fixtureId, fixtureId));
          if (p.games.length)
            await tx.insert(resultGameClaims).values(
              p.games.map((g) => ({
                fixtureId,
                editionSlug: slug,
                externalGameId: g.gameId,
              })),
            );
        }
        detail = {
          ...detail,
          revision: c.revision,
          sourceFingerprint: p.sourceFingerprint,
          series: p.series,
        };
      } else if (c.action === "fill_supplement_slot") {
        if (
          !context.fixture.publishedAt ||
          context.fixture.status === "cancelled" ||
          state.state !== "approved" ||
          state.currentRevision !== c.revision ||
          state.publishedRevision !== c.revision ||
          !state.publishedAt
        )
          throw new HttpError(
            409,
            "Refresh the current published result before adding a lobby slot.",
          );
        const [revision] = await tx
          .select({ proposal: resultRevisions.proposal })
          .from(resultRevisions)
          .where(
            and(
              eq(resultRevisions.fixtureId, fixtureId),
              eq(resultRevisions.revision, c.revision),
            ),
          );
        const parsed = reviewedResultSchema.safeParse(revision?.proposal);
        const record = await approvedResultMpSource(tx, fixtureId, c.revision);
        if (
          !record ||
          !parsed.success ||
          parsed.data.scoreSupplement?.sourceImportId !== record.id ||
          parsed.data.scoreSupplement.sourceFingerprint !== record.fingerprint
        )
          throw new HttpError(409, "The proposal's source changed.");
        const source = checkedStoredMatchSource(
          record.source,
          record.fingerprint,
        );
        const proposal = await withSupplementSlots(
          tx,
          fixtureId,
          c.revision,
          parsed.data,
        );
        const scores = proposal.scoreSupplement!.scores;
        const { gameId, osuId, slot } = c;
        const target = scores.find(
          (s) => s.gameId === gameId && s.osuId === osuId,
        );
        if (!target || target.slot !== null)
          throw new HttpError(
            409,
            "Select a supplemental score with no recorded lobby slot.",
          );
        validateScoreSupplements(
          source.games,
          proposal,
          scores.map((s) => (s === target ? { ...s, slot } : s)),
        );
        await tx
          .update(matchResults)
          .set({ version: state.version + 1 })
          .where(eq(matchResults.fixtureId, fixtureId));
        detail = { revision: c.revision, gameId, osuId, slot };
        publishedMetadataChanged = true;
      } else if (c.action === "update_bans") {
        if (state.publishedRevision)
          await assertCapability(actor, "publish_results", slug, tx);
        const targetRevision = state.publishedRevision ?? state.currentRevision;
        if (
          context.fixture.status === "cancelled" ||
          !targetRevision ||
          c.revision !== targetRevision
        )
          throw new HttpError(
            409,
            "Review the current published or active result revision before updating bans.",
          );
        const [revision] = await tx
          .select()
          .from(resultRevisions)
          .where(
            and(
              eq(resultRevisions.fixtureId, fixtureId),
              eq(resultRevisions.revision, c.revision),
            ),
          );
        const parsedProposal = reviewedResultSchema.safeParse(
          revision?.proposal,
        );
        if (!revision || !parsedProposal.success)
          throw new HttpError(
            409,
            "The stored result revision cannot be updated. Submit a fresh reviewed revision.",
          );
        const playedBeatmapIds = new Set<number>(
          parsedProposal.data.referee
            ? parsedProposal.data.referee.games.map((g) => g.beatmapId)
            : parsedProposal.data.games.flatMap((g) =>
                g.beatmapId !== null ? [g.beatmapId] : [],
              ),
        );
        const normalizedBans = normalizeReviewedBans(
          c.bans,
          context,
          playedBeatmapIds,
        );
        const { bans: previousBans, ...restProposal } = parsedProposal.data;
        const updatedProposal = reviewedResultSchema.parse({
          ...restProposal,
          ...(normalizedBans ? { bans: normalizedBans } : {}),
        });
        await tx
          .update(resultRevisions)
          .set({ proposal: updatedProposal })
          .where(
            and(
              eq(resultRevisions.fixtureId, fixtureId),
              eq(resultRevisions.revision, c.revision),
            ),
          );
        await tx
          .update(matchResults)
          .set({ version: state.version + 1 })
          .where(eq(matchResults.fixtureId, fixtureId));
        publishedMetadataChanged = state.publishedRevision === c.revision;
        detail = {
          revision: c.revision,
          beforeBans: previousBans ?? [],
          afterBans: normalizedBans ?? [],
        };
      } else if (c.action === "reject") {
        if (state.state !== "submitted" || c.revision !== state.currentRevision)
          throw new HttpError(
            409,
            "Only the current submitted proposal can be rejected.",
          );
        await tx
          .update(matchResults)
          .set({ state: "draft", version: state.version + 1 })
          .where(eq(matchResults.fixtureId, fixtureId));
        detail = { revision: c.revision };
      } else if (c.action === "repost_discord") {
        if (
          !context.fixture.publishedAt ||
          !state.publishedRevision ||
          !state.publishedAt
        )
          throw new HttpError(409, "No result is currently published.");
        const destinationId = await queueDiscordResultRepost(
          tx,
          slug,
          fixtureId,
          state.version,
          state.publishedRevision,
        );
        detail = { revision: state.publishedRevision, destinationId };
      } else if (c.action === "unpublish") {
        if (!state.publishedRevision)
          throw new HttpError(409, "No result is currently published.");
        await tx
          .update(matchResults)
          .set({
            publishedRevision: null,
            publishedAt: null,
            version: state.version + 1,
          })
          .where(eq(matchResults.fixtureId, fixtureId));
      } else {
        if (!state.currentRevision)
          throw new HttpError(409, "No reviewed result exists to withdraw.");
        await tx
          .update(matchResults)
          .set({
            state: "draft",
            publishedRevision: null,
            publishedAt: null,
            version: state.version + 1,
          })
          .where(eq(matchResults.fixtureId, fixtureId));
        await tx
          .delete(resultGameClaims)
          .where(eq(resultGameClaims.fixtureId, fixtureId));
        detail = {
          withdrawnRevision: state.currentRevision,
          historyPreserved: true,
        };
      }
      const [after] = await tx
        .select()
        .from(matchResults)
        .where(eq(matchResults.fixtureId, fixtureId));
      // An explicit first proposal or Admin approval takes over from the worker.
      if (!trigger && !before.currentRevision && after.currentRevision)
        await tx
          .delete(refereeAutoReviews)
          .where(eq(refereeAutoReviews.fixtureId, fixtureId));
      if (
        (c.action === "approve_publish" || c.action === "publish") &&
        context.round?.stage === "knockout"
      )
        await applyPlayoffResult(tx, slug, fixtureId, approver, playoffs);
      await queueNextMatches?.();
      if (publicationChanged) {
        await queueDiscordResult(
          tx,
          slug,
          fixtureId,
          after.version,
          after.publishedRevision,
        );
      }
      await tx.insert(resultAuditEvents).values({
        fixtureId,
        actorId: approver,
        action: `result_${c.action}`,
        reason: "decisionNote" in c ? c.decisionNote : null,
        requestKey: c.requestKey,
        requestHash: hash,
        detail: {
          entity: { type: "fixture_result", id: fixtureId },
          before,
          after,
          ...detail,
        },
      });
    });
  } catch (error) {
    if (
      (error instanceof Error ? (error.cause as { code?: string }) : undefined)
        ?.code === "23505"
    )
      throw new HttpError(
        409,
        "A game is already claimed by another approved fixture, or this command was already confirmed. Refresh the authoritative state.",
      );
    throw error;
  }
  return publicationChanged || publishedMetadataChanged;
}
