import { TeamAvatar } from "@/components/team-avatar";
import { Avatar } from "@/components/avatar";
import styles from "@/components/section-hub.module.css";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { beatmapListCoverUrl } from "@/lib/beatmap-artwork";
import { cachedImageUrl } from "@/lib/osu-image-urls";
import { playerLeaderboard } from "@/lib/player-leaderboard";
import { seasonNumber } from "@/lib/player-timeline";
import type {
  BeatmapLeaderboardRow,
  CareerLeaderboardRow,
} from "@/lib/ranking-snapshot-model";
import { remotePage } from "@/lib/remote-page";
import { scheduleCommittedRankingRefresh } from "@/lib/next-revalidation";
import {
  beatmapLeaderboard,
  careerLeaderboard,
  teamLeaderboard,
} from "@/lib/saved-rankings";
import { formatStat } from "@/lib/stat-format";
import Image from "next/image";
import Link from "next/link";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Ranking") };
}

function teamSeasonLabel(season: string) {
  const number = seasonNumber(season);
  return number === null ? season : `S${number}`;
}

function compareCareerRows(
  left: CareerLeaderboardRow,
  right: CareerLeaderboardRow,
) {
  return (
    right.career.championships - left.career.championships ||
    right.career.runnerUps - left.career.runnerUps ||
    right.career.thirdPlaces - left.career.thirdPlaces ||
    right.career.seasons - left.career.seasons ||
    right.career.firstPlaces - left.career.firstPlaces ||
    right.career.secondPlaces - left.career.secondPlaces ||
    right.career.thirdPlaceMaps - left.career.thirdPlaceMaps ||
    right.career.mapsWon - left.career.mapsWon ||
    right.career.mapsLost - left.career.mapsLost ||
    left.osuId - right.osuId
  );
}

function compareBeatmapRows(
  left: BeatmapLeaderboardRow,
  right: BeatmapLeaderboardRow,
) {
  if (left.picks === null && right.picks !== null) return 1;
  if (left.picks !== null && right.picks === null) return -1;
  if (left.picks !== null && right.picks !== null && right.picks !== left.picks)
    return right.picks - left.picks;
  return right.plays - left.plays || left.beatmapId - right.beatmapId;
}

