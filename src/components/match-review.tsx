"use client";

import { InfoNote } from "@/components/info-note";

import {
  ReadOnlyFields,
  StaffReadOnlyContext,
  useStaffReadOnly,
} from "./staff-read-only";

import { useAppTranslations } from "@/i18n/shared";
import { matchReviewMessage } from "@/i18n/match-review";
import { formatDate } from "@/lib/editions";

import Link from "next/link";
import { useId, useState } from "react";
import type { MatchReview } from "@/lib/result-review";
import {
  hasMatchClosureEvent,
  OPEN_MATCH_WARNING,
  type GameDecision,
  type MatchBan,
} from "@/lib/match-model";
import { gameReviewBlockers, previewMatch } from "@/lib/match-scoring";
import { ConfirmMutation } from "./confirm-mutation";
import { MatchBansEditor, MatchBansSummary } from "./match-bans-editor";
import styles from "./match-review.module.css";

function Operation({
  label,
  action,
  data,
  slug,
  extra = {},
  disabled = false,
  onError,
}: {
  label: string;
  action: string;
  data: MatchReview;
  slug: string;
  extra?: Record<string, unknown>;
  disabled?: boolean;
  onError: (message: string) => void;
}) {
  const tr = useAppTranslations();

  const [requestKey, setKey] = useState(() => crypto.randomUUID());
  const [decisionNote, setDecisionNote] = useState("");
  const needsExplanation = action === "reject" || action === "void";
  return (
    <ConfirmMutation
      loadingFeedback="button"
      disabled={disabled}
      canConfirm={!needsExplanation || Boolean(decisionNote.trim())}
      label={label}
      title={label}
      description={tr("Fixture: {value0}. {value1}", {
        value0: data.context.fixture.label,
        value1:
          action === "void"
            ? tr(
                "Withdrawing preserves the audit trail and source history. Review dependent fixtures before confirming.",
              )
            : action === "update_bans"
              ? tr(
                  "This updates the recorded banned beatmaps for the active or published result without changing game scores or standings.",
                )
              : action === "approve_publish" || action === "publish"
              ? tr(
                  "This changes public results and dependent standings or bracket slots. Review every dependent fixture before confirming.",
                )
              : tr("Review the selected result proposal before confirming."),
      })}
      url={`/api/admin/tournaments/${slug}/matches/${data.context.fixture.id}/results`}
      payload={{
        action,
        requestKey,
        expectedVersion: data.context.result?.version ?? 0,
        expectedFixtureVersion: data.context.fixture.version,
        confirmed: true,
        ...(needsExplanation ? { decisionNote } : {}),
        ...extra,
      }}
      onSuccess={() => {
        setKey(crypto.randomUUID());
        onError("");
      }}
      onError={onError}
    >
      {needsExplanation && (
        <label className="field">
          <span>
            {action === "reject"
              ? tr("Proposal rejection explanation")
              : tr("Result withdrawal explanation")}
          </span>
          <textarea
            value={decisionNote}
            onChange={(e) => setDecisionNote(e.target.value)}
            maxLength={1000}
            required
          />
        </label>
      )}
    </ConfirmMutation>
  );
}
function SourceReview({
  data,
  slug,
  onError,
}: {
  data: MatchReview;
  slug: string;
  onError: (message: string) => void;
}) {
  const tr = useAppTranslations();

  const source = data.source!;
  const warnings = hasMatchClosureEvent(source)
    ? source.warnings.filter((warning) => warning !== OPEN_MATCH_WARNING)
    : source.warnings;
  const exhibition = data.context.round.stage === "exhibition";
  const [decisions, setDecisions] = useState<Record<number, GameDecision>>({});
  const [selected, setSelected] = useState<number[]>([]);
  const [exclusionReason, setExclusionReason] = useState("");
  const [rulesConfirmed, setRules] = useState(false);
  const [sourceConfirmed, setSource] = useState(false);
  const [publicNote, setNote] = useState("");
  const [bans, setBans] = useState<MatchBan[]>(
    () => data.current?.proposal?.bans ?? data.context.refereeBans ?? [],
  );
  const reviewGamesId = useId();
  const list = Object.values(decisions);
  const preview = previewMatch(source, data.context, list);
  const playedBeatmapIds = new Set<number>(
    preview.games.flatMap((g) =>
      g.decision?.included && g.game.beatmapId !== null
        ? [g.game.beatmapId]
        : [],
    ),
  );
  const activeBans = bans.filter((ban) => !playedBeatmapIds.has(ban.beatmapId));
  const nextGameIndex = preview.games.findIndex(
    (game) => !game.decision || gameReviewBlockers(game, exhibition).length > 0,
  );
  const nextGame = nextGameIndex < 0 ? undefined : preview.games[nextGameIndex];
  const confirmed = (exhibition || rulesConfirmed) && sourceConfirmed;
  function openReviewGame(gameId: number) {
    const details = document.getElementById(`${reviewGamesId}-${gameId}`);
    if (!(details instanceof HTMLDetailsElement)) return;
    details.open = true;
    const summary = details.querySelector("summary");
    summary?.scrollIntoView({ block: "center" });
    summary?.focus({ preventScroll: true });
  }
  const teamName = (id: string | null) =>
    data.context.teams.find((t) => t.id === id)?.name ?? tr("Unresolved");
  const eligible = preview.games.filter(
    (g) =>
      selected.includes(g.game.id) &&
      !g.problems.length &&
      (exhibition || !g.warnings.length),
  );
  const allSelected =
    source.games.length > 0 && selected.length === source.games.length;
  function applySelected(included: boolean) {
    const ids = included ? eligible.map((g) => g.game.id) : selected;
    setDecisions((old) => {
      const next = { ...old };
      for (const id of ids) {
        next[id] = {
          gameId: id,
          included,
          reason: included ? "" : exclusionReason.trim(),
          complianceConfirmed: included && !exhibition,
          substitutions: old[id]?.substitutions ?? [],
        };
      }
      return next;
    });
    setSelected((old) => old.filter((id) => !ids.includes(id)));
    if (!included) setExclusionReason("");
  }
  function update(id: number, value: Partial<GameDecision>) {
    setDecisions((old) => ({
      ...old,
      [id]: {
        ...(old[id] ?? {
          gameId: id,
          included: false,
          reason: "",
          complianceConfirmed: false,
          substitutions: [],
        }),
        ...value,
      },
    }));
  }
  return (
    <ReadOnlyFields>
      <section className={styles.reviewSection} aria-labelledby="games-heading">
        <h2 id="games-heading">{tr("Review MP games")}</h2>
        {!!warnings.length && (
          <ul className={`notice ${styles.messages}`}>
            {warnings.map((warning, index) => (
              <li key={index}>{matchReviewMessage(tr, warning)}</li>
            ))}
          </ul>
        )}
        {data.diff && (
          <div className={`notice ${styles.messages}`}>
            <strong>{tr("Upstream changes require review")}</strong>
            <p>
              {tr("Added games: ")}
              {data.diff.added.join(", ") || tr("None")}
              {tr(". Removed games:")}{" "}
              {data.diff.removed.join(", ") || tr("None")}
              {tr(". Changed games:")}{" "}
              {data.diff.changed.join(", ") || tr("None")}.
            </p>
          </div>
        )}
        {source.games.length > 0 && (
          <div className={styles.batch}>
            <div className={styles.batchSelection}>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={(input) => {
                    if (input)
                      input.indeterminate = !allSelected && selected.length > 0;
                  }}
                  onChange={() =>
                    setSelected(
                      allSelected ? [] : source.games.map((g) => g.id),
                    )
                  }
                />
                {tr("Select all games")}
              </label>
              <span className="small muted" role="status">
                {tr("Selected: {value0}", { value0: selected.length })}
              </span>
              <button
                className="button secondary"
                type="button"
                disabled={!eligible.length}
                onClick={() => applySelected(true)}
              >
                {exhibition
                  ? tr("Include eligible games ({value0})", {
                      value0: eligible.length,
                    })
                  : tr("Include eligible games and confirm rules ({value0})", {
                      value0: eligible.length,
                    })}
              </button>
            </div>
            <div className={styles.batchExclusion}>
              <label className="field">
                <span>{tr("Shared exclusion reason")}</span>
                <input
                  value={exclusionReason}
                  maxLength={1000}
                  onChange={(e) => setExclusionReason(e.target.value)}
                />
              </label>
              <button
                className="button secondary"
                type="button"
                disabled={!selected.length || !exclusionReason.trim()}
                onClick={() => applySelected(false)}
              >
                {tr("Exclude selected games")}
              </button>
            </div>
          </div>
        )}
        <div className={styles.games}>
          {preview.games.map((g, i) => {
            const decision = decisions[g.game.id];
            const unknown = data.context.fixture.openExhibition
              ? []
              : g.players.filter(
                  (p) =>
                    p.osuId &&
                    !data.context.teams.some((t) =>
                      t.members.some((m) => m.osuId === p.osuId),
                    ),
                );
            return (
              <div className={styles.gameRow} key={g.game.id}>
                <label className={styles.selectGame}>
                  <input
                    type="checkbox"
                    aria-label={tr("Select game {value0}", { value0: i + 1 })}
                    checked={selected.includes(g.game.id)}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSelected((old) =>
                        checked
                          ? [...old, g.game.id]
                          : old.filter((id) => id !== g.game.id),
                      );
                    }}
                  />
                </label>
                <details
                  className={styles.gameDetails}
                  id={`${reviewGamesId}-${g.game.id}`}
                >
                  <summary>
                    <strong className={styles.gameTitle}>
                      {tr("Game ")}
                      {i + 1} ·{" "}
                      {g.game.beatmap?.title ??
                        (g.game.beatmapId
                          ? tr("Beatmap {value0}", { value0: g.game.beatmapId })
                          : tr("Unavailable beatmap"))}
                    </strong>
                    <span className={styles.score}>
                      {g.homeScore ?? "—"} : {g.awayScore ?? "—"}
                    </span>
                    <span className={`${styles.gameDecision} muted`}>
                      {decision
                        ? decision.included
                          ? tr("Included")
                          : tr("Excluded")
                        : tr("Unreviewed")}
                    </span>
                    {(g.exMode ||
                      g.problems.length > 0 ||
                      (!exhibition && g.warnings.length > 0)) && (
                      <span className={styles.gameFlags}>
                        {g.exMode && (
                          <span className="badge">{tr("EX mode")}</span>
                        )}
                        {Boolean(
                          g.problems.length ||
                          (!exhibition && g.warnings.length),
                        ) && (
                          <span className="badge">{tr("Needs attention")}</span>
                        )}
                      </span>
                    )}
                  </summary>
                  <div className={styles.gameContent}>
                    <p className="muted">
                      {tr("Game ID ")}
                      {g.game.id} · {g.game.teamType ?? tr("Unknown team mode")}{" "}
                      · {g.game.scoringType ?? tr("Unknown scoring")} ·{" "}
                      {g.game.problems.includes("Game mod data is unavailable.")
                        ? tr("Unavailable")
                        : g.game.mods.join(", ") || "NM"}
                    </p>
                    {g.game.beatmapId && (
                      <a
                        className="text-link"
                        href={`https://osu.ppy.sh/beatmaps/${g.game.beatmapId}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {tr("Open beatmap ↗")}
                      </a>
                    )}
                    <div
                      className="table-scroll"
                      role="region"
                      tabIndex={0}
                      aria-label={tr(
                        "Recorded game {value0} scores; scroll horizontally",
                        { value0: i + 1 },
                      )}
                    >
                      <table>
                        <caption>
                          {tr("Recorded player scores for game ")}
                          {i + 1}
                        </caption>
                        <thead>
                          <tr>
                            <th>{tr("osu! player")}</th>
                            <th>{tr("Team evidence")}</th>
                            <th>{tr("Score")}</th>
                            <th>{tr("Lobby side")}</th>
                            <th>{tr("Passed")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {g.players.map((p, n) => (
                            <tr key={`${p.osuId}-${n}`}>
                              <td>
                                {data.context.teams
                                  .flatMap((t) => t.members)
                                  .find((m) => m.osuId === p.osuId)?.username ??
                                  (data.context.fixture.openExhibition
                                    ? source.players?.find(
                                        (player) => player.osuId === p.osuId,
                                      )?.username
                                    : undefined) ??
                                  tr("osu! ID {value0}", {
                                    value0: p.osuId ?? "unavailable",
                                  })}
                              </td>
                              <td>
                                {p.teamId
                                  ? `${teamName(p.teamId)} (${p.evidence})`
                                  : tr("Unresolved")}
                              </td>
                              <td>
                                {p.total?.toLocaleString() ?? tr("Unavailable")}
                              </td>
                              <td>{p.team ?? tr("Unknown")}</td>
                              <td>
                                {p.passed === null
                                  ? tr("Unknown")
                                  : p.passed
                                    ? tr("Yes")
                                    : tr("No")}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {g.exMode && <p className="badge">{tr("EX mode")}</p>}
                    <label className="field">
                      <span>
                        {tr("Game ")}
                        {i + 1} {tr(" decision")}
                      </span>
                      <select
                        value={decision ? String(decision.included) : ""}
                        onChange={(e) => {
                          if (!e.target.value) {
                            setDecisions((old) => {
                              const next = { ...old };
                              delete next[g.game.id];
                              return next;
                            });
                          } else
                            update(g.game.id, {
                              included: e.target.value === "true",
                            });
                        }}
                      >
                        <option value="">{tr("Choose after reviewing")}</option>
                        <option value="true">{tr("Include in result")}</option>
                        <option value="false">
                          {tr("Exclude from result")}
                        </option>
                      </select>
                    </label>
                    {decision &&
                      (!decision.included ||
                        (!exhibition && g.warnings.length > 0)) && (
                        <label className="field">
                          <span>
                            {tr("Game ")}
                            {i + 1}{" "}
                            {decision.included
                              ? tr("scoring decision explanation")
                              : tr("exclusion explanation")}
                          </span>
                          <textarea
                            maxLength={1000}
                            value={decision?.reason ?? ""}
                            onChange={(e) =>
                              update(g.game.id, { reason: e.target.value })
                            }
                          />
                        </label>
                      )}
                    {!exhibition && (
                      <label className="check-label">
                        <input
                          type="checkbox"
                          checked={decision?.complianceConfirmed ?? false}
                          onChange={(e) =>
                            update(g.game.id, {
                              complianceConfirmed: e.target.checked,
                            })
                          }
                        />
                        {tr("Game ")}
                        {i + 1}
                        {tr(
                          ": I verified mods and the approved tournament rules",
                        )}
                      </label>
                    )}
                    {unknown.map((p) => {
                      const existing = decision?.substitutions.find(
                        (s) => s.osuId === p.osuId,
                      );
                      const replace = (teamId: string, reason: string) =>
                        update(g.game.id, {
                          substitutions: [
                            ...(decision?.substitutions.filter(
                              (s) => s.osuId !== p.osuId,
                            ) ?? []),
                            ...(teamId
                              ? [{ osuId: p.osuId!, teamId, reason }]
                              : []),
                          ],
                        });
                      return (
                        <fieldset key={p.osuId}>
                          <legend>
                            {tr("Non-roster player ")}
                            {p.osuId}
                            {tr(": substitution evidence")}
                          </legend>
                          <InfoNote>
                            <p className="muted">
                              {exhibition
                                ? tr(
                                    "Identify the player’s side and give a reason.",
                                  )
                                : tr(
                                    "Requires a configured substitution policy. This does not change the official roster.",
                                  )}
                            </p>
                          </InfoNote>
                          <label className="field">
                            <span>
                              {tr("Confirmed team for osu! ID ")}
                              {p.osuId}
                            </span>
                            <select
                              value={existing?.teamId ?? ""}
                              onChange={(e) =>
                                replace(e.target.value, existing?.reason ?? "")
                              }
                            >
                              <option value="">{tr("Unresolved")}</option>
                              {data.context.teams.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="field">
                            <span>
                              {tr("Substitution reason for osu! ID ")}
                              {p.osuId}
                            </span>
                            <input
                              value={existing?.reason ?? ""}
                              maxLength={500}
                              onChange={(e) =>
                                replace(existing?.teamId ?? "", e.target.value)
                              }
                            />
                          </label>
                        </fieldset>
                      );
                    })}
                    {g.problems.map((p, n) => (
                      <p className="notice error-text" key={n}>
                        {matchReviewMessage(tr, p)}
                      </p>
                    ))}
                    {g.warnings.map((p, n) => (
                      <p className="notice" key={n}>
                        {matchReviewMessage(tr, p)}
                      </p>
                    ))}
                    <p>
                      {tr("Calculated team score: ")}
                      {g.homeScore ?? "—"} : {g.awayScore ?? "—"}.{" "}
                      {g.tied
                        ? tr("Tied game")
                        : g.winnerTeamId
                          ? tr("Winner: {value0}", {
                              value0: teamName(g.winnerTeamId),
                            })
                          : tr("No verified winner")}
                      .
                    </p>
                  </div>
                </details>
              </div>
            );
          })}
        </div>
        <section
          className={styles.preview}
          aria-labelledby="review-preview-heading"
        >
          <h3 id="review-preview-heading">{tr("New review preview")}</h3>
          <p className={styles.previewScore}>
            <strong className={styles.score}>
              {preview.series.homeWins} : {preview.series.awayWins}
            </strong>
            <span className="small muted">
              {preview.series.complete
                ? preview.series.draw
                  ? tr("Configured draw")
                  : tr("Proposed winner: {value0}", {
                      value0: teamName(preview.series.winnerTeamId),
                    })
                : tr("Series not resolved")}{" "}
              · {preview.series.includedGames} {tr(" included games")}
            </span>
          </p>
          {!!preview.blockers.length && (
            <ul className={`notice ${styles.messages}`}>
              {preview.blockers.map((blocker, i) => (
                <li key={i}>{matchReviewMessage(tr, blocker)}</li>
              ))}
            </ul>
          )}
          {nextGame && (
            <div className="actions">
              <button
                className="secondary"
                type="button"
                aria-controls={`${reviewGamesId}-${nextGame.game.id}`}
                onClick={() => openReviewGame(nextGame.game.id)}
              >
                {tr("Review game {value0}", { value0: nextGameIndex + 1 })}
              </button>
            </div>
          )}
          {(data.context.pool || activeBans.length > 0) && (
            <MatchBansEditor
              pool={data.context.pool}
              teams={data.context.teams}
              bans={activeBans}
              onChange={setBans}
              playedBeatmapIds={playedBeatmapIds}
              description={
                data.context.refereeBans?.length
                  ? tr(
                      "Pre-filled from the referee session. Adjust any banned maps before submitting.",
                    )
                  : undefined
              }
            />
          )}
          <label className="field">
            <span>
              {tr("Public result note (optional, visible after publication)")}
            </span>
            <textarea
              rows={2}
              maxLength={1000}
              value={publicNote}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {!exhibition && (
            <label className="check-label">
              <input
                type="checkbox"
                checked={rulesConfirmed}
                onChange={(e) => setRules(e.target.checked)}
              />
              {tr(
                "I verified the configured scoring rules against the approved OCLR rules",
              )}
            </label>
          )}
          <label className="check-label">
            <input
              type="checkbox"
              checked={sourceConfirmed}
              onChange={(e) => setSource(e.target.checked)}
            />
            {tr(
              "I reviewed the current source snapshot and all reported changes",
            )}
          </label>
          {preview.canSubmit && !confirmed && (
            <p className="small muted">
              {tr("Confirm the review to submit a proposed result.")}
            </p>
          )}
          <Operation
            label={tr("Submit proposed result")}
            action="submit"
            data={data}
            slug={slug}
            disabled={!preview.canSubmit || !confirmed}
            extra={{
              importId: data.importId,
              decisions: list,
              bans: activeBans,
              ...(exhibition ? {} : { rulesConfirmed }),
              sourceChangesConfirmed: sourceConfirmed,
              publicNote,
            }}
            onError={onError}
          />
        </section>
      </section>
    </ReadOnlyFields>
  );
}
function RefereeResultReview({
  data,
  slug,
  onError,
}: {
  data: MatchReview;
  slug: string;
  onError: (message: string) => void;
}) {
  const tr = useAppTranslations();
  const record = data.refereeReview!;
  const [publicNote, setPublicNote] = useState("");
  const [bans, setBans] = useState<MatchBan[]>(
    () => record.bans ?? data.current?.proposal?.bans ?? [],
  );
  const playedBeatmapIds = new Set(record.games.map((game) => game.beatmapId));
  return (
    <ReadOnlyFields>
      <section
        className={styles.reviewSection}
        aria-labelledby="referee-review-heading"
      >
        <h2 id="referee-review-heading">{tr("Review referee record")}</h2>
        <p className="score">
          {record.series.homeWins} : {record.series.awayWins}
        </p>
        <RefereeResultGames data={data} games={record.games} />
        {(data.context.pool || bans.length > 0) && (
          <MatchBansEditor
            pool={data.context.pool}
            teams={data.context.teams}
            bans={bans}
            onChange={setBans}
            playedBeatmapIds={playedBeatmapIds}
            description={
              record.bans?.length
                ? tr(
                    "Imported from the saved referee session. Review or adjust before submitting.",
                  )
                : undefined
            }
          />
        )}
        {record.blocker ? (
          <p className="notice">{tr(record.blocker)}</p>
        ) : (
          <>
            <label className="field">
              <span>
                {tr("Public result note (optional, visible after publication)")}
              </span>
              <textarea
                rows={2}
                maxLength={1000}
                value={publicNote}
                onChange={(e) => setPublicNote(e.target.value)}
              />
            </label>
            <Operation
              label={tr("Submit proposed result")}
              action="submit_referee"
              data={data}
              slug={slug}
              extra={{
                refereeRevision: record.revision,
                dependencyFingerprint: record.dependencyFingerprint,
                bans,
                publicNote,
              }}
              onError={onError}
            />
          </>
        )}
      </section>
    </ReadOnlyFields>
  );
}

function BansBackfillEditor({
  data,
  slug,
  revision,
  savedBans,
  playedBeatmapIds,
  isPublished,
  onError,
}: {
  data: MatchReview;
  slug: string;
  revision: number;
  savedBans: readonly MatchBan[];
  playedBeatmapIds: ReadonlySet<number>;
  isPublished: boolean;
  onError: (message: string) => void;
}) {
  const tr = useAppTranslations();
  const [bans, setBans] = useState<MatchBan[]>(() => [...savedBans]);
  const serialize = (items: readonly MatchBan[]) =>
    JSON.stringify(
      items.map((item) => [item.teamId, item.beatmapId, item.category]),
    );
  const dirty = serialize(bans) !== serialize(savedBans);
  return (
    <div className={styles.banBackfill}>
      <MatchBansEditor
        pool={data.context.pool}
        teams={data.context.teams}
        bans={bans}
        onChange={setBans}
        playedBeatmapIds={playedBeatmapIds}
        heading={
          isPublished
            ? tr("Edit published match bans")
            : tr("Edit recorded match bans")
        }
        description={
          isPublished
            ? tr(
                "Record or correct banned beatmaps on this published match without altering game scores or standings.",
              )
            : tr(
                "Record or adjust banned beatmaps on the active result revision.",
              )
        }
      />
      <div className="actions">
        <Operation
          label={tr("Save match bans")}
          action="update_bans"
          data={data}
          slug={slug}
          disabled={!dirty}
          extra={{ revision, bans }}
          onError={onError}
        />
      </div>
    </div>
  );
}

function RefereeResultGames({
  data,
  games,
}: {
  data: MatchReview;
  games: NonNullable<MatchReview["refereeReview"]>["games"];
}) {
  const tr = useAppTranslations();
  return (
    <ol className={styles.games}>
      {games.map((game, i) => (
        <li key={game.attemptId} className={styles.refereeGame}>
          <span>
            {tr("Game ")}
            {i + 1} · {game.category} ·{" "}
            <a
              className="text-link"
              href={`https://osu.ppy.sh/beatmaps/${game.beatmapId}`}
            >
              {tr("Beatmap {value0}", { value0: game.beatmapId })}
            </a>
          </span>
          <strong>
            {game.winnerTeamId
              ? data.context.teams.find((team) => team.id === game.winnerTeamId)
                  ?.name
              : tr("Tied game")}
          </strong>
        </li>
      ))}
    </ol>
  );
}

export function MatchReviewPanel({
  data,
  slug,
}: {
  data: MatchReview;
  slug: string;
}) {
  const readOnly = useStaffReadOnly() || !data.context.canRecord;
  const tr = useAppTranslations();

  const [match, setMatch] = useState("");

  const [requestKey, setKey] = useState(() => crypto.randomUUID());
  const [notice, setNotice] = useState("");
  const [progression, setProgression] = useState(false);
  const [reviewKind, setReviewKind] = useState<"mp" | "referee">(
    data.refereeReview && (!data.source || data.current?.proposal?.referee)
      ? "referee"
      : "mp",
  );
  const referee = data.refereeReview;
  const showReferee = Boolean(
    referee && (reviewKind === "referee" || !data.source),
  );
  const { context } = data;
  const state = context.result;
  const base = `/api/admin/tournaments/${slug}/matches/${context.fixture.id}`;
  return (
    <StaffReadOnlyContext value={readOnly}>
      <div className={styles.workspace}>
        {notice && (
          <p className="notice error-text" role="alert">
            {tr(notice)}
          </p>
        )}
        <section className={`panel ${styles.reviewCard}`}>
          <h2>{tr("Import official multiplayer data")}</h2>
          <div className={styles.importControls}>
            <label className="field">
              <span>{tr("osu! MP link or match ID")}</span>
              <input
                type="text"
                disabled={readOnly}
                inputMode="url"
                maxLength={250}
                value={match}
                onChange={(e) => setMatch(e.target.value)}
                placeholder="https://osu.ppy.sh/community/matches/…"
              />
            </label>
            <ConfirmMutation
              requireConfirmation={false}
              canConfirm={Boolean(match.trim())}
              loadingFeedback="button"
              className="secondary"
              label={tr("Retrieve match data")}
              title={tr("Import an official osu! match snapshot")}
              description={tr(
                "The provider snapshot will be stored for staff review. Any existing published result stays unchanged.",
              )}
              url={`${base}/imports`}
              payload={{
                requestKey,
                expectedVersion: state?.version ?? 0,
                expectedFixtureVersion: context.fixture.version,
                match,
                confirmed: true,
              }}
              onSuccess={() => {
                setKey(crypto.randomUUID());
                setNotice("");
              }}
            />
          </div>
          {data.sourceError && (
            <p className="notice">{matchReviewMessage(tr, data.sourceError)}</p>
          )}
          {data.source && (
            <div className={styles.importSource}>
              <div className={styles.sourceMeta}>
                <a
                  className="text-link"
                  href={`https://osu.ppy.sh/community/matches/${data.source.match.id}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {tr("MP #")}
                  {data.source.match.id} ↗
                </a>
                <span>{data.source.match.title}</span>
                <span className="small muted">
                  {data.source.complete
                    ? tr("Completed source history")
                    : tr("Incomplete / ongoing source")}
                </span>
              </div>

              <details>
                <summary>{tr("Advanced source details")}</summary>
                <p className="small muted">
                  {tr("Retrieved at {value0}", {
                    value0: formatDate(
                      data.source.fetchedAt,
                      context.fixture.timeZone,
                      tr.locale,
                    ),
                  })}
                </p>
                <p className="break-anywhere">
                  {tr("Fingerprint: ")}
                  {data.source.fingerprint}
                </p>
                <p>
                  {data.source.pages} {tr(" API pages · ")}
                  {data.source.events.length} {tr("normalized events")}
                </p>
              </details>
            </div>
          )}
        </section>
        <section className={`panel ${styles.reviewCard}`}>
          <h2>
            {context.round.stage === "exhibition"
              ? tr("Exhibition sides")
              : tr("Official teams and scoring rules")}
          </h2>
          <div className={styles.officialTeams}>
            {context.teams.map((team) => (
              <div key={team.id} className={styles.officialTeam}>
                <h3>{team.name}</h3>
                {team.members.length ? (
                  <ul className={styles.officialRoster}>
                    {team.members.map((member) => (
                      <li key={member.osuId}>
                        <span>{member.username}</span>
                        <span className={styles.rosterId}>#{member.osuId}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted small">
                    {context.fixture.openExhibition
                      ? tr(
                          "Open participation; sides follow each game’s recorded red and blue colors.",
                        )
                      : tr("No published roster")}
                  </p>
                )}
              </div>
            ))}
          </div>
          {context.round.stage === "exhibition" ? (
            <p className="muted">
              {tr(
                "Exhibition results sum each side’s recorded MP scores per game and count wins and ties across the games you include.",
              )}
            </p>
          ) : (
            <details className={styles.officialRules}>
              <summary>{tr("Configured round scoring rules")}</summary>
              {context.round.scoringRules ? (
                <pre className="rules-json">
                  {JSON.stringify(context.round.scoringRules, null, 2)}
                </pre>
              ) : (
                <p className="notice">
                  {tr(
                    "Awaiting approved scoring configuration. No winner will be assumed.",
                  )}
                </p>
              )}
            </details>
          )}
        </section>
        <div className={`panel ${styles.reviewCard}`}>
          {(referee || data.source) && (
            <div className={styles.sourcePicker}>
              <h2 id="result-source-heading">{tr("Result source")}</h2>
              {referee && data.source ? (
                <select
                  aria-labelledby="result-source-heading"
                  value={reviewKind}
                  onChange={(e) =>
                    setReviewKind(
                      e.target.value === "referee" ? "referee" : "mp",
                    )
                  }
                >
                  <option value="mp">{tr("MP Link")}</option>
                  <option value="referee">{tr("Referee record")}</option>
                </select>
              ) : (
                <span>
                  {data.source ? tr("MP Link") : tr("Referee record")}
                </span>
              )}
            </div>
          )}
          {referee && (
            <div hidden={!showReferee}>
              <RefereeResultReview
                key={`${referee.revision}-${referee.dependencyFingerprint}`}
                data={data}
                slug={slug}
                onError={setNotice}
              />
            </div>
          )}
          {data.source && (
            <div hidden={showReferee}>
              <SourceReview
                key={`${data.importId}-${context.fixture.version}-${context.round.version}-${context.pool?.version ?? 0}`}
                data={data}
                slug={slug}
                onError={setNotice}
              />
            </div>
          )}
          <section className={styles.release} aria-labelledby="release-heading">
            <h2 id="release-heading">{tr("Approval and publication")}</h2>
            <p>
              {state?.state === "submitted"
                ? tr("Pending approval")
                : state?.state === "approved" && data.current?.approvedAt
                  ? tr("Approved result")
                  : data.current
                    ? tr("Draft result")
                    : tr("No proposed result")}{" "}
              · {data.published ? tr("Published result") : tr("Not published")}
            </p>
            {data.current?.proposal && (
              <>
                <p>
                  {tr("Current proposal: ")}
                  {data.current.proposal.series.homeWins} :{" "}
                  {data.current.proposal.series.awayWins} ·{" "}
                  {data.current.approvedAt
                    ? tr("Approved")
                    : tr("Awaiting approval")}
                </p>
                {!!data.current.proposal.bans?.length && (
                  <MatchBansSummary
                    bans={data.current.proposal.bans}
                    teams={context.teams}
                  />
                )}
              </>
            )}
            {data.current?.proposal?.referee && (
              <details>
                <summary>{tr("Referee-recorded map outcomes")}</summary>
                <RefereeResultGames
                  data={data}
                  games={data.current.proposal.referee.games}
                />
              </details>
            )}
            {data.published?.proposal && (
              <p>
                {tr("Published score: ")}
                {data.published.proposal.series.homeWins} :{" "}
                {data.published.proposal.series.awayWins}
                {tr(". It remains visible while a correction is under review.")}
              </p>
            )}
            {data.dependents.length > 0 && (
              <div>
                <h3>
                  {tr("Dependent fixtures requiring review after a correction")}
                </h3>
                <ul>
                  {data.dependents.map((f) => (
                    <li key={f.id}>
                      <Link
                        className="text-link"
                        href={`/admin/tournaments/${slug}/matches/${f.id}`}
                      >
                        {f.label}
                      </Link>{" "}
                      ·{" "}
                      {f.published
                        ? tr("Published fixture")
                        : tr("Private fixture")}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {context.canApprove ? (
              state &&
              state.currentRevision > 0 && (
                <>
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={progression}
                      onChange={(e) => setProgression(e.target.checked)}
                    />
                    {tr(
                      "I reviewed the effect on dependent fixtures and public standings or brackets",
                    )}
                  </label>
                  <div className="actions">
                    {state?.state === "submitted" && (
                      <>
                        {progression && (
                          <Operation
                            label={tr("Approve & publish result")}
                            action="approve_publish"
                            data={data}
                            slug={slug}
                            extra={{
                              revision: state.currentRevision,
                              progressionAcknowledged: true,
                            }}
                            onError={setNotice}
                          />
                        )}
                        <Operation
                          label={tr("Reject proposed result")}
                          action="reject"
                          data={data}
                          slug={slug}
                          extra={{ revision: state.currentRevision }}
                          onError={setNotice}
                        />
                      </>
                    )}
                    {state?.state === "approved" &&
                      progression &&
                      state.currentRevision !== state.publishedRevision && (
                        <Operation
                          label={tr("Publish approved result")}
                          action="publish"
                          data={data}
                          slug={slug}
                          extra={{
                            revision: state.currentRevision,
                            progressionAcknowledged: true,
                          }}
                          onError={setNotice}
                        />
                      )}
                    {state?.publishedRevision && (
                      <Operation
                        label={tr("Unpublish result")}
                        action="unpublish"
                        data={data}
                        slug={slug}

                        onError={setNotice}
                      />
                    )}
                    {state && state.currentRevision > 0 && progression && (
                      <Operation
                        label={tr("Withdraw official result")}
                        action="void"
                        data={data}
                        slug={slug}
                        extra={{ progressionAcknowledged: true }}
                        onError={setNotice}
                      />
                    )}
                  </div>
                  {(() => {
                    const target = data.published ?? data.current;
                    if (
                      !target?.proposal ||
                      context.fixture.status === "cancelled" ||
                      (!context.pool && !target.proposal.bans?.length)
                    )
                      return null;
                    const playedIds = new Set<number>(
                      target.proposal.referee
                        ? target.proposal.referee.games.map((g) => g.beatmapId)
                        : target.proposal.games.flatMap((g) =>
                            g.beatmapId !== null ? [g.beatmapId] : [],
                          ),
                    );
                    const savedBans = target.proposal.bans ?? [];
                    return (
                      <BansBackfillEditor
                        key={`${target.revision}-${state.version}-${savedBans.map((b) => `${b.teamId}:${b.beatmapId}`).join(",")}`}
                        data={data}
                        slug={slug}
                        revision={target.revision}
                        savedBans={savedBans}
                        playedBeatmapIds={playedIds}
                        isPublished={Boolean(data.published)}
                        onError={setNotice}
                      />
                    );
                  })()}
                </>
              )
            ) : (
              <p className="notice">
                {tr("An Admin must approve and publish submitted results.")}
              </p>
            )}
          </section>
        </div>
        <section className={styles.history}>
          <h2>{tr("Review history")}</h2>
          <div className={styles.reviewSection}>
            {data.revisions.map((r) => (
              <details className="panel" key={r.revision}>
                <summary>
                  {r.revision === state?.publishedRevision
                    ? tr("Published result")
                    : r.approvedAt
                      ? tr("Approved result")
                      : tr("Submitted result")}{" "}
                  ·{" "}
                  {formatDate(r.createdAt, context.fixture.timeZone, tr.locale)}
                </summary>
                {r.reason && <p>{r.reason}</p>}
                <p>
                  {tr("Submitted by osu! ID ")}
                  {r.createdBy}
                </p>
                {r.proposal && (
                  <>
                    <p>
                      {tr("Score ")}
                      {r.proposal.series.homeWins} :{" "}
                      {r.proposal.series.awayWins}
                    </p>
                    {!!r.proposal.bans?.length && (
                      <MatchBansSummary
                        bans={r.proposal.bans}
                        teams={context.teams}
                      />
                    )}
                  </>
                )}
                {r.approvedBy && (
                  <p>
                    {tr("Approved by osu! ID ")}
                    {r.approvedBy}
                  </p>
                )}
                <details>
                  <summary>{tr("Technical provenance")}</summary>
                  <p>
                    {tr("Result reference: ")}
                    {r.revision} {tr(" · Scoring release:")}{" "}
                    {r.proposal
                      ? (r.proposal.rulesSnapshot?.version ??
                        tr("Recorded MP scores"))
                      : tr("Unavailable")}
                  </p>
                </details>
              </details>
            ))}
            {!data.revisions.length && (
              <p className="muted">{tr("No results submitted.")}</p>
            )}
          </div>
        </section>
      </div>
    </StaffReadOnlyContext>
  );
}
