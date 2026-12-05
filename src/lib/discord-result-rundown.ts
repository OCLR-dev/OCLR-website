import { db } from "@/db";
import {
  fixtureReferees,
  fixtureStreams,
  matchResults,
  refereeEvents,
  resultRevisions,
  users,
} from "@/db/schema";
import { and, eq, isNotNull, lte, sql } from "drizzle-orm";
import { reviewedResultSchema, type ReviewedResult } from "./match-model";
import { uniqueBeatmap } from "./match-details-model";
import { slotLabel } from "./mappool-model";
import {
  projectRefereeSelections,
  type RefereeSelection,
} from "./referee-model";

export type ResultSide = "red" | "blue";
export type RundownRow = {
  kind: "ban" | "pick" | "tb" | "game";
  side: ResultSide | null;
  slot: string;
  winner: ResultSide | null;
  score: [number, number] | null;
};

export function resultRundown(
  proposal: Pick<
    ReviewedResult,
    "referee" | "games" | "teamIds" | "poolSnapshot"
  >,
  selections: RefereeSelection[],
  publicPoolId: string | undefined,
) {
  const pool =
    proposal.poolSnapshot?.poolId === publicPoolId
      ? proposal.poolSnapshot
      : null;
  const games = proposal.referee?.games ?? proposal.games;
  const active = selections.filter((s) => !s.voided);
  const picks = active.filter((s) => s.kind !== "ban");
  const hasSelections =
    picks.length === games.length &&
    picks.length > 0 &&
    picks.every((s, i) => {
      const g = games[i];
      return (
        s.beatmapId === g.beatmapId &&
        (!("attemptId" in g) || s.attempts.at(-1)?.id === g.attemptId)
      );
    });
  const side = (id: string | null): ResultSide | null =>
    id === proposal.teamIds[0]
      ? "red"
      : id === proposal.teamIds[1]
        ? "blue"
        : null;
  const slot = (id: number | null, fallback: string) => {
    const entry = uniqueBeatmap(pool?.entries ?? [], id);
    return entry ? slotLabel(entry.category, entry.position) : fallback;
  };
  let game = 0,
    red = 0,
    blue = 0;
  function played(selection?: RefereeSelection): RundownRow {
    const g = games[game++];
    const winner = side(g.winnerTeamId);
    if (winner === "red") red++;
    if (winner === "blue") blue++;
    return {
      kind: selection?.kind ?? "game",
      side: side(selection?.teamId ?? null),
      slot: slot(g.beatmapId, g.beatmapId ? `#${g.beatmapId}` : `#${game}`),
      winner,
      score: [red, blue],
    };
  }
  const rows: RundownRow[] = hasSelections
    ? active.map((s) =>
        s.kind === "ban"
          ? {
              kind: "ban",
              side: side(s.teamId),
              slot: slot(s.beatmapId, "—"),
              winner: null,
              score: null,
            }
          : played(s),
      )
    : games.map(() => played());
  return { rows, hasSelections };
}

// The delivery already holds a public fixture. Read only the matching approved publication.
// MP imports can have a parallel referee log: accept it only if the played maps align in order.
export async function publishedRundown(
  fixtureId: string,
  revision: number,
  publicPoolId?: string,
) {
  const published = and(
    eq(resultRevisions.fixtureId, fixtureId),
    eq(resultRevisions.revision, revision),
    isNotNull(resultRevisions.approvedAt),
    isNotNull(resultRevisions.approvedBy),
  );
  const [record] = await db()
    .select({ proposal: resultRevisions.proposal })
    .from(resultRevisions)
    .innerJoin(
      matchResults,
      and(
        eq(matchResults.fixtureId, resultRevisions.fixtureId),
        eq(matchResults.publishedRevision, resultRevisions.revision),
      ),
    )
    .where(published);
  if (!record) return null;
  const proposal = reviewedResultSchema.parse(record.proposal);
  const events = await db()
    .select({ id: refereeEvents.id, payload: refereeEvents.payload })
    .from(refereeEvents)
    .innerJoin(
      resultRevisions,
      eq(refereeEvents.fixtureId, resultRevisions.fixtureId),
    )
    .where(
      and(
        published,
        proposal.referee
          ? lte(refereeEvents.ordinal, proposal.referee.revision)
          : lte(refereeEvents.createdAt, resultRevisions.createdAt),
      ),
    )
    .orderBy(refereeEvents.ordinal);
  const credits = await db()
    .select({ role: sql<string>`'referee'`.as("role"), name: users.username })
    .from(fixtureReferees)
    .innerJoin(users, eq(users.osuId, fixtureReferees.userId))
    .where(eq(fixtureReferees.fixtureId, fixtureId))
    .unionAll(
      db()
        .select({
          role: sql<string>`'streamer'`.as("role"),
          name: users.username,
        })
        .from(fixtureStreams)
        .innerJoin(users, eq(users.osuId, fixtureStreams.userId))
        .where(eq(fixtureStreams.fixtureId, fixtureId)),
    );
  return {
    ...resultRundown(proposal, projectRefereeSelections(events), publicPoolId),
    referees: credits
      .filter((c) => c.role === "referee")
      .map((c) => c.name)
      .sort(),
    streamer: credits.find((c) => c.role === "streamer")?.name,
  };
}
