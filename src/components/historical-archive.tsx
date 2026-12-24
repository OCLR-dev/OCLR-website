import { withFrontendReadRequest } from "@/lib/next-frontend-request";
import { PageNotes } from "./page-notes";
import { MatchDetailsView } from "./match-details";
import { MatchRatingsSection } from "./match-ratings-section";
import matchHeroStyles from "./archive-match-hero.module.css";
import standingsStyles from "./historical-archive-standings.module.css";
import { publicArchiveStatistics } from "@/lib/archive-statistics-reads";
import { statisticsArchiveKey } from "@/lib/archive-statistics-key";
import { supportsArchiveStatistics } from "@/lib/archive-statistics-model";
import { getAppTranslations } from "@/i18n/server";
import { archivePoolMetadata } from "@/lib/archive-map-metadata";
import {
  archiveCompetitionArtwork,
  archivePoolListArtwork,
} from "@/lib/archive-pool-artwork";
import { attachArchiveDifficulties } from "@/lib/saved-difficulty";
import { catalogDifficulty } from "@/lib/difficulty-catalog";
import { archiveArtworkLookup } from "@/lib/archive-artwork";
import { archiveBracket } from "@/lib/archive-bracket";
import {
  readArchiveProgression,
  supportsArchiveProgression,
} from "@/lib/archive-progression";
import { sameHistoricalMatches } from "@/lib/archive-progression-display";
import { publicBracket } from "@/lib/brackets";
import { frontendConnection, frontendPlayers } from "@/lib/frontend-data";
import { historicalPlayerDirectorySeason } from "@/lib/historical-player-directory";
import {
  archiveEventMatches,
  archiveScheduleGroups,
} from "@/lib/archive-event-matches";
import { archiveMatchLabel } from "@/lib/archive-match-label";
import {
  publicMappoolHref,
  publicMappoolReferences,
  publicMatchHref,
  publicMatchReferences,
} from "@/lib/public-url-aliases";
import { mappoolDisplayName } from "@/lib/mappool-label";
import type { MappoolDeepLinkInput } from "@/lib/mappool-deep-link";
import { archiveStaff, archiveMatchStaffLabel } from "@/lib/archive-staff";
import { archivePlayerRoleLabel } from "@/lib/archive-player-role";
import {
  archiveStaffRoleTitles,
  groupArchiveStaff,
} from "@/lib/archive-staff-groups";
import { currentUser } from "@/lib/auth/user";
import { hasCapability } from "@/lib/auth/staff";
import { archivePreviews } from "@/lib/archive-preview";
import { remoteMode } from "@/lib/data-source";
import { formatDate, type Edition } from "@/lib/editions";
import {
  archiveCaptainIds,
  archiveWinner,
  historicalOverviewSummary,
  recordedArchiveMatch,
  type HistoricalArchive,
} from "@/lib/historical-archive";
import {
  historicalRulebook,
  historicalRulebookSeason,
} from "@/lib/historical-rulebooks";
import { HttpError } from "@/lib/http";
import { cachedDirectoryStatistics } from "@/lib/osu-profiles";
import {
  historicalPlayerModel,
  historicalTournamentOverview,
  publicEditionContext,
} from "@/lib/public-read-models";
import type { PublicPlayer } from "@/lib/read-api-contract";
import { publicDirectoryPlayer } from "@/lib/player-directory";
import { deriveS8Standings } from "@/lib/s8-standings";
import { hasS1FinalStandings } from "@/lib/s1-archive";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArchiveCompetition } from "./archive-competition";
import { ArchiveMappoolCollection } from "./archive-mappools";
import { ArchivePlayerSearch } from "./archive-player-search";
import { ArchiveRosterSources } from "./archive-source-records";
import { Avatar } from "./avatar";
import { PlayerCard } from "./player-card";
import { EventSchedule } from "./event-schedule";
import { DraftResultsExplorer } from "./draft-results-explorer";
import { RulesHandbook } from "./rules-handbook";
import { RulesSection } from "./rules-section";
import { PageHeading } from "./ui";
import { MappoolPageViewToggle } from "./mappool-view-toggle";

// Archive team IDs are the organizer's draft letters (team-a, team-b, ...).
function archiveTeamsInOrder(archive: HistoricalArchive) {
  return archive.teams.toSorted((a, b) =>
    a.id.localeCompare(b.id, "en", { numeric: true }),
  );
}

export type ArchiveSection =
  | "overview"
  | "teams"
  | "team"
  | "players"
  | "player"
  | "schedule"
  | "results"
  | "match"
  | "mappools"
  | "pool"
  | "bracket"
  | "draft"
  | "staff"
  | "rules"
  | "awards";
export async function historicalPage(
  slug: string,
  section: Exclude<ArchiveSection, "rules" | "results">,
  id?: string,
  statusFilter?: "all" | "recorded" | "unconfirmed",
  deepLink?: MappoolDeepLinkInput,
) {
  let edition: Edition;
  try {
    edition = remoteMode()
      ? (await (await import("@/lib/content")).getPublicEdition(slug))!
      : (await publicEditionContext(slug)).edition;
    if (!edition) notFound();
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) notFound();
    throw error;
  }
  return edition.archive ? (
    <HistoricalArchiveView
      edition={edition}
      archive={edition.archive}
      section={section}
      id={id}
      statusFilter={statusFilter}
      deepLink={deepLink}
    />
  ) : null;
}

