import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { localDateTime } from "@/lib/edition-time";
import {
  matchReviewProgress,
  type ProgressGame,
} from "@/lib/match-review-progress";
import { modCategoryFromLabel } from "@/lib/mod-category";
import type { MatchReview } from "@/lib/result-review";
import { BeatmapCover } from "./beatmap-cover";
import styles from "./match-review-progress.module.css";

type Step = ReturnType<typeof matchReviewProgress>["steps"][number];
type Filter = "all" | "counted" | "excluded" | "changed";

export function MatchReviewProgress({
  data,
  revision,
  previous,
  editingBans,
  children,
}: {
  data: MatchReview;
  revision: NonNullable<MatchReview["current"]>;
  previous?: MatchReview["published"];
  editingBans: boolean;
  children: ReactNode;
}) {
  const tr = useAppTranslations();
  const [selection, select] = useState<ProgressGame["id"]>();
  const [filter, setFilter] = useState<Filter>("all");
  const [narrow, setNarrow] = useState(false);
  const [folded, setFolded] = useState(false);
  const layout = useRef<HTMLDivElement>(null);
  const result = revision.proposal;
  const { context, source } = data;
  const progress =
    result &&
    matchReviewProgress(result, source, context.pool, previous?.proposal);
  const hasGames = Boolean(progress?.steps.length);
  // The admin menu can change the available width without a viewport resize.
  useEffect(() => {
    const node = layout.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setNarrow(entry.contentRect.width < 870);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasGames]);
  if (!result || !progress || !hasGames) return children;
  const { steps, removed, excluded, missingHistory } = progress;
  const changes = steps.filter((step) => step.changed);
  const counted = steps.filter((step) => !step.excluded);
  const groups = {
    all: steps,
    counted,
    excluded: steps.filter((step) => step.excluded),
    changed: changes,
  };
  const shown = groups[filter];
  const active =
    shown.find((step) => step.id === selection) ??
    shown.find((step) => step.changed) ??
    shown.at(-1);
  const index = active?.index ?? -1;
  const inline = narrow || shown.length <= 1;
  const visible = active && !(folded && narrow);
  const gameTime =
    active?.startTime &&
    localDateTime(active.startTime, context.fixture.timeZone).slice(-5);
  const replay =
    active?.excluded && active.beatmapId
      ? steps.findIndex(
          (step, i) => i > index && step.beatmapId === active.beatmapId,
        )
      : -1;
  const number = new Intl.NumberFormat(tr.locale);
  const team = (id: string) =>
    context.teams.find((entry) => entry.id === id)?.name ?? tr("Unresolved");
  const winner = (game: ProgressGame) =>
    game.excluded
      ? tr("Excluded")
      : game.winnerTeamId
        ? team(game.winnerTeamId)
        : tr("Tied game");
  const outcome = (game: ProgressGame) =>
    game.scores
      ? game.scores.map((value) => number.format(value)).join(" : ")
      : winner(game);
  const title = (game: ProgressGame) =>
    game.title ||
    (game.beatmapId
      ? tr("Beatmap {value0}", { value0: game.beatmapId })
      : tr("Unavailable beatmap"));
  const substitutions = (game: ProgressGame) =>
    game.substitutions
      ?.map(
        ({ osuId, teamId }) =>
          `${tr("Substitute")} #${osuId} · ${team(teamId)}`,
      )
      .join(", ");

  const comparison = (game: ProgressGame) =>
    [
      game.beatmapId && game.beatmapId !== active?.beatmapId && title(game),
      outcome(game),
      substitutions(game),
    ]
      .filter(Boolean)
      .join(" · ");
  const series = (step?: Step) =>
    step ? `${step.homeWins} : ${step.awayWins}` : "0 : 0";
  const margin = (step: Step) =>
    step.scores ? Math.abs(step.scores[0] - step.scores[1]) : null;
  function show(step: Step, resetFilter = false) {
    select(step.id);
    setFolded(false);
    if (resetFilter) setFilter("all");
    window.requestAnimationFrame(() => {
      const row =
        layout.current?.querySelector<HTMLButtonElement>("#saved-game");
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "nearest" });
    });
  }
  function move(offset: number) {
    if (!active) return;
    const position = shown.indexOf(active);
    show(shown[(position + offset + shown.length) % shown.length]);
  }
  const labels = {
    all: tr("All"),
    counted: tr("Included"),
    excluded: tr("Excluded"),
    changed: tr("Changes"),
  };
  const replayOf = active?.replayOf;
  const previousScores = active?.prior?.scores;
  const changedSide =
    active?.scores &&
    previousScores &&
    active.prior?.beatmapId === active.beatmapId &&
    !active.substitutions &&
    !active.prior?.substitutions
      ? active.scores[0] === previousScores[0] &&
        active.scores[1] !== previousScores[1]
        ? 1
        : active.scores[1] === previousScores[1] &&
            active.scores[0] !== previousScores[0]
          ? 0
          : null
      : null;
  const detail = active && visible && (
    <section
      className={styles.detail}
      aria-label={tr("Game details")}
      aria-live="polite"
    >
      <div className={styles.album}>
        {active.setId != null && (
          <BeatmapCover
            key={active.setId}
            setId={active.setId}
            variant="card"
            compact
          />
        )}
        <div className={styles.albumTop}>
          <span>
            {active.slot && <b>{active.slot}</b>}
            {tr("Game {value0}", { value0: index + 1 })}
          </span>
          {shown.length > 1 && (
            <div className={styles.arrows}>
              <button
                type="button"
                aria-label={tr("Previous map")}
                onClick={() => move(-1)}
              >
                ‹
              </button>
              <button
                type="button"
                aria-label={tr("Next map")}
                onClick={() => move(1)}
              >
                ›
              </button>
            </div>
          )}
        </div>
        <div className={styles.trackTitle}>
          {active.beatmapId ? (
            <a
              href={`https://osu.ppy.sh/beatmaps/${active.beatmapId}`}
              target="_blank"
              rel="noreferrer"
            >
              {title(active)}
            </a>
          ) : (
            <strong>{title(active)}</strong>
          )}
          {active.artist && <span>{active.artist}</span>}
        </div>
      </div>
      <div className={styles.breakdown}>
        {active.scores && (
          <>
            <div className={styles.duel}>
              {active.scores.map((value, i) => (
                <div
                  key={i}
                  data-side={i === 0 ? "home" : "away"}
                  data-won={active.side === (i === 0 ? "home" : "away")}
                >
                  <span className={styles.team}>
                    {i === 0 ? tr("Red team") : tr("Blue team")}
                  </span>
                  <strong>{number.format(value)}</strong>
                </div>
              ))}
            </div>
            {active.scores.some(Boolean) && (
              <div className={styles.gauge} aria-hidden="true">
                {active.scores.map((value, i) => (
                  <span
                    key={i}
                    data-side={i === 0 ? "home" : "away"}
                    style={{ flexGrow: value }}
                  />
                ))}
              </div>
            )}
          </>
        )}
        <div className={styles.fact}>
          <strong data-side={active.side} title={winner(active)}>
            {active.side === "home"
              ? tr("Red team")
              : active.side === "away"
                ? tr("Blue team")
                : winner(active)}
            {active.winnerTeamId && (
              <>
                {" "}
                · {tr("Winner")}
                {active.scores && ` +${number.format(margin(active)!)}`}
              </>
            )}
          </strong>
          {gameTime && <span>{gameTime}</span>}
        </div>
        <div className={styles.fact}>
          <span>{tr("Score progression")}</span>
          <span>
            {series(steps[index - 1])} → <b>{series(active)}</b>
          </span>
        </div>
        {active.reason && <div>{active.reason}</div>}
        {replay >= 0 && (
          <button
            type="button"
            className={styles.link}
            onClick={() => show(steps[replay], true)}
          >
            {tr("Next game on this beatmap")} →
          </button>
        )}
        {replayOf != null && (
          <button
            type="button"
            className={styles.link}
            onClick={() => show(steps[replayOf], true)}
          >
            ← {tr("Game {value0}", { value0: replayOf + 1 })} · {tr("Excluded")}
          </button>
        )}
        {active.substitutions && !(active.changed && active.prior) && (
          <div>{substitutions(active)}</div>
        )}
        {active.changed && (
          <div className={styles.note}>
            {changedSide != null && active.scores && previousScores ? (
              <div className={styles.changedScore}>
                <b>
                  {changedSide === 0 ? tr("Red team") : tr("Blue team")} ·{" "}
                  {tr("Published score")}
                </b>
                <span>
                  <s>{number.format(previousScores[changedSide])}</s> →{" "}
                  <strong>{number.format(active.scores[changedSide])}</strong>
                </span>
              </div>
            ) : active.prior ? (
              <>
                <b>{tr("Published score")}</b>
                <div>
                  <s>{comparison(active.prior)}</s> →{" "}
                  <strong>{comparison(active)}</strong>
                </div>
              </>
            ) : (
              tr("Only in this revision")
            )}
          </div>
        )}
      </div>
    </section>
  );

  return (
    <div
      className={styles.layout}
      ref={layout}
      data-split={!narrow && !editingBans && Boolean(children || !inline)}
      data-editing={editingBans}
    >
      <div className={styles.content}>
        <section
          className={styles.progress}
          id="saved-games"
          aria-label={
            result.referee
              ? tr("Referee-recorded map outcomes")
              : tr("Recorded MP scores")
          }
        >
          <header className={styles.header}>
            <h2>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                width="19"
                height="19"
                aria-hidden="true"
              >
                <path d="M3 10v4m4-9v14m5-17v20m5-15v10m4-8v6" />
              </svg>
              {tr("Game review")}
            </h2>
            <div
              role="group"
              className={styles.filters}
              aria-label={tr("Filter games")}
            >
              {(["all", "counted", "excluded", "changed"] as const).map(
                (key) =>
                  key === "changed" && !changes.length ? null : (
                    <button
                      key={key}
                      type="button"
                      data-change={key === "changed"}
                      aria-pressed={filter === key}
                      onClick={() => {
                        setFilter(key);
                        setFolded(false);
                      }}
                    >
                      {labels[key]} <b>{groups[key].length}</b>
                    </button>
                  ),
              )}
            </div>
          </header>
          {missingHistory && (
            <p className={styles.unavailable}>
              {tr("{value0} counted · {value1} excluded", {
                value0: result.series.includedGames,
                value1: excluded,
              })}{" "}
              ·{" "}
              {tr(
                "The saved MP history is unavailable. Only counted games are shown.",
              )}
            </p>
          )}
          <div className={styles.table} data-referee={Boolean(result.referee)}>
            <div className={styles.columns} aria-hidden="true">
              <span>{tr("No.")}</span>
              <span>{tr("Beatmap")}</span>
              {result.referee ? (
                <span>{tr("Winner")}</span>
              ) : (
                <>
                  <span data-side="home" className={styles.team}>
                    {tr("Red team")}
                  </span>
                  <span data-side="away" className={styles.team}>
                    {tr("Blue team")}
                  </span>
                  <span className={styles.margin}>{tr("Score margin")}</span>
                </>
              )}
              <span className={styles.total}>{tr("Series score")}</span>
            </div>
            <ol aria-label={tr("Select a game")}>
              {shown.map((step, position) => {
                const i = step.index;
                const selected = active === step && visible;
                const diff = margin(step);
                return (
                  <li key={step.id}>
                    <button
                      type="button"
                      className={styles.row}
                      id={selected ? "saved-game" : undefined}
                      aria-expanded={narrow ? selected : undefined}
                      aria-pressed={narrow ? undefined : selected}
                      data-selected={selected}
                      data-changed={step.changed}
                      data-excluded={step.excluded}
                      aria-label={[
                        tr("Game {value0}", { value0: i + 1 }),
                        step.slot,
                        title(step),
                        step.scores && outcome(step),
                        step.replayOf != null && tr("Rematch"),
                        winner(step),
                        series(step),
                        step.changed && tr("Changes"),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      onClick={() => {
                        if (selected && narrow) {
                          setFolded(true);
                          return;
                        }
                        select(step.id);
                        setFolded(false);
                      }}
                      onKeyDown={(event) => {
                        const next = {
                          ArrowLeft: -1,
                          ArrowRight: 1,
                          ArrowUp: -1,
                          ArrowDown: 1,
                          Home: -position,
                          End: shown.length - position - 1,
                        }[event.key];
                        if (next === undefined) return;
                        event.preventDefault();
                        show(
                          shown[
                            (position + next + shown.length) % shown.length
                          ],
                        );
                      }}
                    >
                      <span className={styles.index}>
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span className={styles.track}>
                        {step.slot && (
                          <b
                            className={styles.slot}
                            data-mod={modCategoryFromLabel(step.slot)}
                          >
                            {step.slot}
                          </b>
                        )}
                        <span title={title(step)}>{title(step)}</span>
                        {step.excluded && <small>{tr("Excluded")}</small>}
                        {step.replayOf != null && (
                          <small data-replay>{tr("Rematch")}</small>
                        )}
                        {step.changed && (
                          <small data-change>{tr("Changes")}</small>
                        )}
                      </span>
                      {result.referee ? (
                        <span
                          className={styles.points}
                          data-side={step.side}
                          data-won={!!step.winnerTeamId}
                        >
                          {winner(step)}
                        </span>
                      ) : (
                        <>
                          {(["home", "away"] as const).map((side, j) => (
                            <span
                              className={styles.points}
                              key={side}
                              data-side={side}
                              data-won={step.side === side}
                            >
                              {step.scores
                                ? number.format(step.scores[j])
                                : "—"}
                            </span>
                          ))}
                          <span className={styles.margin}>
                            {diff == null ? "—" : number.format(diff)}
                          </span>
                        </>
                      )}
                      <span className={styles.total}>
                        <b data-side="home" data-won={step.side === "home"}>
                          {step.homeWins}
                        </b>{" "}
                        :{" "}
                        <b data-side="away" data-won={step.side === "away"}>
                          {step.awayWins}
                        </b>
                      </span>
                      <span className={styles.chevron} aria-hidden="true">
                        ›
                      </span>
                    </button>
                    {inline && selected && detail}
                  </li>
                );
              })}
            </ol>
            {!shown.length && (
              <p className={styles.unavailable}>
                {tr("No games match this filter.")}
              </p>
            )}
          </div>
          {removed.length > 0 && (
            <div className={styles.note}>
              <strong>{tr("Only in the published version")}</strong>
              {removed.map((game) => (
                <div key={game.id}>
                  {title(game)} · {outcome(game)}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      <div className={styles.rail}>
        {!inline && detail}
        {children}
      </div>
    </div>
  );
}
