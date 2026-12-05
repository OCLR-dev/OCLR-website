"use client";
import { useState } from "react";
import Link from "./pending-link";
import { useAppTranslations } from "@/i18n/shared";
import { beatmapListCoverUrl } from "@/lib/beatmap-artwork";
import { formatDate } from "@/lib/editions";
import { cachedImageUrl } from "@/lib/osu-image-urls";
import { mappoolDisplayName } from "@/lib/mappool-label";
import type { MatchDetailGame, MatchDetails } from "@/lib/match-details-model";
import { modCategoryFromLabel } from "@/lib/mod-category";
import { PlayerRatings } from "./player-ratings";
import styles from "./match-details.module.css";

function MapResultSummary({
  game,
  index,
  slug,
  teamNames,
  timeZone,
  exhibition,
  historical,
  mpRecordOnly,
}: {
  game: MatchDetailGame;
  index: number;
  slug: string;
  teamNames: readonly [string, string];
  timeZone: string;
  exhibition: boolean;
  historical: boolean;
  mpRecordOnly: boolean;
}) {
  const tr = useAppTranslations();
  const number = (value: number | null) =>
    value === null ? tr("Not recorded") : value.toLocaleString(tr.locale);
  const date = (value: string | null) =>
    value ? formatDate(value, timeZone, tr.locale) : tr("Not recorded");
  const [first, second] = game.effectiveTotals;
  const complete = first !== null && second !== null;
  const winner =
    game.included && complete && first !== second
      ? first > second
        ? 0
        : 1
      : -1;
  const sum = complete ? first + second : 0;
  const homePct =
    sum > 0 ? Math.max(8, Math.min(92, (first! / sum) * 100)) : 50;
  const margin = complete && first !== second ? Math.abs(first - second) : null;
  const slot = game.poolSlot;
  const slotMod = modCategoryFromLabel(slot?.slot);

  return (
    <div className={styles.mapSummary}>
      <header className={styles.mapHeader}>
        <div className={styles.mapContext}>
          <span className={styles.mapIndex}>
            {tr("MAP ")}
            {String(index + 1).padStart(2, "0")}
          </span>
          {slot && (
            <Link
              className={`${styles.modBadge} ${styles.poolSlot}`}
              data-mod={slotMod}
              href={`/tournaments/${slug}/mappools?pool=${encodeURIComponent(slot.poolId)}#${encodeURIComponent(slot.anchor)}`}
            >
              <strong>{slot.slot}</strong>{" "}
              {historical
                ? mappoolDisplayName(tr, slot.poolName, slot.poolId)
                : slot.poolName}{" "}
              <span aria-hidden="true">↗</span>
            </Link>
          )}
          {game.exMode && <span className="badge">{tr("EX mode")}</span>}
          {!mpRecordOnly && (
            <span
              className={styles.mapStatus}
              data-included={game.included || undefined}
            >
              {game.included
                ? exhibition
                  ? tr("Included in exhibition result")
                  : tr("Included in official result")
                : exhibition
                  ? tr("Excluded from exhibition result")
                  : tr("Excluded from official result")}
            </span>
          )}
        </div>
        <div className={styles.mapTitleRow}>
          <div className={styles.mapTitleBlock}>
            <h3>
              {game.beatmap?.artist ? `${game.beatmap.artist} — ` : ""}
              {game.beatmap?.title ?? tr("Beatmap unavailable")}
            </h3>
            <div className={styles.mapContext}>
              <span className={styles.diffChip}>
                {game.beatmap?.difficulty ?? tr("Not recorded")}
              </span>
            </div>
          </div>
          {game.beatmapId && (
            <a
              className={styles.beatmapLink}
              href={`https://osu.ppy.sh/beatmaps/${game.beatmapId}`}
              rel="noreferrer"
            >
              {tr("osu! beatmap")} ↗
            </a>
          )}
        </div>
      </header>
      {!mpRecordOnly && (
        <section className={styles.reviewedTotals}>
          <div className={styles.reviewedHeader}>
            <h4>{tr("Reviewed totals")}</h4>
            {game.included && margin !== null && (
              <span className={styles.marginPill}>
                {tr("Margin +{value}", {
                  value: margin.toLocaleString(tr.locale),
                })}
              </span>
            )}
          </div>
          {game.included ? (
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
                    <dd>{number(game.effectiveTotals[teamIndex])}</dd>
                  </div>
                ))}
              </dl>
              {complete && sum > 0 && (
                <div className={styles.h2hBar} aria-hidden="true">
                  <div
                    className={styles.h2hBarHome}
                    style={{ width: `${homePct}%` }}
                  />
                  <div
                    className={styles.h2hBarAway}
                    style={{ width: `${100 - homePct}%` }}
                  />
                </div>
              )}
              {!complete || first === second ? (
                <p className="small muted">
                  {tr("Winner")}:{" "}
                  {complete ? tr("Approved tied map") : tr("Not recorded")}
                </p>
              ) : null}
            </>
          ) : (
            <p className="muted">{tr("Not applicable")}</p>
          )}
        </section>
      )}
      <details className={styles.mpDetails} open={mpRecordOnly || undefined}>
        <summary>{tr("Original MP and game details")}</summary>
        <dl className="detail-list">
          <div>
            <dt>{tr("Actual MP totals")}</dt>
            <dd>
              {teamNames[0]}: {number(game.rawTotals[0])} · {teamNames[1]}:{" "}
              {number(game.rawTotals[1])}
            </dd>
          </div>
          <div>
            <dt>{tr("Settings")}</dt>
            <dd>
              {game.modsKnown
                ? game.mods.join(" / ") || "NM"
                : tr("Not recorded")}{" "}
              · {game.mode ?? tr("Not recorded")} ·{" "}
              {game.teamType ?? tr("Not recorded")} ·{" "}
              {game.scoringType ?? tr("Not recorded")}
            </dd>
          </div>
          <div>
            <dt>{tr("Time")}</dt>
            <dd>
              {date(game.startTime)} → {date(game.endTime)}
            </dd>
          </div>
          <div>
            <dt>{tr("Source")}</dt>
            <dd>
              {game.offline ? (
                <>
                  {tr("Offline source")}
                  {game.sourceLabel ? <> · {game.sourceLabel}</> : null}
                </>
              ) : (
                <a
                  className="text-link"
                  href={`https://osu.ppy.sh/community/matches/${game.mpId}`}
                  rel="noreferrer"
                >
                  MP #{game.mpId}
                </a>
              )}{" "}
              · {tr("Game {value0}", { value0: game.gameId })}
            </dd>
          </div>
        </dl>
      </details>
    </div>
  );
}

