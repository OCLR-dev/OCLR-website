"use client";
import { Fragment, useState, type ReactNode } from "react";
import Link from "./pending-link";
import { useAppTranslations } from "@/i18n/shared";
import { beatmapListCoverUrl } from "@/lib/beatmap-artwork";
import { formatDate } from "@/lib/editions";
import { cachedImageUrl } from "@/lib/osu-image-urls";
import { fixedDecimal } from "@/lib/decimal-format";
import type {
  MatchDetailGame,
  MatchDetailScore,
  MatchDetails,
} from "@/lib/match-details-model";
import { modCategoryFromLabel } from "@/lib/mod-category";
import { displayMods, getModInfo } from "@/lib/mod-colors";
import { playGradeFor } from "@/lib/match-standouts-model";
import { gradeGradient, gradeInk } from "@/lib/grade-colors";
import { RATING_COLORS } from "@/lib/rating-colors";
import { MapCardBand } from "./map-card-band";
import { Avatar } from "./avatar";
import { InfoHint } from "./info-hint";
import { MatchRatings } from "./match-ratings";
import styles from "./match-details.module.css";
import playerStatsStyles from "./player-match-stats.module.css";

const hitColor = ([from, to]: readonly [string, string]) =>
  `light-dark(color-mix(in srgb, ${from} 52%, #000), color-mix(in srgb, ${to} 60%, #fff))`;

// Rank players inside their own lobby side: the table groups rows by red/blue
// (then other sides), and each group shows its highest score first.
function orderScoreRows(
  scores: readonly MatchDetailScore[],
  mpRecordOnly: boolean,
): MatchDetailScore[] {
  const groupRank = new Map<string, number>();
  for (const score of scores) {
    const group = score.lobbyTeam ?? "unrecorded";
    if (!groupRank.has(group)) groupRank.set(group, groupRank.size);
  }
  const shown = (score: MatchDetailScore) =>
    mpRecordOnly ? score.total : score.included ? score.effectiveTotal : null;
  return [...scores].sort((a, b) => {
    const group =
      groupRank.get(a.lobbyTeam ?? "unrecorded")! -
      groupRank.get(b.lobbyTeam ?? "unrecorded")!;
    if (group !== 0) return group;
    const left = shown(a);
    const right = shown(b);
    if (left === right) return 0;
    if (left === null) return 1;
    if (right === null) return -1;
    return right - left;
  });
}

