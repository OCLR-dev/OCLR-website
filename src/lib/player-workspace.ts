import { editionOperationState } from "./archive-guard";
import { createHash } from "node:crypto";
import { and, eq, inArray, isNull, isNotNull, ne, or, sql } from "drizzle-orm";
import { db, readOnlyData } from "@/db";
import {
  captains,
  draftSessions,
  editionState,
  memberships,
  teams,
  users,
  registrations,
  mappools,
  mappoolEntries,
  mappoolEvents,
  playerPracticeRecords,
  playerPracticeVotes,
  playerSeasonAvailability,
  playerWorkspaceEvents,
} from "@/db/schema";
import type { User } from "./auth/sessions";
import { assertUserWriteChannel } from "./auth/staff";
import { remoteMode } from "./data-source";
import { inReadChannel } from "./read-channel";
import { HttpError } from "./http-error";
import {
  seasonAvailabilityMetadata,
  seasonAvailabilityReadColumns,
} from "./live-season-columns";
import { publicMappools } from "./mappool-reads";
import {
  practiceCommandSchema,
  legacyPracticeFeels,
  practiceContextValue,
  practiceVariants,
  legacyPracticeContextValue,
  timetableCommandSchema,
  normalizeSeasonAvailability,
} from "./player-workspace-model";
import { z } from "zod";
import type { WorkspaceWriteReceipt } from "./player-workspace-contracts";
import { playerWorkspaceAccess } from "./player-workspace-access";
import { draftBoardTiers } from "./award-tiers";

type Reader = Pick<ReturnType<typeof db>, "select">;
const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function assertDirectPlayerWorkspace() {
  if (remoteMode() || inReadChannel())
    throw new HttpError(
      403,
      "Player workspace requires a direct browser session.",
    );
}
export async function playerWorkspaceEligible(
  actor: User,
  slug: string,
  reader: Reader = db(),
) {
  const [access] = await playerWorkspaceAccess(actor.osuId, slug, reader);
  return {
    eligible: Boolean(access),
    appointed: access?.captainId != null,
  };
}
async function context(reader: Reader, actor: User, slug: string) {
  const state = await editionOperationState(slug, reader);
  if (!state?.configuration?.published || state.hasArchive)
    throw new HttpError(
      404,
      "Player workspace is unavailable for this tournament.",
    );
  const eligibility = await playerWorkspaceEligible(actor, slug, reader);
  if (!eligibility.eligible)
    throw new HttpError(
      403,
      "Player workspace requires an accepted registration or captain appointment.",
    );
  const [own] = await reader
    .select({ team: teams })
    .from(memberships)
    .innerJoin(
      teams,
      and(
        eq(teams.id, memberships.teamId),
        eq(teams.editionSlug, memberships.editionSlug),
      ),
    )
    .innerJoin(
      captains,
      and(
        eq(captains.editionSlug, teams.editionSlug),
        eq(captains.userId, teams.captainId),
        eq(captains.published, true),
      ),
    )
    .where(
      and(
        eq(memberships.editionSlug, slug),
        eq(memberships.userId, actor.osuId),
        isNull(memberships.leftAt),
        isNull(teams.archivedAt),
      ),
    );
  const roster = own
    ? await reader
        .select({ osuId: users.osuId, username: users.username })
        .from(memberships)
        .innerJoin(users, eq(users.osuId, memberships.userId))
        .leftJoin(
          registrations,
          and(
            eq(registrations.userId, memberships.userId),
            eq(registrations.editionSlug, slug),
            eq(registrations.status, "accepted"),
          ),
        )
        .leftJoin(
          captains,
          and(
            eq(captains.userId, memberships.userId),
            eq(captains.editionSlug, slug),
          ),
        )
        .where(
          and(
            eq(memberships.teamId, own.team.id),
            eq(memberships.editionSlug, slug),
            isNull(memberships.leftAt),
            or(isNotNull(registrations.id), isNotNull(captains.userId)),
          ),
        )
        .orderBy(users.username, users.osuId)
    : [{ osuId: actor.osuId, username: actor.username }];
  return {
    state,
    team: own?.team ?? null,
    roster,
    captain: Boolean(
      own && eligibility.appointed && own.team.captainId === actor.osuId,
    ),
  };
}
type PlayerWorkspaceContext = Awaited<ReturnType<typeof context>>;

