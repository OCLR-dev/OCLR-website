import { db } from "@/db";
import {
  fixtureReferees,
  fixtures,
  matchImports,
  refereeMpBindings,
  refereeSessions,
  resultAuditEvents,
  resultRevisions,
  users,
} from "@/db/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { User } from "./auth/sessions";
import { remoteMode } from "./data-source";
import type { MatchReview as MatchReviewData } from "./fixture-read-contracts";
import { fixtureForReview, type FixtureReviewContext } from "./fixture-reads";
import { assertRemoteSubject, frontendResource } from "./frontend-resource";
import { matchSourceSchema, reviewedResultSchema } from "./match-model";
import { previewNewMpReview } from "./match-scoring";
import {
  applyScoreSupplements,
  scoreSupplementGames,
  withDraftScores,
} from "./match-score-supplement";
import { readScoreDraft } from "./result-score-draft";
import { compareMatchSources } from "./match-source";
import {
  approvedResultMpSource,
  withSupplementSlots,
} from "./result-mp-evidence";
import { readLatestIrcConnection, savedIrcRoomId } from "./referee-irc-reads";
import { previewRefereeResult } from "./referee-result";
import {
  readRefereeWorkspace,
  type RefereeWorkspace,
} from "./referee-workspace";

const sourceDiffSchema = z
  .object({
    added: z.array(z.number().int().positive()).max(3000),
    removed: z.array(z.number().int().positive()).max(3000),
    changed: z.array(z.number().int().positive()).max(3000),
    historyChanged: z.boolean(),
  })
  .strict();

export async function readRefereeEvidence(
  tx: Pick<ReturnType<typeof db>, "select">,
  actor: User,
  slug: string,
  fixtureId: string,
  current?: RefereeWorkspace,
) {
  const [hasRefereeSession] = current
    ? [current.session]
    : await tx
        .select({ fixtureId: refereeSessions.fixtureId })
        .from(refereeSessions)
        .where(eq(refereeSessions.fixtureId, fixtureId));
  const irc = await readLatestIrcConnection(tx, fixtureId);
  // Local IRC uses an explicit MP binding without an HTTPS relay row.
  // Never fall back to a previous binding after an HTTPS room changes or is revoked.
  const [localBinding] = irc
    ? []
    : await tx
        .select({
          matchId: refereeMpBindings.matchId,
          dependencyFingerprint: refereeMpBindings.dependencyFingerprint,
        })
        .from(refereeMpBindings)
        .where(
          and(
            eq(refereeMpBindings.fixtureId, fixtureId),
            eq(refereeMpBindings.enabled, true),
          ),
        );
  const workspace =
    current ??
    (hasRefereeSession || localBinding
      ? await readRefereeWorkspace(tx, actor, slug, fixtureId)
      : null);
  const localRoom =
    localBinding &&
    workspace &&
    !workspace.readiness.length &&
    workspace.dependencyFingerprint === localBinding.dependencyFingerprint &&
    (!workspace.session ||
      workspace.session.dependencyFingerprint ===
        workspace.dependencyFingerprint)
      ? localBinding.matchId
      : null;
  const refereeMpId = savedIrcRoomId(irc) ?? localRoom;
  const refereeReview =
    hasRefereeSession && workspace ? previewRefereeResult(workspace) : null;
  return { refereeMpId, refereeReview, workspace };
}