const archiveSectionHeadings = new Set<ArchiveSection>([
  "players",
  "teams",
  "draft",
  "schedule",
  "mappools",
  "staff",
]);

/** Shared by private preview and published, edition-scoped historical pages. */
async function HistoricalArchiveContent({
  edition,
  archive: a,
  section = "overview",
  id,
  preview = false,
  statusFilter = "all",
  deepLink,
}: {
  edition: Edition;
  archive: HistoricalArchive;
  section?: ArchiveSection;
  id?: string;
  preview?: boolean;
  statusFilter?: "all" | "recorded" | "unconfirmed";
  deepLink?: MappoolDeepLinkInput;
}) {
  const tr = await getAppTranslations();
  const base = preview
    ? `/admin/tournaments/${edition.slug}/archive/preview`
    : `/tournaments/${edition.slug}`;
  const matchReferences = publicMatchReferences(
    a.matches.filter(recordedArchiveMatch),
  );
  const poolReferences = publicMappoolReferences(a.pools);
  const href = (section: string, id?: string) => {
    if (section === "mappools" && id) {
      return preview
        ? `${base}?section=mappools&pool=${encodeURIComponent(id)}`
        : publicMappoolHref(edition.slug, poolReferences.referenceFor(id));
    }
    if (!preview && section === "matches" && id)
      return publicMatchHref(edition.slug, matchReferences.referenceFor(id));
    return preview
      ? `${base}?section=${section}${id ? `&id=${encodeURIComponent(id)}` : ""}`
      : `${base}/${section}${id ? `/${id}` : ""}`;
  };
  // Published archive cards open the shared OCLR profile directly. The private
  // preview keeps its single-player archive section because the edition may
  // still be unpublished.
  const playerHref = (osuId: number) =>
    preview
      ? href("players", String(osuId))
      : `/players/${osuId}?edition=${edition.slug}`;
  const team = (id: string) => a.teams.find((t) => t.id === id)!;
  const player = (id: number) => a.players.find((p) => p.osuId === id)!;
  const teamLink = (id: string) => (
    <Link href={href("teams", id)}>{team(id).name}</Link>
  );
  const role = (
    p: Pick<HistoricalArchive["players"][number], "osuId" | "role" | "tier">,
  ) =>
    archivePlayerRoleLabel(
      a,
      a.players.find((saved) => saved.osuId === p.osuId) ?? p,
      tr,
    );
  const rosterCard = (
    p: HistoricalArchive["players"][number] | PublicPlayer,
    showTeam = true,
    countryCode?: string,
  ) => (
    <PlayerCard
      key={p.osuId}
      osuId={p.osuId}
      username={p.username}
      profileHref={playerHref(p.osuId)}
      roleCode={p.role}
      roleLabel={role(p)}
      badgesAboveName={section === "teams" || section === "team"}
      countryCode={countryCode}
      team={
        showTeam && ("teamId" in p ? p.teamId : p.team?.id)
          ? teamLink(("teamId" in p ? p.teamId : p.team?.id)!)
          : undefined
      }
    />
  );
  const roster = (
    members: (HistoricalArchive["players"][number] | PublicPlayer)[],
    showTeam = true,
    countries?: ReadonlyMap<number, string>,
  ) => (
    <ul className="archive-player-grid">
      {members.map((p) => rosterCard(p, showTeam, countries?.get(p.osuId)))}
    </ul>
  );
  const match = (m: HistoricalArchive["matches"][number]) => {
    const recorded = recordedArchiveMatch(m);
    const openedAt = m.roomOpenedAt ?? m.review?.startedAt;
    if (section === "match") {
      return (
        <article
          className={`archive-match ${matchHeroStyles.matchHero}`}
          key={m.id}
          data-recorded={recorded}
          data-forfeit={m.forfeitWinner !== undefined || undefined}
        >
          <header className={matchHeroStyles.heroTopBar}>
            <div className={matchHeroStyles.heroMetaLeft}>
              <span className={matchHeroStyles.stageBadge}>{m.stage}</span>
              <Link
                className={`text-link ${matchHeroStyles.matchLabelLink}`}
                href={href("matches", m.id)}
              >
                {archiveMatchLabel(a, m)}
              </Link>
              <span
                className={matchHeroStyles.statusBadge}
                data-recorded={recorded || undefined}
              >
                {recorded ? tr("Recorded results") : tr("Unconfirmed records")}
              </span>
            </div>
            <div className={matchHeroStyles.heroTimeGroup}>
              <span>
                {m.scheduledAt
                  ? formatDate(m.scheduledAt, edition.timeZone, tr.locale)
                  : tr("Not recorded")}
              </span>
              {openedAt && (
                <span>
                  {tr("MP room opened")} ·{" "}
                  {formatDate(openedAt, edition.timeZone, tr.locale)}
                </span>
              )}
            </div>
          </header>

          <div className={matchHeroStyles.heroBody}>
            {archiveMatchLabel(a, m) !== m.label && (
              <p className={matchHeroStyles.subLabel}>{m.label}</p>
            )}

            <div
              className={`archive-scoreboard ${matchHeroStyles.heroScoreboard}`}
            >
              {[m.teamA, m.teamB].map((teamId, i) => {
                const won = archiveWinner(m) === i;
                return (
                  <div
                    className={`archive-score-team ${matchHeroStyles.heroTeam}`}
                    key={teamId}
                    data-side={i === 0 ? "home" : "away"}
                    data-winner={won || undefined}
                  >
                    <div className={matchHeroStyles.heroTeamIdentity}>
                      <span className={matchHeroStyles.heroTeamName}>
                        {teamLink(teamId)}
                        {won && (
                          <span className="sr-only">{tr(" (winner)")}</span>
                        )}
                      </span>
                      {won && (
                        <span
                          className={matchHeroStyles.winnerPill}
                          aria-hidden="true"
                        >
                          {tr("Winner")}
                        </span>
                      )}
                    </div>
                    <strong>
                      {m.forfeitWinner !== undefined
                        ? won
                          ? tr("Winner")
                          : tr("Forfeit")
                        : ((preview && m.review?.status === "pending"
                            ? m.review.workingScore
                            : m.score)?.[i] ?? "—")}
                    </strong>
                  </div>
                );
              })}
            </div>

            {(m.mpUrls.length > 0 || m.vodUrl) && (
              <div className={matchHeroStyles.heroLinksRow}>
                {m.mpUrls.map((url, i) => (
                  <a
                    className={matchHeroStyles.heroLinkPill}
                    key={url}
                    href={url}
                    rel="noreferrer"
                  >
                    {"MP "}
                    {i + 1} {"↗"}
                  </a>
                ))}
                {m.vodUrl && (
                  <a
                    className={matchHeroStyles.heroLinkPill}
                    href={m.vodUrl}
                    rel="noreferrer"
                  >
                    {tr("Watch replay")} {"↗"}
                  </a>
                )}
              </div>
            )}

            {!recorded && (
              <p className="muted small archive-unconfirmed">
                {m.review
                  ? `${tr("Unconfirmed records")} · ${m.review.workingScore?.join(" : ") ?? "—"}`
                  : tr(
                      "Schedule record only; completion and result are not confirmed.",
                    )}
              </p>
            )}

            <dl className={matchHeroStyles.metaGrid}>
              {(
                [
                  [
                    tr("Referee"),
                    archiveMatchStaffLabel(a, "referee", m.referee),
                    undefined,
                  ],
                  [
                    tr("Streamer"),
                    archiveMatchStaffLabel(a, "streamer", m.streamer),
                    undefined,
                  ],
                  [
                    tr("Commentators"),
                    archiveMatchStaffLabel(a, "commentators", m.commentators),
                    undefined,
                  ],
                  [tr("Red bans"), m.bansA, "red"],
                  [tr("Blue bans"), m.bansB, "blue"],
                ] as const
              ).map(([label, value, ban]) => (
                <div
                  key={label}
                  className={matchHeroStyles.metaCell}
                  data-ban={ban}
                >
                  <dt>{label}</dt>
                  <dd>{value ?? tr("Not recorded")}</dd>
                </div>
              ))}
            </dl>
          </div>
        </article>
      );
    }
    return (
      <article
        className="archive-match"
        key={m.id}
        data-recorded={recorded}
        data-forfeit={m.forfeitWinner !== undefined || undefined}
      >
        <header className="archive-match-meta">
          <Link className="text-link" href={href("matches", m.id)}>
            {archiveMatchLabel(a, m)}
          </Link>
          <span>{m.stage}</span>
          <span className="muted small">
            {m.scheduledAt
              ? formatDate(m.scheduledAt, edition.timeZone, tr.locale)
              : tr("Not recorded")}
          </span>
        </header>
        {openedAt && (
          <p className="muted small">
            {tr("MP room opened")} ·{" "}
            {formatDate(openedAt, edition.timeZone, tr.locale)}
          </p>
        )}
        <div className="archive-scoreboard">
          {[m.teamA, m.teamB].map((teamId, i) => {
            const won = archiveWinner(m) === i;
            return (
              <div
                className="archive-score-team"
                key={teamId}
                data-winner={won || undefined}
              >
                <span>
                  {teamLink(teamId)}
                  {won && <span className="sr-only">{tr(" (winner)")}</span>}
                </span>
                <strong>
                  {m.forfeitWinner !== undefined
                    ? won
                      ? tr("Winner")
                      : tr("Forfeit")
                    : ((preview && m.review?.status === "pending"
                        ? m.review.workingScore
                        : m.score)?.[i] ?? "—")}
                </strong>
              </div>
            );
          })}
        </div>
        <footer className="archive-match-footer">
          <span className="small muted">
            {recorded ? tr("Recorded results") : tr("Unconfirmed records")}
          </span>
          <div className="archive-match-links">
            {m.mpUrls.map((url, i) => (
              <a className="text-link" key={url} href={url} rel="noreferrer">
                MP {i + 1}
              </a>
            ))}
            {m.vodUrl && (
              <a className="text-link" href={m.vodUrl} rel="noreferrer">
                {tr("Watch replay")}
              </a>
            )}
          </div>
        </footer>
        {!recorded && (
          <p className="muted small archive-unconfirmed">
            {m.review
              ? `${tr("Unconfirmed records")} · ${m.review.workingScore?.join(" : ") ?? "—"}`
              : tr(
                  "Schedule record only; completion and result are not confirmed.",
                )}
          </p>
        )}
      </article>
    );
  };
  function rulesContent() {
    const rules = historicalRulebook(a, edition.rules);
    if (!rules && a.sourceFacts?.some((f) => f.category === "rules")) {
      notes = a.sourceFacts
        .filter((f) => f.category === "rules")
        .map((f, i) => (
          <p key={i}>
            {f.label} · {f.source}
          </p>
        ));
      return (
        <div className="stack">
          {a.sourceFacts
            .filter((f) => f.category === "rules")
            .map((f, i) => (
              <section key={i}>
                <h3>{f.label}</h3>
                <p>{f.text}</p>
              </section>
            ))}
        </div>
      );
    }
    return rules ? (
      <>
        <p className="rules-version muted small">
          {rules.version ? (
            <>
              {tr("Version ")}
              {rules.version} ·{" "}
            </>
          ) : null}
          {rules.sections.length} {tr("sections")}
        </p>
        <RulesHandbook
          sections={rules.sections}
          cover={rules.cover}
          archiveSeason={historicalRulebookSeason(rules)}
        />
      </>
    ) : (
      <p className="muted">{tr("Not recorded")}</p>
    );
  }
  async function competitionBracket() {
    const remote = remoteMode();
    const version =
      remote && supportsArchiveProgression(edition.slug)
        ? (await frontendConnection()).contractVersion
        : null;
    const remoteProgression =
      Number(/^1\.(\d+)\./.exec(version ?? "")?.[1] ?? 0) >= 29;
    const details = (id: string) => href("matches", id);
    const bracket = archiveBracket(
      a,
      details,
      remote
        ? remoteProgression
          ? null
          : undefined
        : await readArchiveProgression(edition.slug),
    );
    if (bracket && remoteProgression && !preview) {
      const saved = await publicBracket(edition.slug);
      const incoming = saved?.groups.find(
        (g) => g.showAdvancement && g.id === "match-path",
      );
      const index = bracket.groups.findIndex((g) => g.id === "match-path");
      if (
        incoming &&
        saved?.source.url === a.sourceUrl &&
        index !== -1 &&
        sameHistoricalMatches(bracket.groups[index], incoming)
      )
        bracket.groups[index] = incoming;
    }
    return bracket;
  }
  function competition(
    bracket: Awaited<ReturnType<typeof competitionBracket>>,
  ) {
    const displays = a.pools.map((pool) =>
      archivePoolMetadata(pool, a.editionSlug),
    );
    // Decorative cards use saved metadata so results never wait on osu! API calls.
    const artworkSetIds = Object.assign(
      {},
      ...displays.map((stage) => stage.setIds),
    ) as Record<number, number>;
    const rules = historicalRulebook(a, edition.rules);
    const derived =
      rules && historicalRulebookSeason(rules) === "8"
        ? deriveS8Standings(a)
        : null;
    const standings =
      derived ??
      [...a.standings].sort(
        (x, y) =>
          x.group.localeCompare(y.group) ||
          (x.rank ?? Infinity) - (y.rank ?? Infinity),
      );
    if (bracket)
      for (const group of bracket.groups) {
        if (group.id === "match-path") group.label = tr("Match path");
        const labels = group.showAdvancement
          ? new Map([
              ["Winners bracket", tr("Winners bracket")],
              ["Losers bracket", tr("Losers bracket")],
              ["Winners bracket final", tr("Winners bracket final")],
              ["Losers bracket final", tr("Losers bracket final")],
              ["Grand final", tr("Grand final")],
            ])
          : null;
        for (const round of group.rounds) {
          const roundNumber =
            group.showAdvancement && /^Round (\d+)$/.exec(round.label);
          round.label = roundNumber
            ? tr("Round {value0}", { value0: Number(roundNumber[1]) })
            : (labels?.get(round.label) ?? round.label);
          for (const match of round.matches) {
            match.label = archiveMatchLabel(a, match);
            if (match.note) match.note = labels?.get(match.note) ?? match.note;
            if (
              a.matches.find((m) => m.id === match.id)?.forfeitWinner !==
              undefined
            )
              match.note = [match.note, tr("Forfeit")]
                .filter(Boolean)
                .join(" · ");
          }
        }
      }
    notes = [
      derived && (
        <p key="standings">
          {tr(
            "Calculated from recorded group results: wins, then map difference. This is a derived order, not an official archived ranking. Equal values share a rank; incomplete or ambiguous groups await review.",
          )}
        </p>
      ),
    ];
    const finalRanks = hasS1FinalStandings(a);
    const standingsContent = standings.length ? (
      <section className={standingsStyles.standingsCard}>
        <div className={standingsStyles.standingsHead}>
          <h2>{finalRanks ? tr("Final standings") : tr("Group standings")}</h2>
        </div>
        <div
          className={`table-scroll ${standingsStyles.tableFrame}`}
          tabIndex={0}
          role="region"
          aria-label={title}
        >
          <table className={standingsStyles.table}>
            <thead>
              <tr>
                {!finalRanks && <th>{tr("Group")}</th>}
                <th>{tr("Rank")}</th>
                <th className={standingsStyles.teamCol}>{tr("Team")}</th>
                {derived && <th>{tr("Played")}</th>}
                <th>{tr("Wins")}</th>
                <th>{tr("Losses")}</th>
                <th>{tr("Maps won")}</th>
                <th>{tr("Maps lost")}</th>
                {derived && <th>{tr("Map difference")}</th>}
              </tr>
            </thead>
            <tbody>
              {standings.map((s) => {
                const numericRank =
                  typeof s.rank === "number"
                    ? s.rank
                    : typeof s.rank === "string" && /^[123]$/.test(s.rank)
                      ? Number(s.rank)
                      : undefined;
                const podium =
                  numericRank === 1 || numericRank === 2 || numericRank === 3
                    ? numericRank
                    : undefined;
                const hasRank = s.rank !== null && s.rank !== undefined;
                const diffVal =
                  "mapDifference" in s && typeof s.mapDifference === "number"
                    ? s.mapDifference
                    : null;
                const diffTone =
                  diffVal === null
                    ? undefined
                    : diffVal > 0
                      ? "pos"
                      : diffVal < 0
                        ? "neg"
                        : "zero";
                return (
                  <tr key={s.teamId} data-rank={podium}>
                    {!finalRanks && (
                      <td>
                        <span className={standingsStyles.groupPill}>
                          {s.group}
                        </span>
                      </td>
                    )}
                    <td className={standingsStyles.rankCell}>
                      {hasRank ? (
                        <>
                          {s.rank}
                          {"tied" in s && s.tied ? ` · ${tr("Tied")}` : ""}
                        </>
                      ) : (
                        <span className={standingsStyles.statusPill}>
                          {"status" in s
                            ? s.status === "review"
                              ? tr("Awaiting review")
                              : tr("Incomplete results")
                            : tr("Not recorded")}
                        </span>
                      )}
                    </td>
                    <td className={standingsStyles.teamCol}>
                      {teamLink(s.teamId)}
                    </td>
                    {"played" in s && <td>{s.played}</td>}
                    <td className={standingsStyles.winsCol}>{s.wins}</td>
                    <td>{s.losses}</td>
                    <td>{s.mapsWon}</td>
                    <td>{s.mapsLost}</td>
                    {"mapDifference" in s && (
                      <td
                        className={standingsStyles.diffCell}
                        data-diff={diffTone}
                      >
                        {diffVal !== null && diffVal > 0
                          ? `+${diffVal}`
                          : s.mapDifference}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    ) : undefined;
    return (
      <ArchiveCompetition
        stageArtwork={archiveCompetitionArtwork(
          a,
          bracket,
          displays.map((stage) => stage.pool),
          artworkSetIds,
        )}
        bracket={bracket}
        captainIds={archiveCaptainIds(a)}
        teamUrls={Object.fromEntries(
          a.teams.map((t) => [t.id, href("teams", t.id)]),
        )}
        standings={finalRanks ? undefined : standingsContent}
        finalStandings={finalRanks ? standingsContent : undefined}
      />
    );
  }
  let notes: React.ReactNode;
  let content;
  let title = edition.name;
  if (section === "overview") {
    const { counts, keyVisual: visual } = historicalTournamentOverview(
      edition,
      a,
    );
    const statistics = !preview && supportsArchiveStatistics(edition.slug);
    let scores = 0;
    if (statistics) {
      try {
        scores = (await publicArchiveStatistics(edition.slug)).plays.length;
      } catch {
        scores = 0;
      }
    }
    const metrics = [
      {
        key: "teams",
        label: tr("Teams"),
        count: counts.teams,
        href: href("teams"),
      },
      {
        key: "players",
        label: tr("Players"),
        count: counts.players,
        href: href("players"),
      },
      {
        key: "matches",
        label: tr("Matches"),
        count: counts.results,
        href: href("schedule"),
      },
      {
        key: "mappools",
        label: tr("Pools"),
        count: counts.pools,
        href: href("mappools"),
      },
      {
        key: "scores",
        label: tr("Statistics"),
        count: scores,
        href: statistics ? href("statistics") : undefined,
      },
    ];
    content = (
      <>
        {/* eslint-disable-next-line @next/next/no-css-tags -- Keep the overview CSS in the same stylesheet group as the shared page styles. */}
        <link
          rel="stylesheet"
          href="/appearance-styles/archive-overview.css"
          precedence="site-pages"
        />
        <div
          className={`archive-overview-summary${visual ? " has-visual" : ""}`}
        >
          {visual && (
            <div className="archive-key-visual">
              <Image
                src={visual.src}
                alt={tr("{value0} key visual", { value0: edition.name })}
                width={visual.width}
                height={visual.height}
                unoptimized
              />
            </div>
          )}
          <dl className="archive-counts">
            {metrics.map(({ key, label, count, href: to }) => (
              <div
                key={key}
                className="archive-count"
                data-link={to ? "" : undefined}
              >
                <dt>{label}</dt>
                <dd>
                  {to ? (
                    <Link href={to} aria-label={`${label} ${count}`}>
                      {count}
                    </Link>
                  ) : (
                    count
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <RulesSection titleId="archive-rules-title">
          <h2 id="archive-rules-title">{tr("Tournament rules")}</h2>
          {rulesContent()}
        </RulesSection>
        {preview && (
          <nav
            className={standingsStyles.previewNav}
            aria-label={tr("Archive sections")}
          >
            {[
              ["teams", tr("Teams")],
              ["players", tr("Players")],
              ["schedule", tr("Schedule")],
              ["mappools", tr("Mappools")],
              ["draft", tr("Draft results")],
              ["staff", tr("Staff")],
            ].map(([path, label]) => (
              <Link
                key={path}
                className={standingsStyles.previewChip}
                href={href(path)}
              >
                {label}
              </Link>
            ))}
          </nav>
        )}
      </>
    );
  } else if (section === "staff") {
    title = tr("Staff");
    const groups = groupArchiveStaff(archiveStaff(a));
    const roleTitles = archiveStaffRoleTitles(tr);
    content = groups.length ? (
      <div className="archive-staff stack">
        {groups.map(({ key, members }) => (
          <section key={key}>
            <h2>{roleTitles.get(key) ?? key}</h2>
            <ul className="public-staff-list">
              {members.map((person, index) => (
                <li key={`${person.osuId}-${index}`}>
                  {person.osuId ? (
                    <Avatar osuId={person.osuId} username={person.names[0]} />
                  ) : (
                    <div className="avatar" aria-hidden="true">
                      <span>{person.names[0].slice(0, 2)}</span>
                    </div>
                  )}
                  <div>
                    <h3>
                      {person.osuId ? (
                        <a
                          className="context-link"
                          href={`https://osu.ppy.sh/users/${person.osuId}`}
                          rel="noreferrer"
                        >
                          {person.names.join(" · ")}
                        </a>
                      ) : (
                        person.names.join(" · ")
                      )}
                    </h3>
                    {!preview && person.osuId && (
                      <Link
                        className="context-link small"
                        href={`/players/${person.osuId}#historical-staff-history`}
                        prefetch={false}
                        aria-label={tr("OCLR profile for {username}", {
                          username: person.names[0],
                        })}
                      >
                        {tr("OCLR profile")}
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    ) : (
      <p className="muted">{tr("Not recorded")}</p>
    );
  } else if (section === "teams" || section === "team") {
    const teams =
      section === "team"
        ? a.teams.filter((t) => t.id === id)
        : archiveTeamsInOrder(a);
    if (!teams.length) notFound();
    const teamIds = new Set(teams.map((team) => team.id));
    const countries =
      !preview && !remoteMode()
        ? (
            await cachedDirectoryStatistics(
              a.players
                .filter((p) => p.teamId && teamIds.has(p.teamId))
                .map((p) => p.osuId),
            ).catch(() => null)
          )?.countries
        : undefined;
    title = section === "team" ? teams[0].name : tr("Teams");
    content = (
      <div className="stack">
        {teams.map((t) => (
          <section className="archive-team-section" key={t.id}>
            {section === "teams" && <h2>{teamLink(t.id)}</h2>}
            {roster(
              a.players.filter((p) => p.teamId === t.id),
              false,
              countries,
            )}
            <ArchiveRosterSources archive={a} teamId={t.id} />
          </section>
        ))}
      </div>
    );
  } else if (
    section === "players" &&
    historicalPlayerDirectorySeason(edition.slug)
  ) {
    const players = preview
      ? historicalPlayerModel(edition, a, {
          kind: "historical_archive",
          revision: null,
          updatedAt: null,
          capturedOn: a.capturedOn,
        })
      : (await frontendPlayers(edition.slug, "", true)).rows;
    title = tr("Players");
    content = (
      <ArchivePlayerSearch
        listOnly
        players={players.map((p) => ({
          id: p.osuId,
          name: p.username,
          aliases: p.previousUsernames,
          teams: [],
          roles: [],
          rank: p.statistics.globalRank,
          pp: p.statistics.pp,
          otr: p.currentRatings?.otr ?? undefined,
          sip: p.currentRatings?.sip ?? undefined,
          etx: p.currentRatings?.etx ?? undefined,
          profileHref: playerHref(p.osuId),
        }))}
      />
    );
  } else if (section === "players" || section === "player") {
    const allPlayers = historicalPlayerModel(edition, a, {
      kind: "historical_archive",
      revision: null,
      updatedAt: null,
      capturedOn: a.capturedOn,
    });
    const players =
      section === "player"
        ? allPlayers.filter((p) => String(p.osuId) === id)
        : allPlayers;
    if (!players.length && section === "player") notFound();
    const aliases = preview
      ? []
      : remoteMode()
        ? (await frontendPlayers(edition.slug)).rows.flatMap((p) =>
            (p.previousUsernames ?? []).map((username) => ({
              osuId: p.osuId,
              username,
            })),
          )
        : await (
            await import("@/lib/player-identity")
          ).visiblePlayerNames(players.map((p) => p.osuId));
    title = section === "player" ? players[0].username : tr("Players");
    content = (
      <>
        {section === "players" ? (
          <ArchivePlayerSearch
            teamOrder={archiveTeamsInOrder(a).map((team) => team.id)}
            players={players.map((p) => ({
              ...publicDirectoryPlayer(
                p,
                aliases
                  .filter((n) => n.osuId === p.osuId)
                  .map((n) => n.username),
              ),
              roleLabel: role(p),
              roleCode: p.role,
              profileHref: playerHref(p.osuId),
              teamName: p.team?.name,
              teamHref: p.team ? href("teams", p.team.id) : undefined,
            }))}
          />
        ) : (
          roster(players)
        )}
        {section === "player" && (
          <>
            <Link
              prefetch={false}
              className="context-link"
              href={`/players/${players[0].osuId}?edition=${edition.slug}`}
            >
              {tr("OCLR profile")} →
            </Link>
            <a
              href={`https://osu.ppy.sh/users/${players[0].osuId}`}
              rel="noreferrer"
            >
              {tr("osu! profile")}
            </a>
          </>
        )}
        {section === "players" && (
          <ArchiveRosterSources archive={a} />
        )}
      </>
    );
  } else if (["schedule", "results", "match"].includes(section)) {
    const matchId = id && !preview ? matchReferences.resolve(id) : id;
    const matches = a.matches
      .filter((m) => preview || recordedArchiveMatch(m))
      .filter((m) =>
        section === "match"
          ? m.id === matchId
          : section !== "results" || recordedArchiveMatch(m),
      )
      .sort((x, y) => {
        const at = (m: typeof x) =>
          m.roomOpenedAt ?? m.review?.startedAt ?? m.scheduledAt;
        return (
          (at(x) ? Date.parse(at(x)!) : Infinity) -
            (at(y) ? Date.parse(at(y)!) : Infinity) || x.id.localeCompare(y.id)
        );
      });
    if (section === "match" && !matches.length) notFound();
    title =
      section === "match"
        ? archiveMatchLabel(a, matches[0])
        : tr("Matches & results");
    const statistics =
      section === "match" &&
      !preview &&
      supportsArchiveStatistics(edition.slug) &&
      (process.env.DATABASE_URL || remoteMode())
        ? await publicArchiveStatistics(edition.slug, matchId)
        : null;
    const details =
      statistics?.archiveKey === statisticsArchiveKey(a)
        ? (statistics.matchDetails.find((m) => m.fixtureId === matchId)
            ?.details ??
          null)
        : null;
    const bracket = section === "match" ? null : await competitionBracket();
    content =
      section === "match" ? (
        <>
          {match(matches[0])}
          {!preview && (
            <MatchDetailsView
              details={details}
              slug={edition.slug}
              teams={a.teams}
              timeZone={edition.timeZone}
              ratingContent={
                details ? (
                  <MatchRatingsSection
                    details={details}
                    slug={edition.slug}
                    teams={a.teams}
                  />
                ) : undefined
              }
            />
          )}
        </>
      ) : (
        <EventSchedule
          key={statusFilter}
          edition={edition.slug}
          heading={false}
          reviewMode={preview}
          initialStatus={statusFilter}
          timeZone={edition.timeZone}
          competition={competition(bracket)}
          summaryGroups={archiveScheduleGroups(a, bracket)}
          phases={[...new Set(matches.map((m) => m.stage))].map((stage) => ({
            id: stage,
            label: stage,
          }))}
          matches={archiveEventMatches(
            a,
            matches,
            href,
            edition.timeZone,
            tr.locale,
            (name, id) => mappoolDisplayName(tr, name, id),
          )}
        />
      );
  } else if (section === "mappools" || section === "pool") {
    const poolId = id && !preview ? poolReferences.resolve(id) : id;
    const pool =
      a.pools.find((p) => p.id === poolId) ??
      (section === "pool" ? undefined : a.pools[0]);
    if (section === "pool" && !pool) notFound();
    const pools =
      pool && !preview && !remoteMode()
        ? (await attachArchiveDifficulties(a)).pools
        : a.pools;
    const displays = pools.map((stage) =>
      archivePoolMetadata(stage, a.editionSlug),
    );
    const display = displays.find((stage) => stage.pool.id === pool?.id);
    const savedSetIds = Object.assign(
      {},
      ...displays.map((stage) => stage.setIds),
    ) as Record<number, number>;
    const artwork = display
      ? await archiveArtworkLookup(
          displays.flatMap((stage) =>
            stage.pool.maps
              .flatMap((m) => [m.beatmapId, m.originalId ?? null])
              .filter(
                (id) =>
                  id !== null &&
                  !savedSetIds[id] &&
                  !stage.missingBeatmapIds.includes(id),
              ),
          ),
        )
      : null;
    const artworkSetIds = { ...artwork?.setIds, ...savedSetIds };
    const manager =
      pool && !preview && !remoteMode() && process.env.DATABASE_URL
        ? await currentUser()
        : null;
    title = tr("Mappools");
    content =
      pool && display ? (
        <ArchiveMappoolCollection
          manageCacheFor={
            manager &&
            (await hasCapability(manager, "manage_mappools", a.editionSlug))
              ? a.editionSlug
              : undefined
          }
          previews={preview ? undefined : await archivePreviews(a)}
          initialPoolId={id ? pool.id : undefined}
          deepLink={deepLink}
          pools={displays.map((display) => ({
            urlName: preview ? undefined : display.pool.name,
            pool: {
              ...display.pool,
              name: mappoolDisplayName(tr, display.pool.name, display.pool.id),
              maps: display.pool.maps.map((m) => ({
                ...m,
                difficultySnapshot:
                  m.difficultySnapshot ?? catalogDifficulty(m.beatmapId),
              })),
            },
            missingBeatmapIds: [
              ...display.missingBeatmapIds,
              ...(artwork?.missingBeatmapIds ?? []),
            ],
          }))}
          artworkSetIds={artworkSetIds}
          stages={displays.map(({ pool: stage }) => ({
            id: stage.id,
            name: mappoolDisplayName(tr, stage.name, stage.id),
            artwork: archivePoolListArtwork(stage, artworkSetIds),
          }))}
        />
      ) : (
        <p className="notice">{tr("No mappools recorded.")}</p>
      );
  } else if (section === "bracket") {
    title = tr("Bracket");
    content = competition(await competitionBracket());
  } else if (section === "draft") {
    title = tr("Draft results");
    const vicePlayers =
      edition.slug === "s3"
        ? a.players.filter((p) => p.sourceRole === "VICE")
        : [];
    if (a.draftMode === "final-tiers")
      notes = (
        <p>{tr("Final Tier allocations; selection order was not recorded.")}</p>
      );

    const historicalRosters = a.teams
      .map((t) => {
        const members = a.players
          .filter((p) => p.teamId === t.id && p.role !== "coach")
          .sort((x, y) => {
            const xOrder =
              x.role === "captain" ? 0 : x.tier != null ? x.tier : 99;
            const yOrder =
              y.role === "captain" ? 0 : y.tier != null ? y.tier : 99;
            return xOrder - yOrder || x.username.localeCompare(y.username);
          })
          .map((p) => ({
            osuId: p.osuId,
            username: p.username,
            href: playerHref(p.osuId),
            tier:
              p.role === "captain"
                ? 0
                : p.role === "player" && p.tier != null && p.tier > 0
                  ? p.tier
                  : undefined,
            roleLabel:
              p.role === "captain" ||
              (p.role === "player" && p.tier != null && p.tier > 0)
                ? undefined
                : role(p),
          }));
        return {
          teamId: t.id,
          teamName: t.name,
          teamHref: href("teams", t.id),
          members,
        };
      })
      .filter((r) => r.members.length > 0);

    if (a.draftMode === "final-tiers") {
      const tiers = [
        ...new Set(
          a.players
            .filter((p) => p.role === "player" && p.tier !== null)
            .map((p) => p.tier!),
        ),
      ].sort((x, y) => x - y);
      const tierGroups = [
        ...tiers.map((tier) => ({
          key: `tier-${tier}`,
          title: `Tier ${tier}`,
          tier,
          members: a.players
            .filter((p) => p.role === "player" && p.tier === tier)
            .map((p) => {
              const t = p.teamId ? team(p.teamId) : undefined;
              return {
                osuId: p.osuId,
                username: p.username,
                href: playerHref(p.osuId),
                teamId: t?.id,
                teamName: t?.name,
                teamHref: t ? href("teams", t.id) : undefined,
              };
            }),
        })),
        ...(vicePlayers.length > 0
          ? [
              {
                key: "vice",
                title: role(vicePlayers[0]),
                members: vicePlayers.map((p) => {
                  const t = p.teamId ? team(p.teamId) : undefined;
                  return {
                    osuId: p.osuId,
                    username: p.username,
                    href: playerHref(p.osuId),
                    teamId: t?.id,
                    teamName: t?.name,
                    teamHref: t ? href("teams", t.id) : undefined,
                  };
                }),
              },
            ]
          : []),
      ];
      content = (
        <DraftResultsExplorer
          rosters={historicalRosters}
          tierGroups={tierGroups}
          defaultTab="picks"
        />
      );
    } else {
      content = (
        <DraftResultsExplorer
          rosters={historicalRosters}
          picks={a.picks.map((pick) => {
            const participant = player(pick.osuId);
            const t = team(pick.teamId);
            return {
              id: `${pick.round}:${pick.pick}:${pick.osuId}`,
              round: pick.round,
              position: pick.pick,
              player: participant,
              playerHref: playerHref(participant.osuId),
              teamId: t.id,
              teamName: t.name,
              teamHref: href("teams", t.id),
            };
          })}
          defaultTab="picks"
        />
      );
    }
  } else if (section === "rules") {
    title = tr("Rules");
    content = rulesContent();
  } else {
    title = tr("Historical statistics");
    content = <p className="muted">{tr("Not recorded")}</p>;
  }
  return (
    <div
      className={`historical-archive stack${section === "mappools" || section === "pool" ? " archive-pool-page" : ""}${section === "overview" ? " archive-overview-page" : ""}`}
    >
      <PageHeading
        className={
          !preview && archiveSectionHeadings.has(section)
            ? "archive-section-heading"
            : undefined
        }
        eyebrow={tr("Historical archive")}
        title={title}
        info={section === "mappools" ? <MappoolPageViewToggle /> : undefined}
      >
        {section === "overview"
          ? historicalOverviewSummary(edition.summary, tr)
          : undefined}
      </PageHeading>
      {preview && <p className="notice">{tr("Private archive preview")}</p>}
      {section !== "overview" && preview && (
        <Link className="text-link" href={base}>
          {tr("Archive overview")}
        </Link>
      )}
      {content}
      <PageNotes>{notes}</PageNotes>
    </div>
  );
}

export function HistoricalArchiveView(
  props: Parameters<typeof HistoricalArchiveContent>[0],
) {
  return withFrontendReadRequest(() => HistoricalArchiveContent(props));
}