function workspaceReadOnly(c: PlayerWorkspaceContext) {
  return c.state.configuration?.status === "completed";
}

function checkWritable(c: PlayerWorkspaceContext) {
  if (workspaceReadOnly(c))
    throw new HttpError(409, "This player workspace is read-only.");
}

export async function playerPracticeWorkspace(
  actor: User,
  slug: string,
  poolId?: string,
) {
  assertDirectPlayerWorkspace();
  if (poolId && !z.uuid().safeParse(poolId).success)
    throw new HttpError(400, "Choose a valid published mappool.");
  return readOnlyData(async () => {
    const c = await context(db(), actor, slug);
    const pools = await publicMappools(slug);
    const selected = poolId
      ? pools.find((p) => p.id === poolId)
      : pools.toSorted(
          (a, b) =>
            (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
        )[0];
    if (poolId && !selected)
      throw new HttpError(404, "Published mappool not found.");
    const ownerIds = [
      ...new Set([actor.osuId, ...c.roster.map((p) => p.osuId)]),
    ];
    const [draft] = c.team
      ? await db()
          .select({
            board: draftSessions.publicSnapshot,
            turnSequence: draftSessions.turnSequence,
          })
          .from(draftSessions)
          .where(eq(draftSessions.editionSlug, slug))
      : [];
    const tiers = draft?.board
      ? draftBoardTiers(draft.board, draft.turnSequence)
      : new Map<number, number>();
    const votes =
      selected?.entries.length && c.team
        ? await db()
            .select()
            .from(playerPracticeVotes)
            .where(
              and(
                eq(playerPracticeVotes.editionSlug, slug),
                eq(playerPracticeVotes.teamId, c.team.id),
                inArray(playerPracticeVotes.userId, ownerIds),
                inArray(
                  playerPracticeVotes.entryId,
                  selected.entries.map((entry) => entry.id),
                ),
                isNotNull(playerPracticeVotes.vote),
              ),
            )
        : [];
    const votesByEntry = Map.groupBy(votes, (vote) => vote.entryId);
    const records = selected?.entries.length
      ? await db()
          .select()
          .from(playerPracticeRecords)
          .where(
            and(
              eq(playerPracticeRecords.editionSlug, slug),
              inArray(playerPracticeRecords.userId, ownerIds),
              inArray(
                playerPracticeRecords.entryId,
                selected.entries.map((e) => e.id),
              ),
            ),
          )
      : [];
    // Old non-FM hashes included pool-wide FM policy. Reconstruct only those
    // irrelevant fields from saved settings history; chart/mod identity must
    // still match the current entry. Never rewrite records or audit history.
    const legacyPolicies =
      selected && records.length
        ? await db()
            .select({
              before: sql<unknown>`${mappoolEvents.before}->'pool'`,
              after: sql<unknown>`${mappoolEvents.after}->'pool'`,
            })
            .from(mappoolEvents)
            .where(
              and(
                eq(mappoolEvents.editionSlug, slug),
                eq(mappoolEvents.poolId, selected.id),
                eq(mappoolEvents.action, "pool_settings"),
              ),
            )
        : [];
    const [legacyPoolPolicy] =
      selected && records.length
        ? await db()
            .select({
              fmMode: mappools.fmMode,
              fmRestrictions: mappools.fmRestrictions,
            })
            .from(mappools)
            .where(
              and(eq(mappools.id, selected.id), eq(mappools.editionSlug, slug)),
            )
        : [];
    const policies = [
      selected,
      legacyPoolPolicy,
      ...legacyPolicies.flatMap((event) => [event.before, event.after]),
    ].flatMap((value) => {
      const parsed = z
        .object({
          fmMode: z.string().nullable(),
          fmRestrictions: z.string(),
        })
        .safeParse(value);
      return parsed.success ? [parsed.data] : [];
    });
    return {
      actorId: actor.osuId,
      team: c.team ? { id: c.team.id, name: c.team.name } : null,
      participants: c.roster.map((player) => {
        const tier =
          c.team?.captainId === player.osuId ? 0 : tiers.get(player.osuId);
        return { ...player, ...(tier === undefined ? {} : { tier }) };
      }),
      readOnly: workspaceReadOnly(c),
      pools: pools.map((p) => ({
        id: p.id,
        name: p.name,
        roundName: p.roundName,
        stage: p.stage,
      })),
      pool: selected
        ? {
            id: selected.id,
            name: selected.name,
            fmMode: selected.fmMode,
            fmRestrictions: selected.fmRestrictions,
            roundName: selected.roundName,
            stage: selected.stage,
            entries: selected.entries.map((e) => {
              const key = digest(
                practiceContextValue({
                  ...e,
                  fmMode: selected.fmMode,
                  fmRestrictions: selected.fmRestrictions,
                }),
              );
              const compatibleKeys = new Set([key]);
              if (e.category !== "FM")
                for (const policy of policies)
                  compatibleKeys.add(
                    digest(legacyPracticeContextValue({ ...e, ...policy })),
                  );
              const entryRecords = records.filter((r) => r.entryId === e.id);
              const variants = practiceVariants.map((variant) => {
                const rows = entryRecords.filter((r) => r.variant === variant);
                return {
                  variant,
                  ownVersion:
                    rows.find((r) => r.userId === actor.osuId)?.version ?? 0,
                  records: rows
                    .filter((r) => !r.deletedAt)
                    .map((r) => ({
                      userId: r.userId,
                      score: r.score,
                      ...(r.scoreAttempts.length
                        ? { scoreAttempts: r.scoreAttempts }
                        : {}),
                      ...(r.teamScores ? { teamScores: r.teamScores } : {}),
                      feel: r.feel,
                      comment: r.comment,
                      ...(e.category === "FM" && r.mods
                        ? { mods: r.mods }
                        : {}),
                      version: r.version,
                      updatedAt: r.updatedAt.toISOString(),
                      stale: !compatibleKeys.has(r.contextKey),
                    })),
                };
              });
              const [first, ...additional] = variants;
              const currentVotes = (votesByEntry.get(e.id) ?? []).flatMap(
                (vote) =>
                  vote.contextKey === key && vote.vote
                    ? [{ userId: vote.userId, vote: vote.vote }]
                    : [],
              );
              return {
                ...e,
                context: key,
                ownVersion: first.ownVersion,
                records: first.records,
                ...(currentVotes.length ? { votes: currentVotes } : {}),
                ...(e.category === "FM" ? { fmVariants: additional } : {}),
              };
            }),
          }
        : null,
    };
  });
}

export async function playerTimetableWorkspace(
  actor: User,
  slug: string,
  ownerId = actor.osuId,
  reader?: Reader,
) {
  assertDirectPlayerWorkspace();
  if (!Number.isSafeInteger(ownerId) || ownerId <= 0)
    throw new HttpError(400, "Choose a valid player.");
  async function read(snapshot: Reader) {
    const c = await context(snapshot, actor, slug);
    const visible = c.captain
      ? c.roster
      : [{ osuId: actor.osuId, username: actor.username }];
    const owner = visible.find((p) => p.osuId === ownerId);
    if (!owner)
      throw new HttpError(
        403,
        "You may only view your own timetable or your current team's timetable as captain.",
      );
    const rows = await snapshot
      .select(seasonAvailabilityReadColumns)
      .from(playerSeasonAvailability)
      .where(
        and(
          eq(playerSeasonAvailability.editionSlug, slug),
          inArray(
            playerSeasonAvailability.userId,
            visible.map((player) => player.osuId),
          ),
        ),
      );
    const row = rows.find((value) => value.userId === ownerId);
    return {
      actorId: actor.osuId,
      owner,
      players: visible,
      teamAvailability: c.captain
        ? visible.map((player) => ({
            userId: player.osuId,
            username: player.username,
            intervals:
              rows.find((value) => value.userId === player.osuId)?.intervals ??
              [],
          }))
        : [],
      timeZone: c.state.configuration!.timeZone,
      canEdit: ownerId === actor.osuId && !workspaceReadOnly(c),
      intervals: row?.intervals ?? [],
      version: row?.version ?? 0,
      updatedAt: row ? row.updatedAt.toISOString() : null,
    };
  }
  return reader ? read(reader) : readOnlyData(() => read(db()));
}

export async function playerPracticeCommand(
  actor: User,
  slug: string,
  input: unknown,
): Promise<WorkspaceWriteReceipt> {
  assertDirectPlayerWorkspace();
  const parsed = practiceCommandSchema.safeParse(input);
  if (!parsed.success)
    throw new HttpError(400, "Enter a valid practice score, feel and comment.");
  const p = parsed.data,
    hash = digest(p);
  return db().transaction(async (tx) => {
    await tx
      .select({ slug: editionState.slug })
      .from(editionState)
      .where(eq(editionState.slug, slug))
      .for("update");
    const c = await context(tx, actor, slug);
    checkWritable(c);
    assertUserWriteChannel();
    const [entry] = await tx
      .select({
        entry: mappoolEntries,
        fmMode: editionState.fmMode,
        fmRestrictions: editionState.fmRestrictions,
      })
      .from(mappoolEntries)
      .innerJoin(mappools, eq(mappools.id, mappoolEntries.poolId))
      .innerJoin(editionState, eq(editionState.slug, mappools.editionSlug))
      .where(
        and(
          eq(mappoolEntries.id, p.entryId),
          eq(mappools.editionSlug, slug),
          isNotNull(mappools.publishedAt),
        ),
      );
    if (!entry) throw new HttpError(404, "Published mappool entry not found.");
    const [receipt] = await tx
      .select()
      .from(playerWorkspaceEvents)
      .where(
        and(
          eq(playerWorkspaceEvents.editionSlug, slug),
          eq(playerWorkspaceEvents.actorId, actor.osuId),
          eq(playerWorkspaceEvents.requestKey, p.requestKey),
        ),
      );
    if (receipt) {
      if (receipt.payloadHash !== hash)
        throw new HttpError(
          409,
          "This request key was already used for another change.",
        );
      return { saved: true, version: receipt.after.version };
    }
    const key = digest(
      practiceContextValue({
        ...entry.entry,
        fmMode: entry.fmMode,
        fmRestrictions: entry.fmRestrictions,
      }),
    );
    if (key !== p.expectedContext)
      throw new HttpError(
        409,
        "The mappool entry changed. Reload before saving practice.",
      );
    if (p.action === "vote_practice") {
      if (!c.team || !c.roster.some((player) => player.osuId === actor.osuId))
        throw new HttpError(403, "Join a team before voting on practice maps.");
      const target = {
        editionSlug: slug,
        teamId: c.team.id,
        userId: actor.osuId,
        entryId: p.entryId,
      };
      const [before] = await tx
        .select()
        .from(playerPracticeVotes)
        .where(
          and(
            eq(playerPracticeVotes.editionSlug, target.editionSlug),
            eq(playerPracticeVotes.teamId, target.teamId),
            eq(playerPracticeVotes.userId, target.userId),
            eq(playerPracticeVotes.entryId, target.entryId),
          ),
        );
      const change = {
        contextKey: key,
        vote: p.vote,
        version: (before?.version ?? 0) + 1,
      };
      const [after] = await tx
        .insert(playerPracticeVotes)
        .values({ ...target, ...change })
        .onConflictDoUpdate({
          target: [
            playerPracticeVotes.editionSlug,
            playerPracticeVotes.teamId,
            playerPracticeVotes.userId,
            playerPracticeVotes.entryId,
          ],
          set: change,
        })
        .returning();
      await tx.insert(playerWorkspaceEvents).values({
        editionSlug: slug,
        actorId: actor.osuId,
        resource: "practice",
        entityId: p.entryId,
        requestKey: p.requestKey,
        payloadHash: hash,
        before: before ?? null,
        after,
      });
      return { saved: true, version: after.version };
    }
    const fm = entry.entry.category === "FM";
    const variant = p.variant ?? 1;
    if (
      !fm &&
      (variant !== 1 ||
        (p.action === "save_practice" &&
          (p.mods != null ||
            p.scoreAttempts?.some((attempt) => attempt.mods !== null))))
    )
      throw new HttpError(
        400,
        "Mod combinations are only available for FM practice.",
      );
    const [before] = await tx
      .select()
      .from(playerPracticeRecords)
      .where(
        and(
          eq(playerPracticeRecords.editionSlug, slug),
          eq(playerPracticeRecords.userId, actor.osuId),
          eq(playerPracticeRecords.entryId, p.entryId),
          eq(playerPracticeRecords.variant, variant),
        ),
      )
      .for("update");
    if ((before?.version ?? 0) !== p.expectedVersion)
      throw new HttpError(
        409,
        "Practice records changed. Reload before saving.",
      );
    if (p.action === "delete_practice" && (!before || before.deletedAt))
      throw new HttpError(404, "Practice record not found.");
    const mods =
      fm && p.action === "save_practice"
        ? p.mods === undefined
          ? (before?.mods ?? null)
          : p.mods
        : null;
    if (fm && p.action === "save_practice" && p.scoreAttempts) {
      const previousGames = new Set(
        before?.contextKey === key
          ? before.scoreAttempts.map(({ gameId }) => gameId)
          : [],
      );
      const addedGames = new Set(
        p.scoreAttempts
          .map(({ gameId }) => gameId)
          .filter(
            (gameId) => gameId !== undefined && !previousGames.has(gameId),
          ),
      );
      if (addedGames.size) {
        const otherVariants = await tx
          .select({ scoreAttempts: playerPracticeRecords.scoreAttempts })
          .from(playerPracticeRecords)
          .where(
            and(
              eq(playerPracticeRecords.editionSlug, slug),
              eq(playerPracticeRecords.userId, actor.osuId),
              eq(playerPracticeRecords.entryId, p.entryId),
              ne(playerPracticeRecords.variant, variant),
              isNull(playerPracticeRecords.deletedAt),
            ),
          );
        if (
          otherVariants.some(({ scoreAttempts }) =>
            scoreAttempts.some(
              ({ gameId }) => gameId !== undefined && addedGames.has(gameId),
            ),
          )
        )
          throw new HttpError(
            409,
            "This game is already in another Mod tab. Reload before importing.",
          );
      }
    }
    const values = {
      ...(p.action === "save_practice"
        ? {
            score: p.score,
            scoreAttempts:
              p.scoreAttempts ??
              (before?.contextKey === key ? before.scoreAttempts : []),
            teamScores:
              p.teamScores === undefined
                ? before?.contextKey === key && before.mods === mods
                  ? before.teamScores
                  : null
                : p.teamScores,
            feel:
              typeof p.feel === "string"
                ? legacyPracticeFeels[p.feel]
                : p.feel === undefined
                  ? (before?.feel ?? null)
                  : p.feel,
            comment: p.comment,
            mods,
          }
        : {
            score: null,
            scoreAttempts: [],
            teamScores: null,
            feel: null,
            comment: "",
            mods: null,
          }),
      rating: null,
      accuracy: null,
      deletedAt: p.action === "delete_practice" ? new Date() : null,
      beatmapId: entry.entry.beatmapId,
      contextKey: key,
      version: p.expectedVersion + 1,
      updatedAt: new Date(),
    };
    const [after] = before
      ? await tx
          .update(playerPracticeRecords)
          .set(values)
          .where(eq(playerPracticeRecords.id, before.id))
          .returning()
      : await tx
          .insert(playerPracticeRecords)
          .values({
            ...values,
            editionSlug: slug,
            userId: actor.osuId,
            entryId: p.entryId,
            variant,
          })
          .returning();
    await tx.insert(playerWorkspaceEvents).values({
      editionSlug: slug,
      actorId: actor.osuId,
      resource: "practice",
      entityId: after.id,
      requestKey: p.requestKey,
      payloadHash: hash,
      before: before ?? null,
      after,
    });
    return { saved: true, version: after.version };
  });
}

export async function playerTimetableCommand(
  actor: User,
  slug: string,
  input: unknown,
): Promise<WorkspaceWriteReceipt> {
  assertDirectPlayerWorkspace();
  const parsed = timetableCommandSchema.safeParse(input);
  if (!parsed.success)
    throw new HttpError(400, "Choose valid availability time slots.");
  const p = {
      ...parsed.data,
      intervals: normalizeSeasonAvailability(parsed.data.intervals),
    },
    hash = digest(p);
  return db().transaction(async (tx) => {
    await tx
      .select({ slug: editionState.slug })
      .from(editionState)
      .where(eq(editionState.slug, slug))
      .for("update");
    const c = await context(tx, actor, slug);
    checkWritable(c);
    assertUserWriteChannel();
    const [receipt] = await tx
      .select()
      .from(playerWorkspaceEvents)
      .where(
        and(
          eq(playerWorkspaceEvents.editionSlug, slug),
          eq(playerWorkspaceEvents.actorId, actor.osuId),
          eq(playerWorkspaceEvents.requestKey, p.requestKey),
        ),
      );
    if (receipt) {
      if (receipt.payloadHash !== hash)
        throw new HttpError(
          409,
          "This request key was already used for another change.",
        );
      return { saved: true, version: receipt.after.version };
    }
    const [locked] = await tx
      .select(seasonAvailabilityMetadata)
      .from(playerSeasonAvailability)
      .where(
        and(
          eq(playerSeasonAvailability.editionSlug, slug),
          eq(playerSeasonAvailability.userId, actor.osuId),
        ),
      )
      .for("update");
    if ((locked?.version ?? 0) !== p.expectedVersion)
      throw new HttpError(409, "Availability changed. Reload before saving.");
    const [before] = locked
      ? await tx
          .select(seasonAvailabilityReadColumns)
          .from(playerSeasonAvailability)
          .where(
            and(
              eq(playerSeasonAvailability.editionSlug, slug),
              eq(playerSeasonAvailability.userId, actor.osuId),
            ),
          )
      : [];
    const values = {
      intervals: p.intervals,
      version: p.expectedVersion + 1,
      updatedAt: new Date(),
    };
    const [saved] = locked
      ? await tx
          .update(playerSeasonAvailability)
          .set(values)
          .where(
            and(
              eq(playerSeasonAvailability.editionSlug, slug),
              eq(playerSeasonAvailability.userId, actor.osuId),
            ),
          )
          .returning(seasonAvailabilityMetadata)
      : await tx
          .insert(playerSeasonAvailability)
          .values({ ...values, editionSlug: slug, userId: actor.osuId })
          .returning(seasonAvailabilityMetadata);
    const after = { ...saved, intervals: values.intervals };
    await tx.insert(playerWorkspaceEvents).values({
      editionSlug: slug,
      actorId: actor.osuId,
      resource: "availability",
      entityId: String(actor.osuId),
      requestKey: p.requestKey,
      payloadHash: hash,
      before: before ?? null,
      after,
    });
    return { saved: true, version: after.version };
  });
}

export type PracticeWorkspace = Awaited<
  ReturnType<typeof playerPracticeWorkspace>
>;
export type TimetableWorkspace = Awaited<
  ReturnType<typeof playerTimetableWorkspace>
>;