async function databaseMatchReview(
  actor: User,
  slug: string,
  fixtureId: string,
): Promise<MatchReview> {
  return db().transaction(
    async (tx) => {
      const context = await fixtureForReview(actor, slug, fixtureId, tx, true);
      const { refereeMpId, refereeReview } = await readRefereeEvidence(
        tx,
        actor,
        slug,
        fixtureId,
      );
      const assignedReferees =
        context.fixture.status === "scheduled" ||
        context.fixture.status === "in_progress"
          ? await tx
              .select({ username: users.username })
              .from(fixtureReferees)
              .innerJoin(users, eq(users.osuId, fixtureReferees.userId))
              .where(eq(fixtureReferees.fixtureId, fixtureId))
              .orderBy(users.username)
          : undefined;
      const [latestImport] = context.result?.latestImportId
        ? await tx
            .select()
            .from(matchImports)
            .where(
              and(
                eq(matchImports.id, context.result.latestImportId),
                eq(matchImports.fixtureId, fixtureId),
              ),
            )
        : [];
      // Referee MP sync stores snapshots for the bound room without moving the
      // review pointer. Use the newest saved room snapshot when no explicit
      // review import exists so a valid MP source is not hidden behind the
      // referee record.
      const [savedRefereeImport] =
        !latestImport && refereeMpId
          ? await tx
              .select()
              .from(matchImports)
              .where(
                and(
                  eq(matchImports.fixtureId, fixtureId),
                  eq(matchImports.externalMatchId, refereeMpId),
                ),
              )
              .orderBy(desc(matchImports.createdAt), desc(matchImports.id))
              .limit(1)
          : [];
      const reviewImport = latestImport ?? savedRefereeImport;
      const parsedSource = reviewImport
        ? matchSourceSchema.safeParse(reviewImport.source)
        : null;
      const source = parsedSource?.success ? parsedSource.data : null;
      const draftScores =
        context.canRecord && source
          ? await readScoreDraft(tx, fixtureId, context.result)
          : [];
      const history = await tx
        .select()
        .from(resultRevisions)
        .where(eq(resultRevisions.fixtureId, fixtureId))
        .orderBy(desc(resultRevisions.revision))
        .limit(50);
      const revisions = history.map((r) => {
        const p = reviewedResultSchema.safeParse(r.proposal);
        return { ...r, proposal: p.success ? p.data : null };
      });
      const current =
        revisions.find((r) => r.revision === context.result?.currentRevision) ??
        null;
      let published =
        revisions.find(
          (r) => r.revision === context.result?.publishedRevision,
        ) ?? null;
      if (!published && context.result?.publishedRevision) {
        const [record] = await tx
          .select()
          .from(resultRevisions)
          .where(
            and(
              eq(resultRevisions.fixtureId, fixtureId),
              eq(resultRevisions.revision, context.result.publishedRevision),
            ),
          );
        if (record) {
          const parsed = reviewedResultSchema.safeParse(record.proposal);
          published = {
            ...record,
            proposal: parsed.success ? parsed.data : null,
          };
        }
      }
      if (published?.proposal)
        published.proposal = await withSupplementSlots(
          tx,
          fixtureId,
          published.revision,
          published.proposal,
        );
      const publishedMp =
        published?.proposal &&
        context.canRecord &&
        !context.fixture.openExhibition
          ? await approvedResultMpSource(tx, fixtureId, published.revision)
          : undefined;
      const publishedSource = matchSourceSchema.safeParse(publishedMp?.source);
      const supplementGames =
        published?.proposal &&
        publishedSource.success &&
        publishedSource.data.fingerprint === publishedMp?.fingerprint
          ? scoreSupplementGames(
              publishedSource.data.games,
              published.proposal,
            ).map((game) => ({
              gameId: game.id,
              title: game.beatmap?.title ?? null,
              scoredOsuIds: applyScoreSupplements(
                game,
                published.proposal?.scoreSupplement?.scores,
              ).scores.flatMap(({ osuId }) => (osuId === null ? [] : [osuId])),
            }))
          : [];
      const [baseline] =
        current?.importId && current.importId !== reviewImport?.id
          ? await tx
              .select()
              .from(matchImports)
              .where(
                and(
                  eq(matchImports.id, current.importId),
                  eq(matchImports.fixtureId, fixtureId),
                ),
              )
          : [];
      const previous = baseline
        ? matchSourceSchema.safeParse(baseline.source)
        : null;
      const [lastImportEvent] = reviewImport
        ? await tx
            .select({ detail: resultAuditEvents.detail })
            .from(resultAuditEvents)
            .where(
              and(
                eq(resultAuditEvents.fixtureId, fixtureId),
                eq(resultAuditEvents.action, "source_imported"),
                sql`${resultAuditEvents.detail}->>'importId' = ${reviewImport.id}`,
              ),
            )
            .orderBy(desc(resultAuditEvents.createdAt))
            .limit(1)
        : [];
      const recordedDiff = sourceDiffSchema.safeParse(
        lastImportEvent?.detail.diff,
      );
      const diff =
        source && previous?.success
          ? compareMatchSources(previous.data, source)
          : !current?.importId && recordedDiff.success
            ? recordedDiff.data
            : null;
      const imports = await tx
        .select({
          id: matchImports.id,
          externalMatchId: matchImports.externalMatchId,
          fingerprint: matchImports.fingerprint,
          createdBy: matchImports.createdBy,
          createdAt: matchImports.createdAt,
        })
        .from(matchImports)
        .where(eq(matchImports.fixtureId, fixtureId))
        .orderBy(desc(matchImports.createdAt))
        .limit(50);
      const all = context.canViewAll
        ? await tx
            .select({
              id: fixtures.id,
              label: fixtures.label,
              homeSourceId: fixtures.homeSourceId,
              awaySourceId: fixtures.awaySourceId,
              publishedAt: fixtures.publishedAt,
            })
            .from(fixtures)
            .where(eq(fixtures.editionSlug, slug))
        : [];
      const affected = new Set([fixtureId]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const f of all)
          if (
            !affected.has(f.id) &&
            ((f.homeSourceId && affected.has(f.homeSourceId)) ||
              (f.awaySourceId && affected.has(f.awaySourceId)))
          ) {
            affected.add(f.id);
            changed = true;
          }
      }
      return {
        context,
        ...(assignedReferees && {
          assignedReferees: assignedReferees.map(({ username }) => username),
        }),
        ...(refereeMpId ? { refereeMpId } : {}),
        ...(refereeReview ? { refereeReview } : {}),
        source,
        importId: reviewImport?.id ?? null,
        sourceError:
          reviewImport && !source
            ? "The stored source needs a fresh import."
            : null,
        ...(draftScores.length ? { draftScores } : {}),
        preview: source
          ? previewNewMpReview(withDraftScores(source, draftScores), context)
          : null,
        imports,
        revisions,
        current,
        published,
        ...(supplementGames.length
          ? { scoreSupplementGames: supplementGames }
          : {}),
        diff,
        dependents: all
          .filter((f) => f.id !== fixtureId && affected.has(f.id))
          .map((f) => ({
            id: f.id,
            label: f.label,
            published: Boolean(f.publishedAt),
          })),
      };
    },
    { isolationLevel: "repeatable read" },
  );
}
export async function matchReview(
  actor: User,
  slug: string,
  fixtureId: string,
): Promise<MatchReview> {
  if (remoteMode()) {
    await assertRemoteSubject(actor.osuId);
    return frontendResource<MatchReview>("matchReview", { slug, fixtureId });
  }
  return databaseMatchReview(actor, slug, fixtureId);
}

export type MatchReview = MatchReviewData<FixtureReviewContext>;