function MapResultSummary({
  game,
  index,
  teamNames,
  timeZone,
  exhibition,
  mpRecordOnly,
  refereeWinnerIndex,
}: {
  game: MatchDetailGame;
  index: number;
  teamNames: readonly [string, string];
  timeZone: string;
  exhibition: boolean;
  mpRecordOnly: boolean;
  refereeWinnerIndex: number;
}) {
  const tr = useAppTranslations();
  const number = (value: number | null) =>
    value === null ? tr("Not recorded") : value.toLocaleString(tr.locale);
  const date = (value: string | null) =>
    value && Number.isFinite(Date.parse(value))
      ? formatDate(value, timeZone, tr.locale)
      : tr("Not finished");
  const elapsed =
    game.startTime && game.endTime
      ? Date.parse(game.endTime) - Date.parse(game.startTime)
      : NaN;
  const seconds =
    Number.isFinite(elapsed) && elapsed >= 0
      ? Math.round(elapsed / 1000)
      : null;
  const duration =
    seconds === null
      ? tr("Not finished")
      : seconds < 60
        ? tr("{count, plural, one {# second} other {# seconds}}", {
            count: seconds,
          })
        : tr("{count, plural, one {# minute} other {# minutes}}", {
            count: Math.round(seconds / 60),
          });
  const supplementTotals =
    mpRecordOnly && game.scores.some((score) => score.supplemented);
  const showTotals = game.included || supplementTotals || mpRecordOnly;
  const totals =
    mpRecordOnly || supplementTotals ? game.rawTotals : game.effectiveTotals;
  const [first, second] = totals;
  const complete = first !== null && second !== null;
  const higherTotalSide =
    complete && first !== second ? (first > second ? 0 : 1) : -1;
  const winner = mpRecordOnly
    ? refereeWinnerIndex
    : game.included
      ? higherTotalSide
      : -1;
  const sum = complete ? first + second : 0;
  // Emphasise the gap: split the bar by score^1.5 while the totals stay literal.
  const weightedHome = complete ? Math.pow(first!, 1.5) : 0;
  const weightedAway = complete ? Math.pow(second!, 1.5) : 0;
  const weightedSum = weightedHome + weightedAway;
  const homePct =
    weightedSum > 0
      ? Math.max(8, Math.min(92, (weightedHome / weightedSum) * 100))
      : 50;
  const margin = complete && first !== second ? Math.abs(first - second) : null;
  const marginLabel =
    margin !== null
      ? tr("Margin +{value}", { value: margin.toLocaleString(tr.locale) })
      : null;
  const slot = game.poolSlot;
  const slotMod = modCategoryFromLabel(slot?.slot);

  return (
    <div className={styles.mapSummary}>
      <header className={styles.mapHeader}>
        <div className={styles.mapContext}>
          <span className={styles.mapIndex}>
            {tr("Game {value0}", {
              value0: `#${index + 1} ${game.gameId}`,
            })}
          </span>
          {game.exMode && <span className="badge">{tr("EX mode")}</span>}
          <div className={styles.mapMeta}>
            <span className={styles.mapSettings}>
              <span className="sr-only">{tr("Settings")}: </span>
              {game.teamType ?? tr("Not recorded")} ·{" "}
              {game.scoringType ?? tr("Not recorded")}
            </span>
            <span className={styles.mapDuration}>
              <span className="sr-only">{tr("Start time")}: </span>
              {date(game.startTime)}
            </span>
            <span
              className={styles.mapDuration}
              title={`${date(game.startTime)} → ${date(game.endTime)}`}
            >
              <span className="sr-only">{tr("Game duration")}: </span>
              {duration}
            </span>
          </div>
          <span
            className={styles.mapStatus}
            data-included={!mpRecordOnly && game.included ? true : undefined}
            data-recorded={mpRecordOnly || undefined}
          >
            {mpRecordOnly
              ? tr("Recorded")
              : game.included
                ? exhibition
                  ? tr("Included in exhibition result")
                  : tr("validated_result")
                : tr("Invalidated")}
          </span>
        </div>
        <MapCardBand
          className={styles.mapBeatmap}
          id={`beatmap-${game.mpId}-${game.gameId}`}
          dataCategory={slotMod ?? ""}
          slot={
            slot?.slot ?? `${tr("MAP ")}${String(index + 1).padStart(2, "0")}`
          }
          title={game.beatmap?.title ?? tr("Beatmap unavailable")}
          artist={game.beatmap?.artist}
          difficulty={game.beatmap?.difficulty ?? tr("Not recorded")}
          beatmapId={game.beatmapId}
          setId={game.beatmap?.setId}
          openLabel={tr("osu! beatmap")}
          showMode={false}
          showStats={false}
        />
      </header>
      {(!mpRecordOnly ||
        supplementTotals ||
        refereeWinnerIndex !== -1 ||
        game.rawTotals.some((value) => value !== null)) && (
        <section
          className={styles.reviewedTotals}
          data-recorded={mpRecordOnly || undefined}
          data-excluded={showTotals ? undefined : "true"}
        >
          {mpRecordOnly && (
            <p className={`small muted ${styles.inferredTotalsLabel}`}>
              {tr("Inferred")}
            </p>
          )}
          {showTotals ? (
            <>
              <dl className={styles.teamTotals}>
                {teamNames.map((name, teamIndex) => (
                  <div
                    key={teamIndex}
                    data-side={teamIndex === 0 ? "home" : "away"}
                    className={
                      teamIndex === winner ? styles.winningTotal : undefined
                    }
                  >
                    <dt>
                      {name}
                      {teamIndex === winner && (
                        <span className={styles.winnerLabel}>
                          {tr("Winner")}
                        </span>
                      )}
                    </dt>
                    <dd>{number(totals[teamIndex])}</dd>
                  </div>
                ))}
              </dl>
              {complete && sum > 0 && (
                <div className={styles.h2hBar}>
                  {[styles.h2hBarHome, styles.h2hBarAway].map(
                    (className, teamIndex) => (
                      <div
                        key={teamIndex}
                        className={className}
                        data-loser={
                          winner !== -1 && teamIndex !== winner
                            ? "true"
                            : undefined
                        }
                        style={{
                          width: `${teamIndex === 0 ? homePct : 100 - homePct}%`,
                        }}
                      >
                        {teamIndex === higherTotalSide &&
                          marginLabel !== null && (
                            <span
                              className={styles.marginPill}
                              title={marginLabel}
                            >
                              {marginLabel}
                            </span>
                          )}
                      </div>
                    ),
                  )}
                  <span
                    className={playerStatsStyles.seam}
                    style={{ left: `${homePct}%` }}
                    aria-hidden="true"
                  >
                    <span className={playerStatsStyles.spark} />
                    <span className={playerStatsStyles.spark} />
                    <span className={playerStatsStyles.spark} />
                    <span className={playerStatsStyles.spark} />
                  </span>
                </div>
              )}
              {!mpRecordOnly && (!complete || first === second) ? (
                <p className="small muted">
                  {tr("Winner")}:{" "}
                  {complete ? tr("Approved tied map") : tr("Not recorded")}
                </p>
              ) : null}
            </>
          ) : (
            <p className={`muted ${styles.notApplicable}`}>
              {tr("Not applicable")}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

export function MatchDetailsView({
  details,
  slug,
  teams,
  timeZone,
  mpRecordOnly = false,
  excludedPlayerIds = [],
  ratingContent,
  bans = [],
  refereeGames = [],
}: {
  details: MatchDetails | null;
  slug: string;
  teams: { id: string; name: string; exhibition?: boolean }[];
  timeZone: string;
  mpRecordOnly?: boolean;
  excludedPlayerIds?: number[];
  ratingContent?: ReactNode;
  bans?: readonly {
    teamId: string;
    beatmapId: number;
    category: string;
    slot?: string;
    order?: number;
  }[];
  refereeGames?: readonly {
    beatmapId: number;
    category: string;
    winnerTeamId: string | null;
    exMode?: boolean;
  }[];
}) {
  const tr = useAppTranslations();
  const hitJudgements = [
    { key: "great", label: "300", colors: RATING_COLORS.blue },
    { key: "ok", label: "100", colors: RATING_COLORS.green },
    { key: "meh", label: "50", colors: RATING_COLORS.yellow },
    { key: "miss", label: tr("Miss"), colors: RATING_COLORS.red },
  ] as const;
  const [scoresOpen, setScoresOpen] = useState<boolean | null>(null);
  const exhibition = teams.some((t) => t.exhibition);
  const number = (value: number | null | undefined) =>
    value == null ? tr("Not recorded") : value.toLocaleString(tr.locale);
  const team = (id: string | null) =>
    teams.find((t) => t.id === id)?.name ?? tr("Unresolved");
  const refereeOutcomeFor = (game: MatchDetailGame) => {
    if (!mpRecordOnly || game.beatmapId === null) return undefined;
    const outcomes = refereeGames.filter(
      (outcome) => outcome.beatmapId === game.beatmapId,
    );
    return outcomes.length === 1 ? outcomes[0] : undefined;
  };
  if (!details)
    return (
      <section className="section-space stack">
        <h2>{tr("Scoreboard")}</h2>
        <p role="status" className="notice">
          {tr("Match details unavailable.")}
        </p>
      </section>
    );
  const wins = [0, 0];
  const scoresOpenFor = (game: MatchDetailGame) =>
    scoresOpen ?? (mpRecordOnly || game.included);
  const gamesWithScores = details.games.filter((game) => game.scores.length);
  const allScoresOpen =
    gamesWithScores.length > 0 && gamesWithScores.every(scoresOpenFor);
  const timelineGames = details.games.map((game) => {
    const [first, second] = mpRecordOnly
      ? game.rawTotals
      : game.effectiveTotals;
    const complete = first !== null && second !== null;
    const refereeOutcome = refereeOutcomeFor(game);
    const refereeWinnerIndex = refereeOutcome?.winnerTeamId
      ? details.teamIds.indexOf(refereeOutcome.winnerTeamId)
      : -1;
    const winnerIndex = mpRecordOnly
      ? refereeWinnerIndex
      : game.included && complete && first !== second
        ? first > second
          ? 0
          : 1
        : -1;
    if (winnerIndex !== -1) wins[winnerIndex]++;
    return {
      game,
      winnerIndex,
      homeWins: wins[0],
      awayWins: wins[1],
      margin: complete ? Math.abs(first - second) : null,
      refereeTied: refereeOutcome?.winnerTeamId === null,
    };
  });
  return (
    <>
      {!mpRecordOnly && (
        <section
          id="section-match-rating"
          className={styles.ratingCard}
          aria-label={tr("Match Rating")}
        >
          {exhibition ? (
            <p className="notice">
              {tr(
                "Exhibition results do not count toward official standings or career history.",
              )}
            </p>
          ) : details.rating ? (
            (ratingContent ?? (
              <MatchRatings
                details={details}
                teams={teams}
                slug={slug}
                excludedPlayerIds={excludedPlayerIds}
              />
            ))
          ) : (
            <p role="status" className="notice">
              {tr("Rating unavailable; approved score data needs review.")}
            </p>
          )}
        </section>
      )}
      <section
        className={`spaced ${styles.details}`}
        aria-labelledby="match-details-heading"
      >
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle} id="match-details-heading">
            {tr("Scoreboard")}
          </h2>
          {bans.length > 0 && (
            <div className={styles.sectionBans}>
              {details.teamIds.map((teamId, index) => {
                const teamBans = bans.filter((ban) => ban.teamId === teamId);
                return (
                  <span className={styles.banGroup} key={teamId}>
                    <span className={styles.banLabel}>
                      {index === 0
                        ? tr("red_bans_label")
                        : tr("blue_bans_label")}
                    </span>
                    {teamBans.length > 0 ? (
                      teamBans.map((ban, banIndex) => {
                        const slot = ban.slot ?? ban.category;
                        return (
                          <span
                            key={`${ban.beatmapId}:${banIndex}`}
                            className={styles.modBadge}
                            data-mod={modCategoryFromLabel(slot)}
                          >
                            {slot}
                          </span>
                        );
                      })
                    ) : (
                      <span className={styles.banNone}>—</span>
                    )}
                  </span>
                );
              })}
            </div>
          )}
        </div>
        {details.games.length > 0 && (
          <nav
            className={styles.timeline}
            aria-label={tr("Played maps timeline")}
          >
            {timelineGames.map(
              (
                {
                  game: g,
                  winnerIndex,
                  homeWins,
                  awayWins,
                  margin,
                  refereeTied,
                },
                i,
              ) => {
                const slotText = g.poolSlot?.slot ?? `#${i + 1}`;
                const slotMod = modCategoryFromLabel(g.poolSlot?.slot);
                const cover = beatmapListCoverUrl(g.beatmap?.setId);
                const winnerSide =
                  winnerIndex === 0
                    ? "home"
                    : winnerIndex === 1
                      ? "away"
                      : undefined;
                const showScore = mpRecordOnly
                  ? margin !== null
                  : g.included && margin !== null;
                const marginText =
                  margin === null
                    ? ""
                    : margin.toLocaleString("en-US").replaceAll(",", "'");
                const subText = mpRecordOnly
                  ? showScore
                    ? refereeTied
                      ? tr("Tied")
                      : tr("Recorded")
                    : (g.beatmap?.title ??
                      tr("Game {value0}", { value0: g.gameId }))
                  : !g.included
                    ? tr("Excluded")
                    : margin === null
                      ? tr("Not recorded")
                      : tr("Tied");
                return (
                  <a
                    key={`${g.mpId}:${g.gameId}`}
                    className={styles.timelineChip}
                    href={`#game-${g.gameId}`}
                    data-winner={winnerSide}
                    data-tied={
                      showScore && (mpRecordOnly ? refereeTied : margin === 0)
                        ? "true"
                        : undefined
                    }
                  >
                    <span
                      className={styles.timelineArt}
                      style={
                        cover
                          ? {
                              backgroundImage: `url("${cachedImageUrl(cover)}")`,
                            }
                          : undefined
                      }
                      aria-hidden="true"
                    />
                    <span className={styles.timelineTop}>
                      <span className={styles.modBadge} data-mod={slotMod}>
                        {`#${i + 1}`}
                      </span>
                      <span className={styles.modBadge} data-mod={slotMod}>
                        {slotText}
                      </span>
                    </span>
                    {showScore ? (
                      <>
                        <span className={styles.timelineScore}>
                          <span data-side="home">{homeWins}</span>
                          <span>-</span>
                          <span data-side="away">{awayWins}</span>
                        </span>
                        {winnerSide ? (
                          <span className={styles.timelineMargin}>
                            <span className="sr-only">
                              {tr("Winner")}:{" "}
                              {team(details.teamIds[winnerIndex])} ·{" "}
                              {tr("Margin +{value}", { value: marginText })}
                            </span>
                            <span
                              className={styles.timelineMarginValue}
                              aria-hidden="true"
                            >
                              <span className={styles.timelineTriangle}>
                                {winnerIndex === 0 ? "◀" : "▶"}
                              </span>
                              {marginText}
                            </span>
                          </span>
                        ) : (
                          <span className={styles.timelineNote}>{subText}</span>
                        )}
                      </>
                    ) : (
                      <span className={styles.timelineSub}>{subText}</span>
                    )}
                  </a>
                );
              },
            )}
          </nav>
        )}
      </section>
      <section
        className={`spaced ${styles.details}`}
        aria-labelledby="matchup-details-heading"
      >
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle} id="matchup-details-heading">
            {tr("round_section_title")}
          </h2>
          {gamesWithScores.length > 0 && (
            <button
              type="button"
              className={styles.scoresToggle}
              onClick={() => setScoresOpen(!allScoresOpen)}
            >
              {allScoresOpen
                ? tr("collapse_all_scores")
                : tr("expand_all_scores")}
            </button>
          )}
        </div>
        {!details.games.length && (
          <p>
            {mpRecordOnly
              ? tr("Match details unavailable.")
              : tr("No approved scored games available for rating.")}
          </p>
        )}
        {details.games.map((g, i) => {
          const refereeOutcome = refereeOutcomeFor(g);
          const refereeWinnerIndex = refereeOutcome?.winnerTeamId
            ? details.teamIds.indexOf(refereeOutcome.winnerTeamId)
            : -1;
          const topEffective = g.scores.reduce(
            (max, s) =>
              s.included && s.effectiveTotal !== null && s.effectiveTotal > max
                ? s.effectiveTotal
                : max,
            0,
          );
          const orderedScores = orderScoreRows(g.scores, mpRecordOnly);
          return (
            <article
              className={`panel ${styles.mapCard}`}
              id={`game-${g.gameId}`}
              key={`${g.mpId}:${g.gameId}`}
              data-excluded={!mpRecordOnly && !g.included ? "true" : undefined}
            >
              <MapResultSummary
                game={g}
                index={i}
                teamNames={[team(details.teamIds[0]), team(details.teamIds[1])]}
                timeZone={timeZone}
                exhibition={exhibition}
                mpRecordOnly={mpRecordOnly}
                refereeWinnerIndex={refereeWinnerIndex}
              />
              {g.rosterMapping && (
                <p className={`notice ${styles.cardNotice}`}>
                  {tr("Team mapping adjusted")}
                </p>
              )}
              {details.failedScorePolicy === "zero" &&
                g.scores.some(
                  (s) =>
                    s.included &&
                    s.passed === false &&
                    s.total !== null &&
                    s.total !== 0 &&
                    s.effectiveTotal === 0,
                ) && (
                  <p className={`notice ${styles.cardNotice}`}>
                    {tr("Failed scores counted as 0")}
                  </p>
                )}
              {!!g.withheldScores && (
                <p className={`notice ${styles.cardNotice}`}>
                  {tr("Player data incomplete")}
                </p>
              )}
              {!g.scores.length ? (
                <p className={styles.noScores}>
                  {tr("No public player scores available.")}
                </p>
              ) : (
                <details
                  className={styles.scoresDisclosure}
                  open={scoresOpenFor(g)}
                >
                  <summary>
                    {mpRecordOnly
                      ? tr("Player scores (MP recorded)")
                      : tr("Player scores")}
                  </summary>
                  <div
                    className="table-scroll"
                    role="region"
                    tabIndex={0}
                    aria-label={`${tr("Game {value0}", { value0: g.gameId })} · ${tr("Player scores; scroll horizontally")}`}
                  >
                    <table className={styles.scores}>
                      <thead>
                        <tr>
                          <th scope="col">{tr("Player")}</th>
                          <th scope="col">{tr("Score")}</th>
                          {g.scores.some(
                            (s) => (s.statisticsMultiplier ?? 1) !== 1,
                          ) && <th scope="col">{tr("Statistics score")}</th>}
                          <th scope="col">{tr("Accuracy")}</th>
                          <th scope="col">{tr("Combo")}</th>
                          <th scope="col">{tr("lobby_team_header")}</th>
                          <th scope="col">{tr("lobby_slot_header")}</th>
                          <th scope="col">{tr("Status")}</th>
                          <th scope="col">
                            <span className={styles.hitBreakdown}>
                              {hitJudgements.map(
                                ({ key, label, colors }, index) => (
                                  <Fragment key={key}>
                                    {index > 0 && (
                                      <span
                                        className={styles.hitSeparator}
                                        aria-hidden="true"
                                      >
                                        -
                                      </span>
                                    )}
                                    <span
                                      className={styles.hitCount}
                                      style={
                                        {
                                          "--hit-color": hitColor(colors),
                                        } as React.CSSProperties
                                      }
                                    >
                                      {label}
                                    </span>
                                  </Fragment>
                                ),
                              )}
                            </span>
                          </th>
                          <th scope="col">{tr("standout_mods")}</th>
                          <th scope="col">{tr("Grade")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {orderedScores.map((s, index) => {
                          const isTop =
                            !mpRecordOnly &&
                            g.included &&
                            topEffective > 0 &&
                            s.included &&
                            s.effectiveTotal === topEffective;
                          const grade = playGradeFor(g, s);
                          return (
                            <tr
                              key={`${s.osuId}:${index}`}
                              data-lobby-team={
                                s.lobbyTeam === "red" || s.lobbyTeam === "blue"
                                  ? s.lobbyTeam
                                  : undefined
                              }
                            >
                              <th scope="row">
                                <div className={styles.scorePlayer}>
                                  <span className={styles.scorePlayerAvatar}>
                                    <Avatar
                                      osuId={s.osuId}
                                      username={s.username}
                                    />
                                    {isTop && (
                                      <span className={styles.topScoreBadge}>
                                        {"TOP"}
                                      </span>
                                    )}
                                  </span>
                                  <div className={styles.scorePlayerName}>
                                    {exhibition ? (
                                      <a
                                        href={`https://osu.ppy.sh/users/${s.osuId}`}
                                        rel="noreferrer"
                                      >
                                        {s.username}
                                      </a>
                                    ) : (
                                      <Link
                                        href={`/players/${s.osuId}?edition=${slug}`}
                                      >
                                        {s.username}
                                      </Link>
                                    )}
                                    {s.mapping === "substitution" && (
                                      <span className="small">
                                        {tr("Substitute")}
                                      </span>
                                    )}
                                    {s.supplemented && (
                                      <InfoHint
                                        label={tr("score_supplement_title")}
                                        triggerClassName={
                                          styles.scoreSupplementBadge
                                        }
                                        panelClassName={
                                          styles.scoreSupplementPanel
                                        }
                                        trigger={
                                          <>
                                            <span>
                                              {tr("score_supplement_badge")}
                                            </span>
                                            <span
                                              className={
                                                styles.scoreSupplementMark
                                              }
                                              aria-hidden="true"
                                            >
                                              ?
                                            </span>
                                          </>
                                        }
                                      >
                                        <span
                                          className={
                                            styles.scoreSupplementTitle
                                          }
                                        >
                                          <svg
                                            width="12"
                                            height="12"
                                            viewBox="0 0 16 16"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="1.8"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            aria-hidden="true"
                                          >
                                            <circle cx="8" cy="8" r="6.2" />
                                            <path d="M8 7.2v3.6M8 4.8h.01" />
                                          </svg>
                                          <span>
                                            {tr("score_supplement_title")}
                                          </span>
                                        </span>
                                        <p
                                          className={styles.scoreSupplementBody}
                                        >
                                          {tr("score_supplement_tooltip")}
                                        </p>
                                      </InfoHint>
                                    )}
                                  </div>
                                </div>
                              </th>
                              <td className={styles.valueCell}>
                                <span className={styles.scoreCell}>
                                  {!mpRecordOnly &&
                                    s.included &&
                                    s.total !== s.effectiveTotal && (
                                      <InfoHint label={tr("score_review_note")}>
                                        {tr("original_score")}:{" "}
                                        {number(s.total)} ·{" "}
                                        {tr("Reviewed score")}:{" "}
                                        {number(s.effectiveTotal)}
                                      </InfoHint>
                                    )}
                                  {mpRecordOnly
                                    ? number(s.total)
                                    : s.included
                                      ? number(s.effectiveTotal)
                                      : tr("Not applicable")}
                                </span>
                              </td>
                              {g.scores.some(
                                (row) => (row.statisticsMultiplier ?? 1) !== 1,
                              ) && (
                                <td className={styles.valueCell}>
                                  {number(s.statisticsTotal)}
                                  {(s.statisticsMultiplier ?? 1) !== 1 && (
                                    <span className="small muted">{` · EZ × ${s.statisticsMultiplier}`}</span>
                                  )}
                                </td>
                              )}
                              <td className={styles.valueCell}>
                                {s.accuracy === null
                                  ? tr("Not recorded")
                                  : `${fixedDecimal(s.accuracy * 100)}%`}
                              </td>
                              <td className={styles.valueCell}>
                                {number(s.combo)}
                              </td>
                              <td>
                                <span className={styles.lobbyTeam}>
                                  {s.lobbyTeam === "blue"
                                    ? tr("Blue")
                                    : s.lobbyTeam === "red"
                                      ? tr("Red")
                                      : s.lobbyTeam === "none"
                                        ? tr("No team")
                                        : tr("Not recorded")}
                                </span>
                              </td>
                              <td>
                                {s.slot === null
                                  ? tr("Not recorded")
                                  : s.slot + 1}
                              </td>
                              <td>
                                {s.passed === null ? (
                                  tr("Not recorded")
                                ) : (
                                  <span
                                    className={styles.passBadge}
                                    data-passed={s.passed}
                                  >
                                    {s.passed ? tr("Pass") : tr("Fail")}
                                  </span>
                                )}
                              </td>
                              <td>
                                <span className={styles.hitBreakdown}>
                                  {hitJudgements.map(
                                    ({ key, colors }, index) => {
                                      const value = s.hits?.[key] ?? null;
                                      return (
                                        <Fragment key={key}>
                                          {index > 0 && (
                                            <span
                                              className={styles.hitSeparator}
                                              aria-hidden="true"
                                            >
                                              -
                                            </span>
                                          )}
                                          <span
                                            className={styles.hitCount}
                                            data-zero={
                                              value === 0 ? "true" : undefined
                                            }
                                            data-missing={
                                              value === null
                                                ? "true"
                                                : undefined
                                            }
                                            title={
                                              value === null
                                                ? tr("Not recorded")
                                                : undefined
                                            }
                                            aria-label={
                                              value === null
                                                ? tr("Not recorded")
                                                : undefined
                                            }
                                            style={
                                              value === null || value === 0
                                                ? undefined
                                                : { color: hitColor(colors) }
                                            }
                                          >
                                            {value === null
                                              ? "?"
                                              : number(value)}
                                          </span>
                                        </Fragment>
                                      );
                                    },
                                  )}
                                </span>
                              </td>
                              <td>
                                {!s.modsKnown ? (
                                  tr("Not recorded")
                                ) : (
                                  <span className={styles.modChipGroup}>
                                    {displayMods(
                                      s.mods.length ? s.mods : ["NM"],
                                    ).map(
                                      (mod, modIdx) => {
                                        const info = getModInfo(mod);
                                        return (
                                          <span
                                            key={`${mod}:${modIdx}`}
                                            className={styles.modChip}
                                            style={{
                                              background: info.bg,
                                              color: info.color,
                                            }}
                                            title={info.name}
                                          >
                                            {mod}
                                          </span>
                                        );
                                      },
                                    )}
                                  </span>
                                )}
                              </td>
                              <td>
                                {grade ? (
                                  <span
                                    className={styles.playGrade}
                                    style={{
                                      backgroundImage: gradeGradient(grade),
                                      color: gradeInk(grade),
                                    }}
                                    aria-label={`${tr("Grade")} ${grade}`}
                                  >
                                    {grade}
                                  </span>
                                ) : (
                                  <span className="muted">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </details>
              )}
            </article>
          );
        })}
      </section>
    </>
  );
}
