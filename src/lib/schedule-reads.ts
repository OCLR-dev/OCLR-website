import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  discordScheduleDeliveries as deliveries,
  fixtureCommentators,
  fixtureReferees,
  fixtures,
  fixtureStreams,
  scheduleAvailability,
  scheduleEvents,
  scheduleRequests,
  users,
} from "@/db/schema";
import type { User } from "./auth/sessions";
import { openExhibitionSides } from "./exhibition-sides";
import { fixtureAvailabilityReadColumns } from "./live-season-columns";
import { HttpError } from "./http-error";
import { playerTimetableWorkspace } from "./player-workspace";
import {
  assertScheduleBrowserChannel,
  readScheduleContext,
} from "./schedule-data";
import {
  availabilitySummary,
  scheduleProposalTimes,
  scheduleStatus,
} from "./schedule-model";

export async function scheduleWorkspace(actor: User, slug: string) {
  assertScheduleBrowserChannel();
  return db().transaction(
    async (tx) => {
      const c = await readScheduleContext(tx, actor, slug);
      const visible = c.matches.filter(
        ({ fixture: f }) =>
          c.admin ||
          (f.publishedAt &&
            [f.homeTeamId, f.awayTeamId].includes(c.own!.membership.teamId)),
      );
      const requestRows = await tx
        .select()
        .from(scheduleRequests)
        .where(eq(scheduleRequests.editionSlug, slug))
        .orderBy(asc(scheduleRequests.updatedAt));
      const requests = requestRows.filter(
        (r) => c.admin || visible.some((v) => v.fixture.id === r.fixtureId),
      );
      const deliveryRows =
        c.admin && requests.length
          ? await tx
              .select({
                requestId: deliveries.requestId,
                status: deliveries.status,
                failure: deliveries.failure,
                updatedAt: deliveries.updatedAt,
              })
              .from(deliveries)
              .innerJoin(
                scheduleRequests,
                and(
                  eq(scheduleRequests.id, deliveries.requestId),
                  eq(scheduleRequests.version, deliveries.version),
                ),
              )
              .where(
                and(
                  eq(scheduleRequests.editionSlug, slug),
                  eq(scheduleRequests.status, "waiting"),
                  eq(deliveries.responseReminder, false),
                ),
              )
          : [];
      const deliveryByRequest = new Map(
        deliveryRows.map((d) => [
          d.requestId,
          {
            status: d.status,
            failure: d.failure,
            updatedAt: d.updatedAt.toISOString(),
          },
        ]),
      );
      const events = requests.length
        ? await tx
            .select()
            .from(scheduleEvents)
            .where(
              inArray(
                scheduleEvents.requestId,
                requests.map((r) => r.id),
              ),
            )
            .orderBy(asc(scheduleEvents.createdAt))
        : [];
      // Staff review never loads personal availability. Captains only read their own team's rows.
      const ownTeamId = c.own?.membership.teamId;
      const timetable =
        ownTeamId &&
        visible.some(({ fixture }) =>
          [fixture.homeTeamId, fixture.awayTeamId].includes(ownTeamId),
        )
          ? await playerTimetableWorkspace(actor, slug, actor.osuId, tx).catch(
              (error: unknown) => {
                if (
                  error instanceof HttpError &&
                  (error.status === 403 || error.status === 404)
                )
                  return null;
                throw error;
              },
            )
          : null;
      const captain = ownTeamId
        ? c.currentCaptain(ownTeamId) === actor.osuId
        : false;
      const roster = c.memberRows.filter(
        (m) =>
          m.membership.teamId === ownTeamId &&
          (captain || m.membership.userId === actor.osuId),
      );
      const availability =
        visible.length && roster.length
          ? await tx
              .select(fixtureAvailabilityReadColumns)
              .from(scheduleAvailability)
              .where(
                and(
                  inArray(
                    scheduleAvailability.fixtureId,
                    visible.map((v) => v.fixture.id),
                  ),
                  inArray(
                    scheduleAvailability.userId,
                    roster.map((m) => m.membership.userId),
                  ),
                ),
              )
          : [];
      const refereeRows = c.admin
        ? await tx
            .select({
              fixtureId: fixtureReferees.fixtureId,
              userId: fixtureReferees.userId,
              username: users.username,
            })
            .from(fixtureReferees)
            .innerJoin(fixtures, eq(fixtures.id, fixtureReferees.fixtureId))
            .innerJoin(users, eq(users.osuId, fixtureReferees.userId))
            .where(eq(fixtures.editionSlug, slug))
        : [];
      const streamRows = c.admin
        ? await tx
            .select({
              fixtureId: fixtureStreams.fixtureId,
              userId: fixtureStreams.userId,
              username: users.username,
            })
            .from(fixtureStreams)
            .innerJoin(fixtures, eq(fixtures.id, fixtureStreams.fixtureId))
            .innerJoin(users, eq(users.osuId, fixtureStreams.userId))
            .where(eq(fixtures.editionSlug, slug))
        : [];
      const commentaryRows = c.admin
        ? await tx
            .select({
              userId: fixtureCommentators.userId,
              fixtureId: fixtureCommentators.fixtureId,
            })
            .from(fixtureCommentators)
            .innerJoin(fixtures, eq(fixtures.id, fixtureCommentators.fixtureId))
            .where(eq(fixtures.editionSlug, slug))
        : [];
      const staffBookings = [...refereeRows, ...streamRows, ...commentaryRows];
      const name = (id: number) =>
        c.memberRows.find((m) => m.membership.userId === id)?.username ??
        String(id);
      return {
        admin: c.admin,
        serverNow: c.now,
        actorId: actor.osuId,
        captain,
        ownTeamId: ownTeamId ?? null,
        timetable: timetable
          ? timetable.teamAvailability.length
            ? timetable.teamAvailability
            : [
                {
                  userId: timetable.owner.osuId,
                  username: timetable.owner.username,
                  intervals: timetable.intervals,
                },
              ]
          : [],
        fixtures: visible.map(({ fixture: f, roundName }) => {
          const { eligible } = c.match(f);
          const referees = refereeRows.filter((row) => row.fixtureId === f.id);
          const streamer = streamRows.find((row) => row.fixtureId === f.id);
          const rows = availability.filter(
            (a) =>
              a.fixtureId === f.id &&
              roster.some((m) => m.membership.id === a.membershipId),
          );
          const ownRow = availability.find(
            (a) => a.fixtureId === f.id && a.userId === actor.osuId,
          );
          return {
            id: f.id,
            label: f.label,
            roundId: f.roundId,
            roundName,
            version: f.version,
            timeZone: f.timeZone,
            scheduledAt: f.scheduledAt?.toISOString() ?? null,
            eligible,
            home:
              openExhibitionSides(f)?.redName ??
              c.teamRows.find((t) => t.id === f.homeTeamId)?.name ??
              "TBA",
            away:
              openExhibitionSides(f)?.blueName ??
              c.teamRows.find((t) => t.id === f.awayTeamId)?.name ??
              "TBA",
            participant: Boolean(
              ownTeamId && [f.homeTeamId, f.awayTeamId].includes(ownTeamId),
            ),
            ownAvailability: {
              version: ownRow?.version ?? 0,
              intervals:
                rows.find((a) => a.userId === actor.osuId)?.intervals ?? [],
            },
            roster: captain
              ? roster.map((m) => ({
                  userId: m.membership.userId,
                  username: m.username,
                  intervals:
                    rows.find((a) => a.userId === m.membership.userId)
                      ?.intervals ?? [],
                }))
              : [],
            summary: captain ? availabilitySummary(rows) : [],
            unreported: captain
              ? roster.filter(
                  (m) =>
                    !rows.some(
                      (a) =>
                        a.userId === m.membership.userId && a.intervals.length,
                    ),
                ).length
              : 0,
            sameStart: visible
              .filter(
                (v) =>
                  v.fixture.id !== f.id &&
                  f.status !== "cancelled" &&
                  v.fixture.status !== "cancelled" &&
                  f.scheduledAt &&
                  v.fixture.scheduledAt?.getTime() ===
                    f.scheduledAt.getTime() &&
                  ([f.homeTeamId, f.awayTeamId].some(
                    (id) =>
                      id &&
                      [v.fixture.homeTeamId, v.fixture.awayTeamId].includes(id),
                  ) ||
                    staffBookings.some(
                      (booking) =>
                        booking.fixtureId === f.id &&
                        staffBookings.some(
                          (other) =>
                            other.fixtureId === v.fixture.id &&
                            other.userId === booking.userId,
                        ),
                    )),
              )
              .map((v) => v.fixture.label),
            referees: referees.map((row) => row.userId),
            refereeNames: referees.map((row) => row.username),
            commentators: commentaryRows
              .filter((row) => row.fixtureId === f.id)
              .map((row) => row.userId),
            streamer: streamer?.userId ?? null,
            streamerName: streamer?.username ?? null,
          };
        }),
        requests: requests.map((r) => {
          const f = c.matches.find(
            (m) => m.fixture.id === r.fixtureId,
          )?.fixture;
          const live = f ? c.match(f) : null;
          const proposedAt = r.proposedAt.toISOString();
          const proposedTimes = scheduleProposalTimes(
            proposedAt,
            r.proposedTimes,
          );
          return {
            ...(c.admin
              ? { discordDelivery: deliveryByRequest.get(r.id) }
              : {}),
            id: r.id,
            fixtureId: r.fixtureId,
            label: r.label,
            basis: r.basis,
            proposedAt,
            proposedTimes,
            availableProposedTimes: proposedTimes.filter(
              (time) => Date.parse(time) > c.now,
            ),
            proposerId: r.proposerId,
            proposerName: name(r.proposerId),
            status: scheduleStatus(
              r.status,
              live?.eligible ?? false,
              r.basis,
              live?.basis ?? null,
              proposedAt,
              c.now,
              proposedTimes,
            ),
            version: r.version,
            decisionNote: r.decisionNote,
            updatedAt: r.updatedAt.toISOString(),
            canReview:
              c.admin &&
              actor.osuId !== r.basis.homeCaptainId &&
              actor.osuId !== r.basis.awayCaptainId,
            history: events
              .filter(
                (e) => e.requestId === r.id && e.action !== "notify_discord",
              )
              .map((e) => {
                const after = e.detail.after;
                const proposedAt =
                  after &&
                  typeof after === "object" &&
                  "proposedAt" in after &&
                  typeof after.proposedAt === "string"
                    ? after.proposedAt
                    : null;
                return {
                  id: e.id,
                  action: e.action,
                  actor:
                    e.actorId &&
                    (c.admin ||
                      [r.basis.homeCaptainId, r.basis.awayCaptainId].includes(
                        e.actorId,
                      ))
                      ? name(e.actorId)
                      : null,
                  at: e.createdAt.toISOString(),
                  proposedAt,
                  proposedTimes:
                    e.action === "propose" &&
                    after &&
                    typeof after === "object" &&
                    "proposedTimes" in after &&
                    Array.isArray(after.proposedTimes)
                      ? after.proposedTimes.filter(
                          (value): value is string =>
                            typeof value === "string" &&
                            Number.isFinite(Date.parse(value)),
                        )
                      : [],
                };
              }),
          };
        }),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
export type ScheduleWorkspace = Awaited<ReturnType<typeof scheduleWorkspace>>;
