import Link from "next/link";
import type { AppTranslator } from "@/i18n/translate";
import { createUtcOffsetFormatter } from "@/lib/edition-time";
import { formatDate } from "@/lib/editions";
import type { FixtureWorkspace } from "@/lib/fixture-reads";
import { fixtureSlot } from "@/lib/fixture-views";
import { formatGroupDisplayName, GROUP_TONE_COUNT } from "@/lib/group-tone";
import type { MappoolWorkspace } from "@/lib/mappool-reads";
import type { StreamingWorkspace } from "@/lib/streaming-workspace";
import type { staffTeams } from "@/lib/team-reads";
import styles from "./tournament-dashboard-summary.module.css";

type Fixture = FixtureWorkspace["fixtures"][number];
type Stream = StreamingWorkspace["fixtures"][number];

function sourceLabel(
  source: string,
  outcome: string | null,
  tr: AppTranslator,
) {
  return outcome === "loser"
    ? tr("Loser of {value0}", { value0: source })
    : tr("Winner of {value0}", { value0: source });
}

function fixtureTeam(
  workspace: FixtureWorkspace,
  match: Fixture,
  side: "home" | "away",
  tr: AppTranslator,
) {
  const slot = fixtureSlot(workspace, match, side);
  if (slot.teamId) return slot.label;
  if (slot.sourceMatchId) {
    const source = workspace.fixtures.find((f) => f.id === slot.sourceMatchId);
    if (source) return sourceLabel(source.label, slot.kind, tr);
  }
  return match.groupSeeds?.[side] ? slot.label : tr("Team TBD");
}

function streamTeam(slot: Stream["home"], tr: AppTranslator) {
  return (
    slot.name ??
    (slot.source ? sourceLabel(slot.source, slot.outcome, tr) : tr("Team TBD"))
  );
}

type MatchSummary = {
  id: string;
  label: string;
  round?: string;
  group?: { name: string; tone?: number };
  home: string;
  away: string;
};

function fixtureSummary(
  workspace: FixtureWorkspace,
  fixture: Fixture,
  tr: AppTranslator,
): MatchSummary {
  const round = workspace.rounds.find(
    ({ round }) => round.id === fixture.roundId,
  );
  const groups =
    round?.stage === "group"
      ? workspace.stages.find((stage) => stage.id === round.round.stageId)
          ?.groupConfiguration?.groups
      : undefined;
  const index =
    groups?.findIndex(
      (group) =>
        fixture.homeTeamId &&
        fixture.awayTeamId &&
        group.teamIds.includes(fixture.homeTeamId) &&
        group.teamIds.includes(fixture.awayTeamId),
    ) ?? -1;
  const group = groups?.[index];
  const labelParts = fixture.label.split(" · ");
  return {
    id: fixture.id,
    label:
      group && labelParts.length > 1 && labelParts[0] === group.name
        ? labelParts.slice(1).join(" · ")
        : fixture.label,
    round: round?.round.name,
    group: group
      ? {
          name: formatGroupDisplayName(group.name, (name) =>
            tr("Group {name}", { name }),
          ),
          tone: workspace.canViewAll ? index % GROUP_TONE_COUNT : undefined,
        }
      : undefined,
    home: fixtureTeam(workspace, fixture, "home", tr),
    away: fixtureTeam(workspace, fixture, "away", tr),
  };
}

function streamSummary(stream: Stream, tr: AppTranslator): MatchSummary {
  return {
    id: stream.id,
    label: stream.label,
    round: stream.roundName,
    home: streamTeam(stream.home, tr),
    away: streamTeam(stream.away, tr),
  };
}

function MatchBadge({ group, label }: Pick<MatchSummary, "group" | "label">) {
  return (
    <span className={styles.matchBadge}>
      {group ? (
        <span className={styles.groupBadge} data-group-tone={group.tone}>
          {group.name} {label}
        </span>
      ) : (
        <span>{label}</span>
      )}
    </span>
  );
}

function scheduledMatches<
  T extends { status: string; scheduledAt: Date | string | null },
