import { useRef, useState, type CSSProperties } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { localDateTime } from "@/lib/edition-time";
import {
  matchReviewProgress,
  type ProgressGame,
} from "@/lib/match-review-progress";
import type { MatchReview } from "@/lib/result-review";
import styles from "./match-review-progress.module.css";

export function MatchReviewProgress({
  data,
  revision,
  previous,
  view,
}: {
  data: MatchReview;
  revision: NonNullable<MatchReview["current"]>;
  previous?: MatchReview["published"];
  view:
    | { kind: "overview"; inspect: (game: ProgressGame["id"]) => void }
    | {
        kind: "games";
        initialGame?: ProgressGame["id"];
        badge?: string;
        back: () => void;
      };
}) {
  const tr = useAppTranslations();
  const table = view.kind === "games";
  const [selection, select] = useState<ProgressGame["id"] | undefined>(
    table ? view.initialGame : undefined,
  );
  const [filter, setFilter] = useState<
    "all" | "counted" | "excluded" | "changed"
  >("all");
  const strip = useRef<HTMLDivElement>(null);
  const result = revision.proposal;
  if (!result) return null;

  const { context, source } = data;
  const { steps, removed, excluded, missingHistory } = matchReviewProgress(
    result,
    source,
    context.pool,
    previous?.proposal,
  );
  if (!steps.length) return null;
  const changes = steps.filter((step) => step.changed);
  const active =
    steps.find((step) => step.id === selection) ??
    changes[0] ??
    steps[steps.length - 1];
  const index = steps.indexOf(active);
  const nextChange = steps.findIndex((step, i) => i > index && step.changed);
  const replay =
    active.excluded && active.beatmapId
      ? steps.findIndex(
          (step, i) => i > index && step.beatmapId === active.beatmapId,
        )
      : -1;
  const savedImport = data.imports.find(
    (row) =>
      row.id === revision.importId &&
      row.fingerprint === result.sourceFingerprint,
  );
  const mp =
    !result.referee &&
    (source?.fingerprint === result.sourceFingerprint
      ? source.apiVersion !== "offline" && source.match.id
      : savedImport?.externalMatchId);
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
      game.beatmapId && game.beatmapId !== active.beatmapId && title(game),
      outcome(game),
      substitutions(game),
    ]
      .filter(Boolean)
      .join(" · ");
  const series = (step: typeof active) => `${step.homeWins} : ${step.awayWins}`;
  const show = (i: number) => {
    select(steps[i].id);
    if (table) setFilter("all");
    window.requestAnimationFrame(() => {
      strip.current
        ?.querySelector<HTMLButtonElement>(`button[data-index="${i}"]`)
        ?.focus();
    });
  };
  const delta =
    active.scores && active.winnerTeamId
      ? Math.abs(active.scores[0] - active.scores[1])
      : null;
  const listTitle = result.referee
    ? tr("Referee-recorded map outcomes")
    : tr("Recorded MP scores");

  const detail = (
    <div className={styles.detail} aria-live="polite" aria-atomic="true">
      <div className={styles.song}>
        {active.slot && <span className={styles.slot}>{active.slot}</span>}
        <div>
          {active.beatmapId ? (
            <a
              className="text-link"
              href={`https://osu.ppy.sh/beatmaps/${active.beatmapId}`}
              target="_blank"
              rel="noreferrer"
            >
              {title(active)}
            </a>
          ) : (
            <strong>{title(active)}</strong>
          )}
          <div className={styles.meta}>
            {[
              tr("Game {value0}", { value0: index + 1 }),
              active.startTime &&
                localDateTime(active.startTime, context.fixture.timeZone).slice(
                  -5,
                ),
              active.artist,
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>
      </div>
      <div className={styles.duel}>
        {active.scores?.map((value, i) => (
          <div
            key={i}
            className={styles.points}
            data-side={i === 0 ? "home" : "away"}
          >
            <span className={styles.meta}>
              {i === 0 ? tr("Red team") : tr("Blue team")}
            </span>
            <strong>{number.format(value)}</strong>
          </div>
        ))}
        <span
          className={styles.delta}
          data-side={active.side}
          title={winner(active)}
        >
          {active.side === "home"
            ? tr("Red team")
            : active.side === "away"
              ? tr("Blue team")
              : winner(active)}
          {delta
            ? ` +${number.format(delta)}`
            : active.excluded
              ? ` · ${series(active)}`
              : null}
        </span>
        {replay >= 0 && (
          <button
            type="button"
            className={styles.link}
            onClick={() => show(replay)}
          >
            {tr("Next game on this beatmap")} →
          </button>
        )}
      </div>
      {!table && (
        <button
          className={styles.link}
          type="button"
          onClick={() => view.inspect(active.id)}
        >
          {tr("Game details")} →
        </button>
      )}
      {active.reason && <div className={styles.note}>{active.reason}</div>}
      {active.substitutions && !(active.changed && active.prior) && (
        <div className={styles.note}>{substitutions(active)}</div>
      )}
      {active.changed && (
        <div className={styles.note}>
          {active.prior ? (
            <>
              {tr("Published score")} · {comparison(active.prior)} →{" "}
              {comparison(active)}
            </>
          ) : (
            tr("Only in this revision")
          )}
        </div>
      )}
    </div>
  );
  return (
    <section className={`panel ${styles.progress}`}>
      <header className={styles.header}>
        <h2>{table ? listTitle : tr("Score progression")}</h2>
        <span className={styles.meta}>
          {table && view.badge && `${view.badge} · `}
          {tr("{value0} counted · {value1} excluded", {
            value0: result.series.includedGames,
            value1: excluded,
          })}
        </span>
        {!table && changes.length > 0 && (
          <button
            type="button"
            className={styles.link}
            onClick={() =>
              show(nextChange < 0 ? steps.indexOf(changes[0]) : nextChange)
            }
          >
            {changes.length > 1 ? tr("Next change") : tr("Changes")} (
            {changes.length}) →
          </button>
        )}
        {mp && (
          <a
            className="text-link"
            href={`https://osu.ppy.sh/community/matches/${mp}`}
            target="_blank"
            rel="noreferrer"
          >
            {tr("MP #")}
            {mp} ↗
          </a>
        )}
      </header>
      {missingHistory && (
        <div className={styles.meta}>
          {tr(
            "The saved MP history is unavailable. Only counted games are shown.",
          )}
        </div>
      )}
      {table ? (
        <div
          className={styles.all}
          data-referee={Boolean(result.referee)}
          ref={strip}
        >
          <div
            className={styles.filters}
            role="group"
            aria-label={tr("Filter games")}
          >
            {(["all", "counted", "excluded", "changed"] as const).map((key) => {
              if (key === "changed" && !changes.length) return null;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                >
                  {key === "all"
                    ? tr("All ({value0})", { value0: steps.length })
                    : key === "counted"
                      ? tr("Included ({value0})", {
                          value0: result.series.includedGames,
                        })
                      : key === "excluded"
                        ? tr("Excluded ({value0})", {
                            value0: steps.length - result.series.includedGames,
                          })
                        : `${tr("Changes")} (${changes.length})`}
                </button>
              );
            })}
          </div>
          <div className={styles.columns} aria-hidden="true">
            <span>{tr("Game")}</span>
            <span>{tr("Beatmap")}</span>
            {result.referee ? (
              <span>{tr("Winner")}</span>
            ) : (
              <>
                <span>{tr("Red team")}</span>
                <span>{tr("Blue team")}</span>
              </>
            )}
            <span>{tr("Score")}</span>
          </div>
          <ol>
            {steps.map((step, i) => {
              if (
                (filter === "excluded" && !step.excluded) ||
                (filter === "counted" && step.excluded) ||
                (filter === "changed" && !step.changed)
              )
                return null;
              const expanded = selection === step.id;
              return (
                <li key={step.id}>
                  <button
                    type="button"
                    data-index={i}
                    id={expanded ? "saved-game" : undefined}
                    className={styles.row}
                    aria-expanded={expanded}
                    onClick={() => select(expanded ? undefined : step.id)}
                  >
                    <span className={styles.meta}>
                      #{i + 1}
                      {step.changed && " *"}
                    </span>
                    <span>
                      {step.slot && <b className={styles.slot}>{step.slot}</b>}{" "}
                      {title(step)}
                    </span>
                    {result.referee ? (
                      <span data-side={step.side}>{winner(step)}</span>
                    ) : (
                      (["home", "away"] as const).map((side, j) => (
                        <span
                          key={side}
                          data-side={side}
                          data-won={step.side === side}
                        >
                          <span className="sr-only">
                            {j === 0 ? tr("Red team") : tr("Blue team")}{" "}
                          </span>
                          {step.scores ? number.format(step.scores[j]) : "—"}
                        </span>
                      ))
                    )}
                    <strong>
                      {step.excluded ? tr("Excluded") : series(step)}
                    </strong>
                    <span className={styles.chevron} aria-hidden="true">
                      ⌄
                    </span>
                  </button>
                  {expanded && detail}
                </li>
              );
            })}
          </ol>
          {filter === "excluded" &&
            steps.length === result.series.includedGames && (
              <p className={styles.meta}>{tr("No games match this filter.")}</p>
            )}
          <button className={styles.link} type="button" onClick={view.back}>
            ← {tr("Back to overview")}
          </button>
        </div>
      ) : (
        <>
          <div
            ref={strip}
            role="group"
            aria-label={tr("Select a game")}
            className={styles.steps}
            style={{ "--games": steps.length } as CSSProperties}
          >
            {steps.map((step, i) => (
              <button
                key={step.id}
                data-index={i}
                type="button"
                data-side={step.side}
                aria-label={[
                  tr("Game {value0}", { value0: i + 1 }),
                  step.slot,
                  title(step),
                  winner(step),
                  series(step),
                  step.changed && tr("Changes"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
                aria-pressed={step === active}
                tabIndex={step === active ? 0 : -1}
                onClick={() => select(step.id)}
                onKeyDown={(event) => {
                  const next = {
                    ArrowLeft: (i + steps.length - 1) % steps.length,
                    ArrowRight: (i + 1) % steps.length,
                    Home: 0,
                    End: steps.length - 1,
                  }[event.key];
                  if (next === undefined) return;
                  event.preventDefault();
                  show(next);
                }}
              >
                <small>
                  #{i + 1}
                  {step.changed && " *"}
                </small>
                <strong>{step.slot ?? "—"}</strong>
                <span>{step.excluded ? tr("Excluded") : series(step)}</span>
              </button>
            ))}
          </div>
          {detail}
        </>
      )}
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
  );
}