function ArrowIcon() {
  return (
    <svg
      className={styles.arrowIcon}
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

function DominancePreviewSvg() {
  return (
    <div className={styles.dominanceStage} aria-hidden="true">
      <svg className={styles.dominanceSvg} viewBox="0 0 320 132" fill="none">
        <g
          stroke="currentColor"
          strokeOpacity="0.24"
          strokeWidth="1.6"
          strokeLinecap="round"
        >
          <line x1="56" y1="68" x2="136" y2="38" />
          <line x1="56" y1="68" x2="134" y2="94" />
          <line x1="136" y1="38" x2="218" y2="44" />
          <line x1="136" y1="38" x2="134" y2="94" />
          <line x1="134" y1="94" x2="226" y2="96" />
          <line x1="218" y1="44" x2="274" y2="70" />
          <line x1="226" y1="96" x2="274" y2="70" />
          <line x1="218" y1="44" x2="226" y2="96" />
          <line x1="56" y1="68" x2="94" y2="24" />
          <line x1="136" y1="38" x2="94" y2="24" />
        </g>
        <g>
          <circle cx="94" cy="24" r="6" fill="#38bdf8" fillOpacity="0.88" />
          <circle cx="56" cy="68" r="10" fill="#00d3dd" fillOpacity="0.9" />
          <circle cx="136" cy="38" r="17" fill="#a855f7" fillOpacity="0.18" />
          <circle cx="136" cy="38" r="13" fill="#a855f7" fillOpacity="0.92" />
          <circle cx="134" cy="94" r="10.5" fill="#3b82f6" fillOpacity="0.88" />
          <circle cx="218" cy="44" r="12" fill="#ec4899" fillOpacity="0.9" />
          <circle cx="226" cy="96" r="8" fill="#f59e0b" fillOpacity="0.9" />
          <circle cx="274" cy="70" r="9.5" fill="#22c55e" fillOpacity="0.88" />
        </g>
      </svg>
    </div>
  );
}

async function RankingHubPage() {
  const tr = await getAppTranslations();
  const [performance, career, beatmaps, teams] = await Promise.all([
    playerLeaderboard(),
    careerLeaderboard(),
    beatmapLeaderboard(),
    teamLeaderboard(),
  ]);
  if (
    performance.state === "pending" ||
    career.state === "pending" ||
    teams.state === "pending" ||
    beatmaps.state === "pending"
  )
    scheduleCommittedRankingRefresh();

  const topPerformance =
    performance.state === "ready" ? performance.players.slice(0, 3) : [];
  const topCareer =
    career.state === "ready"
      ? [...career.players].sort(compareCareerRows).slice(0, 3)
      : [];
  const topBeatmaps =
    beatmaps.state === "ready"
      ? [...beatmaps.maps].sort(compareBeatmapRows).slice(0, 3)
      : [];

  const editionsCount = Math.max(
    performance.editions,
    career.editions,
    beatmaps.editions,
    teams.editions,
  );
  const playersCount =
    performance.state === "ready"
      ? performance.players.length
      : career.state === "ready"
        ? career.players.length
        : 0;
  const mapsCount = beatmaps.state === "ready" ? beatmaps.maps.length : 0;

  return (
    <div className={`container page ${styles.hubPage}`}>
      <div className={styles.hubHeader}>
        <PageHeading title={tr("Ranking")} />
        {(editionsCount > 0 || playersCount > 0 || mapsCount > 0) && (
          <div className={styles.hubHeaderMeta}>
            {editionsCount > 0 && (
              <span className={styles.metaPill}>
                {tr("{count} editions", { count: editionsCount })}
              </span>
            )}
            {playersCount > 0 && (
              <span className={styles.metaPill}>
                {tr("{count} players", { count: playersCount })}
              </span>
            )}
            {teams.teams.length > 0 && (
              <span className={styles.metaPill}>
                {tr("{count} teams", { count: teams.teams.length })}
              </span>
            )}
            {mapsCount > 0 && (
              <span className={styles.metaPill}>
                {tr("{count} maps", { count: mapsCount })}
              </span>
            )}
          </div>
        )}
      </div>

      <nav className={styles.rankingBento} aria-label={tr("Ranking")}>
        <section
          className={styles.bentoPanel}
          aria-labelledby="ranking-performance-heading"
        >
          <Link className={styles.cardHeader} href="/ranking/performance">
            <div className={styles.cardTitleGroup}>
              <span className={styles.iconBadge} aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 3v18h18" />
                  <path d="m19 9-5 5-4-4-3 3" />
                </svg>
              </span>
              <h2
                className={styles.cardHeading}
                id="ranking-performance-heading"
              >
                {tr("Performance")}
              </h2>
            </div>
            <div className={styles.cardHeaderEnd}>
              <span className={styles.specBadge}>{tr("MRA v4")}</span>
              <ArrowIcon />
            </div>
          </Link>

          {performance.state === "pending" ? (
            <p className={styles.emptyNote}>
              {tr("Leaderboard calculation pending")}
            </p>
          ) : topPerformance.length > 0 ? (
            <ol className={styles.rankList}>
              {topPerformance.map((player, index) => {
                const winRate =
                  player.winRate !== null && Number.isFinite(player.winRate)
                    ? `${Math.round(player.winRate * 100)}%`
                    : null;
                const mraText = formatStat(
                  player.appearances === 0 ? 0 : player.mra,
                  2,
                ).text;
                return (
                  <li key={player.osuId} className={styles.rankItem}>
                    <div className={styles.rankIdentity}>
                      <span className={styles.rankBadge} data-rank={index + 1}>
                        {index + 1}
                      </span>
                      <span className={styles.rankAvatar} aria-hidden="true">
                        <Avatar
                          osuId={player.osuId}
                          username={player.username}
                          avatarUrl={
                            performance.art.get(player.osuId)?.avatarUrl ??
                            undefined
                          }
                        />
                      </span>
                      <Link
                        className={styles.rankTitleLink}
                        prefetch={false}
                        href={`/players/${player.osuId}`}
                        title={player.username}
                      >
                        {player.username}
                      </Link>
                    </div>
                    <div className={styles.rankMetrics}>
                      {winRate && (
                        <span
                          className={styles.rankSubMetric}
                          title={tr("Win rate")}
                        >
                          {winRate}
                        </span>
                      )}
                      <span
                        className={styles.rankPrimaryMetric}
                        title={tr("MRA v4")}
                      >
                        {mraText}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className={styles.emptyNote}>{tr("No player statistics yet")}</p>
          )}
        </section>

        <section
          className={styles.bentoPanel}
          aria-labelledby="ranking-team-heading"
        >
          <Link className={styles.cardHeader} href="/ranking/team">
            <div className={styles.cardTitleGroup}>
              <span className={styles.iconBadge} aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <circle cx="9" cy="7" r="4" />
                  <path d="M2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M16 3a4 4 0 0 1 0 8m2 3a5 5 0 0 1 4 5v2" />
                </svg>
              </span>
              <h2 className={styles.cardHeading} id="ranking-team-heading">
                {tr("Teams")}
              </h2>
            </div>
            <div className={styles.cardHeaderEnd}>
              <span className={styles.specBadge}>{tr("MRA v4")}</span>
              <ArrowIcon />
            </div>
          </Link>
          {teams.state === "pending" ? (
            <p className={styles.emptyNote}>
              {tr("Leaderboard calculation pending")}
            </p>
          ) : teams.teams.length ? (
            <ol className={styles.rankList}>
              {teams.teams.slice(0, 3).map((team, index) => (
                <li key={`${team.slug}/${team.id}`} className={styles.rankItem}>
                  <div className={styles.rankIdentity}>
                    <span className={styles.rankBadge} data-rank={index + 1}>
                      {index + 1}
                    </span>
                    <span className={styles.rankAvatar}>
                      <TeamAvatar team={team} />
                    </span>
                    <div className={styles.rankTextGroup}>
                      <Link
                        className={styles.rankTitleLink}
                        prefetch={false}
                        href={`/tournaments/${team.slug}/teams/${team.id}`}
                        title={team.name}
                      >
                        {team.name}
                      </Link>
                      <span className={styles.rankSubtitle}>
                        {teamSeasonLabel(team.season)}
                      </span>
                    </div>
                  </div>
                  <div className={styles.rankMetrics}>
                    {team.winRate !== null && (
                      <span
                        className={styles.rankSubMetric}
                        title={tr("Win rate")}
                      >
                        {Math.round(team.winRate * 100)}%
                      </span>
                    )}
                    <span
                      className={styles.rankPrimaryMetric}
                      title={tr("MRA v4")}
                    >
                      {formatStat(team.mra, 2).text}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className={styles.emptyNote}>{tr("No team statistics yet")}</p>
          )}
        </section>

        <section
          className={styles.bentoPanel}
          aria-labelledby="ranking-career-heading"
        >
          <Link className={styles.cardHeader} href="/ranking/career">
            <div className={styles.cardTitleGroup}>
              <span className={styles.iconBadge} aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                  <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                  <path d="M4 22h16" />
                  <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                  <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                  <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
                </svg>
              </span>
              <h2 className={styles.cardHeading} id="ranking-career-heading">
                {tr("Career")}
              </h2>
            </div>
            <ArrowIcon />
          </Link>

          {career.state === "pending" ? (
            <p className={styles.emptyNote}>
              {tr("Leaderboard calculation pending")}
            </p>
          ) : topCareer.length > 0 ? (
            <ol className={styles.rankList}>
              {topCareer.map((player, index) => (
                <li key={player.osuId} className={styles.rankItem}>
                  <div className={styles.rankIdentity}>
                    <span className={styles.rankBadge} data-rank={index + 1}>
                      {index + 1}
                    </span>
                    <span className={styles.rankAvatar} aria-hidden="true">
                      <Avatar
                        osuId={player.osuId}
                        username={player.username}
                        avatarUrl={player.avatarUrl ?? undefined}
                      />
                    </span>
                    <Link
                      className={styles.rankTitleLink}
                      prefetch={false}
                      href={`/players/${player.osuId}`}
                      title={player.username}
                    >
                      {player.username}
                    </Link>
                  </div>
                  <div
                    className={styles.medalCluster}
                    aria-label={`${tr("Champion")} ${player.career.championships}, ${tr("Runner-up")} ${player.career.runnerUps}, ${tr("Third place")} ${player.career.thirdPlaces}`}
                  >
                    <span className={styles.medalStat} title={tr("Champion")}>
                      <span
                        className={styles.medalDot}
                        data-tier="gold"
                        aria-hidden="true"
                      />
                      {player.career.championships}
                    </span>
                    <span className={styles.medalStat} title={tr("Runner-up")}>
                      <span
                        className={styles.medalDot}
                        data-tier="silver"
                        aria-hidden="true"
                      />
                      {player.career.runnerUps}
                    </span>
                    <span
                      className={styles.medalStat}
                      title={tr("Third place")}
                    >
                      <span
                        className={styles.medalDot}
                        data-tier="bronze"
                        aria-hidden="true"
                      />
                      {player.career.thirdPlaces}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className={styles.emptyNote}>{tr("No career statistics yet")}</p>
          )}
        </section>

        <section
          className={styles.bentoPanel}
          aria-labelledby="ranking-beatmap-heading"
        >
          <Link className={styles.cardHeader} href="/ranking/beatmap">
            <div className={styles.cardTitleGroup}>
              <span className={styles.iconBadge} aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="9" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </span>
              <h2 className={styles.cardHeading} id="ranking-beatmap-heading">
                {tr("Beatmaps")}
              </h2>
            </div>
            <div className={styles.cardHeaderEnd}>
              <span className={styles.specBadge}>{tr("Picks")}</span>
              <ArrowIcon />
            </div>
          </Link>

          {beatmaps.state === "pending" ? (
            <p className={styles.emptyNote}>
              {tr("Leaderboard calculation pending")}
            </p>
          ) : topBeatmaps.length > 0 ? (
            <ol className={styles.rankList}>
              {topBeatmaps.map((map, index) => {
                const listCover = beatmapListCoverUrl(map.beatmapSetId);
                const accuracy =
                  map.averageAccuracy !== null &&
                  Number.isFinite(map.averageAccuracy)
                    ? `${(map.averageAccuracy * 100).toFixed(1)}%`
                    : null;
                return (
                  <li key={map.beatmapId} className={styles.rankItem}>
                    <div className={styles.rankIdentity}>
                      <span className={styles.rankBadge} data-rank={index + 1}>
                        {index + 1}
                      </span>
                      <span className={styles.rankThumb} aria-hidden="true">
                        {listCover && (
                          <Image
                            src={cachedImageUrl(listCover)}
                            alt=""
                            width={76}
                            height={40}
                            unoptimized
                          />
                        )}
                      </span>
                      <div className={styles.rankTextGroup}>
                        <a
                          className={styles.rankTitleLink}
                          href={`https://osu.ppy.sh/beatmaps/${map.beatmapId}`}
                          target="_blank"
                          rel="noreferrer"
                          title={map.title}
                        >
                          {map.title}
                        </a>
                        {map.difficulty && (
                          <span
                            className={styles.rankSubtitle}
                            title={map.difficulty}
                          >
                            {`[${map.difficulty}]`}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className={styles.rankMetrics}>
                      {accuracy && (
                        <span
                          className={styles.rankSubMetric}
                          title={tr("Average accuracy")}
                        >
                          {accuracy}
                        </span>
                      )}
                      <span
                        className={styles.rankPrimaryMetric}
                        title={map.picks !== null ? tr("Picks") : tr("Plays")}
                      >
                        {map.picks ?? map.plays}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className={styles.emptyNote}>
              {tr("No beatmap statistics yet")}
            </p>
          )}
        </section>

        <Link
          className={`${styles.bentoCardLink} ${styles.dominanceCard}`}
          href="/ranking/dominance"
        >
          <div className={styles.cardHeader}>
            <div className={styles.cardTitleGroup}>
              <span className={styles.iconBadge} aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="6" cy="6" r="3" />
                  <circle cx="18" cy="6" r="3" />
                  <circle cx="12" cy="18" r="3" />
                  <path d="M8.5 7.5 11 15.5" />
                  <path d="M15.5 7.5 13 15.5" />
                  <path d="M9 6h6" />
                </svg>
              </span>
              <h2 className={styles.cardHeading}>{tr("Dominance graph")}</h2>
            </div>
            <ArrowIcon />
          </div>
          <DominancePreviewSvg />
        </Link>
      </nav>
    </div>
  );
}

export default function RankingPage() {
  return remotePage(() => RankingHubPage());
}