>(rows: T[], now: number) {
  return rows
    .flatMap((row) => {
      if (row.status !== "scheduled" || !row.scheduledAt) return [];
      const at = new Date(row.scheduledAt);
      return at.getTime() >= now ? [{ row, at }] : [];
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

export function TournamentDashboardSummary({
  base,
  teams,
  pools,
  fixtures,
  streams,
  canReviewResults,
  timeZone,
  tr,
  now,
}: {
  base: string;
  teams:
    | Pick<
        Awaited<ReturnType<typeof staffTeams>>["teams"][number],
        "id" | "name" | "identityPublished"
      >[]
    | null;
  pools: MappoolWorkspace | null;
  fixtures: FixtureWorkspace | null;
  streams: StreamingWorkspace | null;
  canReviewResults: boolean;
  timeZone: string;
  tr: AppTranslator;
  now: number;
}) {
  if (!teams && !pools && !fixtures && !streams) return null;
  const fixtureTimes = scheduledMatches(
    fixtures?.fixtures.filter((f) => f.result?.state !== "approved") ?? [],
    now,
  );
  const streamTimes = scheduledMatches(
    streams?.fixtures.filter((f) => !f.completed) ?? [],
    now,
  );
  const upcoming = fixtures
    ? fixtureTimes.slice(0, 4).map(({ row, at }) => ({
        ...fixtureSummary(fixtures, row, tr),
        at,
      }))
    : streamTimes.slice(0, 4).map(({ row, at }) => ({
        ...streamSummary(row, tr),
        at,
      }));
  const [next, ...following] = upcoming;
  const nextFixture = fixtureTimes[0]?.row;
  const nextStream = streams?.fixtures.find(
    (fixture) => fixture.id === next?.id,
  );
  const nextPool = nextFixture?.mappoolId
    ? (pools?.pools.find((p) => p.id === nextFixture.mappoolId) ??
      fixtures?.pools.find((p) => p.id === nextFixture.mappoolId))
    : null;
  const formatOffset = createUtcOffsetFormatter(timeZone);
  const offsets = new Set(following.map(({ at }) => formatOffset(at)));
  const shortDate = new Intl.DateTimeFormat(tr.locale, {
    timeZone,
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const weekEnd = now + 7 * 24 * 60 * 60 * 1000;
  const tasks: {
    title: string;
    matches: { match: MatchSummary; href: string; date: Date | null }[];
  }[] = [];
  if (fixtures && canReviewResults) {
    tasks.push({
      title: tr("Results to review"),
      matches: fixtures.fixtures
        .filter((f) => f.result?.state === "submitted")
        .map((f) => ({
          match: fixtureSummary(fixtures, f, tr),
          href: `${base}/matches/${f.id}`,
          date: null,
        })),
    });
  }
  if (fixtures?.canManage) {
    tasks.push({
      title: tr("Referee needed in the next 7 days"),
      matches: fixtureTimes
        .filter(
          ({ row, at }) => !row.refereeIds.length && at.getTime() < weekEnd,
        )
        .map(({ row, at }) => ({
          match: fixtureSummary(fixtures, row, tr),
          href: `${base}/matches#match-${row.id}`,
          date: at,
        })),
    });
  }
  if (streams?.canManage && streams.operational) {
    const fixtureById = new Map(
      fixtures?.fixtures.map((fixture) => [fixture.id, fixture]),
    );
    const upcomingBroadcasts = streamTimes.filter(
      ({ at }) => at.getTime() < weekEnd,
    );
    const broadcastMatches = (needsAssignment: (row: Stream) => boolean) =>
      upcomingBroadcasts
        .filter(({ row }) => needsAssignment(row))
        .map(({ row, at }) => {
          const fixture = fixtureById.get(row.id);
          return {
            match:
              fixtures && fixture
                ? fixtureSummary(fixtures, fixture, tr)
                : streamSummary(row, tr),
            href: `${base}/matches/${row.id}#broadcast`,
            date: at,
          };
        });
    tasks.push(
      {
        title: tr("Streamer needed in the next 7 days"),
        matches: broadcastMatches((row) => !row.assignment),
      },
      {
        title: tr("Commentators needed in the next 7 days"),
        matches: broadcastMatches((row) => !row.commentators.length),
      },
    );
  }
  const assignments = [
    ...(nextFixture
      ? [
          {
            label: tr("Referees"),
            names: nextFixture.referees.map((referee) => referee.username),
          },
        ]
      : []),
    ...(nextStream
      ? [
          {
            label: tr("Streamer"),
            names: nextStream.assignment
              ? [nextStream.assignment.username]
              : [],
          },
          {
            label: tr("Commentators"),
            names: nextStream.commentators.map(
              (commentator) => commentator.username,
            ),
          },
        ]
      : []),
  ];
  const publishedPools = pools?.pools.filter((p) => p.publishedAt).length ?? 0;
  return (
    <div className={styles.summary}>
      {(fixtures || streams) && (
        <div className={styles.board}>
          <section
            className={`${styles.box} ${styles.next}`}
            id="next"
            aria-labelledby="dashboard-next-title"
          >
            <div className={styles.top}>
              <h2 id="dashboard-next-title">{tr("Next match")}</h2>
              {next && (
                <time className={styles.date} dateTime={next.at.toISOString()}>
                  {formatDate(next.at, timeZone, tr.locale)}
                </time>
              )}
            </div>
            {next ? (
              <>
                <p className={styles.eyebrow}>
                  {next.round && next.round !== next.label && (
                    <span>{next.round}</span>
                  )}
                  <MatchBadge group={next.group} label={next.label} />
                </p>
                <Link
                  href={`${base}/matches/${next.id}`}
                  className={styles.match}
                >
                  <span>{next.home}</span>{" "}
                  <span className={styles.vs}>{tr("vs")}</span>{" "}
                  <span>{next.away}</span>
                </Link>
                {(assignments.length > 0 || nextPool) && (
                  <dl>
                    {assignments.map(({ label, names }) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd data-unassigned={!names.length || undefined}>
                          {names.length ? names.join(", ") : tr("Unassigned")}
                        </dd>
                      </div>
                    ))}
                    {(nextPool || (nextFixture && !nextFixture.mappoolId)) && (
                      <div>
                        <dt>{tr("Associated mappool")}</dt>
                        <dd>{nextPool?.name ?? tr("None")}</dd>
                      </div>
                    )}
                  </dl>
                )}
              </>
            ) : (
              <p className="muted">{tr("No upcoming matches scheduled.")}</p>
            )}
          </section>
          {tasks.length > 0 && (
            <section
              className={`${styles.box} ${styles.tasks}`}
              id="tasks"
              aria-labelledby="dashboard-tasks-title"
            >
              <div className={styles.top}>
                <h2 id="dashboard-tasks-title">{tr("Action items")}</h2>
                <span className={styles.caption}>
                  {tr("{count, plural, one {# task} other {# tasks}}", {
                    count: tasks.reduce(
                      (total, task) => total + task.matches.length,
                      0,
                    ),
                  })}
                </span>
              </div>
              {tasks.map(({ title, matches }) =>
                matches.length ? (
                  <details
                    className={styles.task}
                    key={title}
                    open={matches.length <= 3}
                  >
                    <summary>
                      {title}
                      <b>{matches.length}</b>
                    </summary>
                    <ul>
                      {matches.map(({ match, href, date }) => (
                        <li key={match.id}>
                          <Link href={href}>
                            <span className={styles.taskContext}>
                              {date && (
                                <time dateTime={date.toISOString()}>
                                  {shortDate.format(date)}
                                </time>
                              )}
                              <MatchBadge
                                group={match.group}
                                label={match.label}
                              />
                            </span>
                            <span>
                              {match.home} {tr("vs")} {match.away}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : (
                  <div className={styles.task} key={title}>
                    <span>{title}</span>
                    <b>0</b>
                  </div>
                ),
              )}
            </section>
          )}
          {next && (
            <section
              className={`${styles.box} ${styles.schedule}`}
              id="schedule"
              aria-labelledby="dashboard-schedule-title"
            >
              <div className={styles.top}>
                <h2 id="dashboard-schedule-title">{tr("Upcoming schedule")}</h2>
                {offsets.size === 1 && (
                  <span className={styles.caption}>
                    {formatOffset(following[0].at)}
                  </span>
                )}
              </div>
              {following.length ? (
                <ul>
                  {following.map((match) => (
                    <li key={match.id} className={styles.row}>
                      <time dateTime={match.at.toISOString()}>
                        {offsets.size > 1
                          ? formatDate(match.at, timeZone, tr.locale)
                          : shortDate.format(match.at)}
                      </time>
                      <Link href={`${base}/matches/${match.id}`}>
                        {match.home} {tr("vs")} {match.away}
                      </Link>
                      <small>
                        <MatchBadge group={match.group} label={match.label} />
                      </small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">{tr("No further matches scheduled.")}</p>
              )}
            </section>
          )}
        </div>
      )}
      {(pools || teams) && (
        <section
          className={styles.resources}
          id="resources"
          aria-labelledby="dashboard-resources-title"
        >
          <h2 id="dashboard-resources-title">{tr("Tournament resources")}</h2>
          <div className={styles.resgrid}>
            {pools && (
              <Link className={styles.box} href={`${base}/mappools`}>
                <div className={styles.top}>
                  <h3>{tr("Mappools")}</h3>
                  <b>{pools.pools.length}</b>
                </div>
                <p>
                  {tr("{count} published", { count: publishedPools })} ·{" "}
                  {tr("{count, plural, one {# draft} other {# drafts}}", {
                    count: pools.pools.length - publishedPools,
                  })}
                </p>
              </Link>
            )}
            {teams && (
              <Link className={styles.box} href={`${base}/teams`}>
                <div className={styles.top}>
                  <h3>{tr("Teams")}</h3>
                  <b>{teams.length}</b>
                </div>
                <p>
                  {tr("{count} published", {
                    count: teams.filter((team) => team.identityPublished)
                      .length,
                  })}
                </p>
              </Link>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