export function MatchDetailsView({
  details,
  slug,
  teams,
  timeZone,
  historical = false,
  mpRecordOnly = false,
}: {
  details: MatchDetails | null;
  slug: string;
  teams: { id: string; name: string; exhibition?: boolean }[];
  timeZone: string;
  historical?: boolean;
  mpRecordOnly?: boolean;
}) {
  const tr = useAppTranslations();
  const [scorecardsState, setScorecardsState] = useState<{
    mode: "default" | "expanded" | "collapsed";
    generation: number;
  }>({ mode: "default", generation: 0 });
  const exhibition = teams.some((t) => t.exhibition);
  const number = (value: number | null | undefined) =>
    value == null ? tr("Not recorded") : value.toLocaleString(tr.locale);
  const team = (id: string | null) =>
    teams.find((t) => t.id === id)?.name ?? tr("Unresolved");
  if (!details)
    return (
      <section className="section-space stack">
        <h2>{tr("Played maps")}</h2>
        <p role="status" className="notice">
          {tr("Match details unavailable.")}
        </p>
      </section>
    );
  const wins = [0, 0];
  const timelineGames = details.games.map((game) => {
    const [first, second] = game.effectiveTotals;
    const complete = first !== null && second !== null;
    const winnerIndex =
      !mpRecordOnly && game.included && complete && first !== second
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
    };
  });
  const allOpen =
    scorecardsState.mode === "expanded" ||
    (scorecardsState.mode === "default" &&
      details.games.every((g) => mpRecordOnly || g.included));

  return (
    <>
      <section
        className={`section-space ${styles.details}`}
        aria-label={tr("Played maps")}
      >
        {details.games.length > 0 && (
          <nav
            className={styles.timeline}
            aria-label={tr("Played maps timeline")}
          >
            {timelineGames.map(
              ({ game: g, winnerIndex, homeWins, awayWins, margin }, i) => {
                const slotText = g.poolSlot?.slot ?? `#${i + 1}`;
                const slotMod = modCategoryFromLabel(g.poolSlot?.slot);
                const cover = beatmapListCoverUrl(g.beatmap?.setId);
                const winnerSide =
                  winnerIndex === 0
                    ? "home"
                    : winnerIndex === 1
                      ? "away"
                      : undefined;
                const showScore =
                  !mpRecordOnly && g.included && margin !== null;
                const marginText =
                  margin === null
                    ? ""
                    : margin.toLocaleString("en-US").replaceAll(",", "'");
                const subText = mpRecordOnly
                  ? (g.beatmap?.title ??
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
                    data-tied={showScore && margin === 0 ? "true" : undefined}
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
                          <span className={styles.timelineNote}>
                            {subText}
                          </span>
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

        <div className={styles.overviewCard}>
          <div className={styles.overviewTop}>
            <div className={styles.overviewTitleGroup}>
              <h2>{tr("Played maps")}</h2>
              {!mpRecordOnly && (
                <p className={styles.reviewedWins}>
                  {tr("Reviewed played-map wins")}: {team(details.teamIds[0])}{" "}
                  {wins[0]} : {wins[1]} {team(details.teamIds[1])}
                </p>
              )}
            </div>
            <div className={styles.overviewTools}>
              {details.games.length > 1 && (
                <button
                  type="button"
                  className={styles.toolBtn}
                  onClick={() =>
                    setScorecardsState((prev) => ({
                      mode: allOpen ? "collapsed" : "expanded",
                      generation: prev.generation + 1,
                    }))
                  }
                >
                  {allOpen
                    ? tr("Collapse all scorecards")
                    : tr("Expand all scorecards")}
                </button>
              )}
              {!mpRecordOnly && (
                <a className={styles.toolLink} href="#section-match-rating">
                  {tr("Jump to Match Rating")} {"↓"}
                </a>
              )}
            </div>
          </div>

          {details.technicalAdjudication && (
            <p className="notice">
              {tr("Technical adjudication; recorded series score")}
            </p>
          )}

          {details.sources.length > 0 && (
            <ul className={styles.sourceList}>
              {details.sources.map((s) => (
                <li key={s.mpId}>
                  {s.offline ? (
                    <>
                      {tr("Offline source")}
                      {s.label ? <> · {s.label}</> : null}
                    </>
                  ) : (
                    <a
                      className="text-link"
                      href={`https://osu.ppy.sh/community/matches/${s.mpId}`}
                      rel="noreferrer"
                    >
                      MP #{s.mpId}
                    </a>
                  )}
                  {!s.complete && <> · {tr("Partial source")}</>}
                </li>
              ))}
            </ul>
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
          const topEffective = g.scores.reduce(
            (max, s) =>
              s.included && s.effectiveTotal !== null && s.effectiveTotal > max
                ? s.effectiveTotal
                : max,
            0,
          );
          const defaultOpen = mpRecordOnly || g.included;
          const detailsOpen =
            scorecardsState.mode === "default"
              ? defaultOpen
              : scorecardsState.mode === "expanded";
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
                slug={slug}
                teamNames={[team(details.teamIds[0]), team(details.teamIds[1])]}
                timeZone={timeZone}
                exhibition={exhibition}
                historical={historical}
                mpRecordOnly={mpRecordOnly}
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
                  key={scorecardsState.generation}
                  className={styles.scoresDisclosure}
                  open={detailsOpen}
                >
                  <summary>{tr("Player scores")}</summary>
                  <div
                    className="table-scroll"
                    role="region"
                    tabIndex={0}
                    aria-label={`${tr("Game {value0}", { value0: g.gameId })} · ${tr("Player scores; scroll horizontally")}`}
                  >
                    <table className={styles.scores}>
                      <caption>
                        {mpRecordOnly
                          ? tr("Recorded MP scores")
                          : tr("Actual MP scores and reviewed contribution")}
                      </caption>
                      <thead>
                        <tr>
                          <th scope="col">{tr("Player")}</th>
                          <th scope="col">{tr("Team")}</th>
                          <th scope="col">{tr("Lobby team / slot")}</th>
                          <th scope="col">{tr("Score")}</th>
                          {!mpRecordOnly && (
                            <th scope="col">{tr("Reviewed score")}</th>
                          )}
                          {g.scores.some(
                            (s) => (s.statisticsMultiplier ?? 1) !== 1,
                          ) && <th scope="col">{tr("Statistics score")}</th>}
                          <th scope="col">{tr("Accuracy")}</th>
                          <th scope="col">{tr("Combo")}</th>
                          <th scope="col">300 / 100 / 50 / {tr("Miss")}</th>
                          <th scope="col">{tr("Mods")}</th>
                          <th scope="col">{tr("Pass / fail")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.scores.map((s, index) => {
                          const isTop =
                            !mpRecordOnly &&
                            g.included &&
                            topEffective > 0 &&
                            s.included &&
                            s.effectiveTotal === topEffective;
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
                                {exhibition ? (
                                  <a
                                    className="text-link"
                                    href={`https://osu.ppy.sh/users/${s.osuId}`}
                                    rel="noreferrer"
                                  >
                                    {s.username}
                                  </a>
                                ) : (
                                  <Link
                                    className="text-link"
                                    href={`/players/${s.osuId}?edition=${slug}`}
                                  >
                                    {s.username}
                                  </Link>
                                )}
                                {isTop && (
                                  <span className={styles.topScoreBadge}>
                                    {"TOP"}
                                  </span>
                                )}
                                {s.mapping === "substitution" && (
                                  <span className="small">
                                    {" "}
                                    · {tr("Substitute")}
                                  </span>
                                )}
                              </th>
                              <td>
                                {s.teamId &&
                                teams.some(
                                  (t) => t.id === s.teamId && t.exhibition,
                                ) ? (
                                  team(s.teamId)
                                ) : s.teamId ? (
                                  <Link
                                    className="text-link"
                                    href={`/tournaments/${slug}/teams/${s.teamId}`}
                                  >
                                    {team(s.teamId)}
                                  </Link>
                                ) : (
                                  tr("Unresolved")
                                )}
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
                                </span>{" "}
                                / {number(s.slot)}
                              </td>
                              <td>{number(s.total)}</td>
                              {!mpRecordOnly && (
                                <td>
                                  {s.included
                                    ? number(s.effectiveTotal)
                                    : tr("Not applicable")}
                                </td>
                              )}
                              {g.scores.some(
                                (row) => (row.statisticsMultiplier ?? 1) !== 1,
                              ) && (
                                <td>
                                  {number(s.statisticsTotal)}
                                  {(s.statisticsMultiplier ?? 1) !== 1 && (
                                    <span className="small muted">{` · EZ × ${s.statisticsMultiplier}`}</span>
                                  )}
                                </td>
                              )}
                              <td>
                                {s.accuracy === null
                                  ? tr("Not recorded")
                                  : `${(s.accuracy * 100).toFixed(2)}%`}
                              </td>
                              <td>{number(s.combo)}</td>
                              <td>
                                {[
                                  s.hits?.great,
                                  s.hits?.ok,
                                  s.hits?.meh,
                                  s.hits?.miss,
                                ]
                                  .map(number)
                                  .join(" / ")}
                              </td>
                              <td>
                                {!s.modsKnown ? (
                                  tr("Not recorded")
                                ) : s.mods.length === 0 ? (
                                  <span
                                    className={styles.modChip}
                                    data-mod="NM"
                                  >
                                    {"NM"}
                                  </span>
                                ) : (
                                  <span className={styles.modChipGroup}>
                                    {s.mods.map((mod, modIdx) => (
                                      <span
                                        key={`${mod}:${modIdx}`}
                                        className={styles.modChip}
                                        data-mod={modCategoryFromLabel(mod)}
                                      >
                                        {mod}
                                      </span>
                                    ))}
                                  </span>
                                )}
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
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {g.scores.some((s) =>
                    Object.values(s.providerScores).some((v) => v !== null),
                  ) && (
                    <details className={styles.providerDetails}>
                      <summary>
                        {tr("Additional provider score values")}
                      </summary>
                      <ul>
                        {g.scores.map((s, index) => (
                          <li key={`${s.osuId}:${index}`}>
                            {s.username}
                            {" · score: "}
                            {number(s.providerScores.score)}
                            {" · legacy_total_score: "}
                            {number(s.providerScores.legacy)}
                            {" · total_score: "}
                            {number(s.providerScores.total)}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </details>
              )}
            </article>
          );
        })}
      </section>
      {!mpRecordOnly && (
        <section
          id="section-match-rating"
          className={`section-space ${styles.ratingCard}`}
        >
          <h2>{tr("Match Rating")}</h2>
          {exhibition ? (
            <p className="notice">
              {tr(
                "Exhibition results do not count toward official standings or career history.",
              )}
            </p>
          ) : details.rating ? (
            <PlayerRatings
              report={details.rating}
              slug={slug}
              historical={historical}
              compact
            />
          ) : (
            <p role="status" className="notice">
              {tr("Rating unavailable; approved score data needs review.")}
            </p>
          )}
        </section>
      )}
    </>
  );
}
