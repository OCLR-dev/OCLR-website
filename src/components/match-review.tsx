"use client";

import { InfoNote } from "@/components/info-note";
import {
  ReadOnlyFields,
  StaffReadOnlyContext,
  useStaffReadOnly,
} from "./staff-read-only";
import { useAppTranslations } from "@/i18n/shared";
import { matchReviewMessage } from "@/i18n/match-review";
import { competitionStageLabel } from "@/lib/competition-stage";
import { displayTimeZone } from "@/lib/edition-time";
import { formatDate } from "@/lib/editions";
import type { FixtureStatus } from "@/lib/fixture-status";
import { slotLabel } from "@/lib/mappool-model";
import { modCategoryFromLabel } from "@/lib/mod-category";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { MatchReview } from "@/lib/result-review";
import {
  hasMatchClosureEvent,
  OPEN_MATCH_WARNING,
  SYSTEM_RESULT_APPROVER,
  type GameDecision,
  type MatchBan,
} from "@/lib/match-model";
import { gameReviewBlockers, previewNewMpReview } from "@/lib/match-scoring";
import {
  buildAutoReviewPlan,
  canApplyReviewSuggestions,
  computeInitialAutoReview,
  decisionsFromAutoPlan,
  isAutoConfirmedTb,
  formatManualModSummary,
  type ManualPlayerModsMap,
} from "@/lib/match-review-auto";
import { MatchAutoApproval } from "./match-auto-approval";
import { ConfirmMutation } from "./confirm-mutation";
import { DiscordResultRepost } from "./discord-result-repost";
import { MatchBansEditor, MatchBansSummary } from "./match-bans-editor";
import { MatchScoreSupplement } from "./match-review-score-supplement";
import { ModPillPicker } from "./mod-pill-picker";
import styles from "./match-review.module.css";

function Operation({
  label,
  action,
  data,
  slug,
  extra = {},
  disabled = false,
  className,
  onError,
}: {
  label: string;
  action: string;
  data: MatchReview;
  slug: string;
  extra?: Record<string, unknown>;
  disabled?: boolean;
  className?: string;
  onError: (message: string) => void;
}) {
  const tr = useAppTranslations();

  const [requestKey, setKey] = useState(() => crypto.randomUUID());
  const [decisionNote, setDecisionNote] = useState("");
  const needsExplanation = action === "reject" || action === "void";
  const submitting = action === "submit" || action === "submit_referee";
  return (
    <ConfirmMutation
      loadingFeedback="button"
      refreshAfterRequest={!submitting}
      className={className}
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
        if (submitting) {
          const fixtureId = encodeURIComponent(data.context.fixture.id);
          window.location.replace(
            `/admin/tournaments/${encodeURIComponent(slug)}/matches?submitted=${fixtureId}#match-${fixtureId}`,
          );
          return;
        }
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
  const [decisions, setDecisions] = useState<Record<number, GameDecision>>(() =>
    computeInitialAutoReview(source, data.context, Boolean(data.diff)),
  );
  const [selected, setSelected] = useState<number[]>([]);
  const [exclusionReason, setExclusionReason] = useState("");
  const [manualMods, setManualMods] = useState<ManualPlayerModsMap>({});
  const [editingModsGames, setEditingModsGames] = useState<
    Record<number, boolean>
  >({});
  const [filterMode, setFilterMode] = useState<"all" | "attention">("all");
  const [pendingFocusGameId, setPendingFocusGameId] = useState<number | null>(
    null,
  );
  const [rulesConfirmed, setRules] = useState(false);
  const [sourceConfirmed, setSource] = useState(false);
  const [publicNote, setNote] = useState("");
  const [bans, setBans] = useState<MatchBan[]>(
    () => data.current?.proposal?.bans ?? data.context.refereeBans ?? [],
  );
  const reviewGamesId = useId();
  const list = Object.values(decisions);
  const preview = previewNewMpReview(source, data.context, list);
  const autoPlan = buildAutoReviewPlan(preview, data.context, manualMods);
  const playedBeatmapIds = new Set<number>(
    preview.games.flatMap((g) =>
      g.decision?.included && g.game.beatmapId !== null
        ? [g.game.beatmapId]
        : [],
    ),
  );
  const activeBans = bans.filter((ban) => !playedBeatmapIds.has(ban.beatmapId));
  const poolEntries = data.context.pool?.entries ?? [];
  const needsExplanation = (gameId: number) =>
    !exhibition && autoPlan.byGame[gameId].action === "manual";
  const gameNeedsReview = (game: (typeof preview.games)[number]) =>
    !game.decision ||
    gameReviewBlockers(game, exhibition).length > 0 ||
    (game.decision.included &&
      needsExplanation(game.game.id) &&
      !game.decision.reason.trim());
  const nextGameIndex = preview.games.findIndex(gameNeedsReview);
  const nextGame = nextGameIndex < 0 ? undefined : preview.games[nextGameIndex];
  const readyToSubmit = preview.canSubmit && !nextGame;
  const confirmed = (exhibition || rulesConfirmed) && sourceConfirmed;
  const suggestionsAvailable =
    canApplyReviewSuggestions(source, Boolean(data.diff)) &&
    Object.values(autoPlan.byGame).some(
      (suggestion) =>
        suggestion.action !== "manual" && !decisions[suggestion.gameId],
    );

  function clearReviewConfirmation() {
    setRules(false);
    setSource(false);
  }

  const resolvePlayerName = (osuId: number | null) =>
    data.context.teams.flatMap((t) => t.members).find((m) => m.osuId === osuId)
      ?.username ??
    (data.context.fixture.openExhibition
      ? source.players?.find((player) => player.osuId === osuId)?.username
      : undefined) ??
    tr("osu! ID {value0}", {
      value0: osuId ?? "unavailable",
    });

  function setGameManualMods(
    gameId: number,
    overrides: Record<number, string[]>,
  ) {
    clearReviewConfirmation();
    const reset = Object.keys(overrides).length === 0;
    const next = { ...manualMods };
    if (reset) delete next[gameId];
    else next[gameId] = overrides;
    setManualMods(next);
    if (decisions[gameId]?.included)
      update(gameId, {
        complianceConfirmed:
          reset &&
          isAutoConfirmedTb(
            buildAutoReviewPlan(preview, data.context).byGame[gameId],
          ),
      });
  }

  function setPlayerManualMods(
    gameId: number,
    osuId: number,
    nextMods: string[] | undefined,
  ) {
    const overrides = { ...manualMods[gameId] };
    if (nextMods === undefined) delete overrides[osuId];
    else overrides[osuId] = nextMods;
    setGameManualMods(gameId, overrides);
  }

  function applyAutoSuggestions() {
    if (!suggestionsAvailable) return;
    clearReviewConfirmation();
    setDecisions((old) => decisionsFromAutoPlan(autoPlan, old));
    setSelected([]);
  }

  function quickIncludeGame(gameId: number) {
    clearReviewConfirmation();
    setDecisions((old) => ({
      ...old,
      [gameId]: {
        gameId,
        included: true,
        reason: "",
        complianceConfirmed: isAutoConfirmedTb(autoPlan.byGame[gameId]),
        substitutions: old[gameId]?.substitutions ?? [],
      },
    }));
  }

  function quickExcludeGame(gameId: number, reason: string) {
    clearReviewConfirmation();
    setDecisions((old) => ({
      ...old,
      [gameId]: {
        gameId,
        included: false,
        reason,
        complianceConfirmed: false,
        substitutions: old[gameId]?.substitutions ?? [],
      },
    }));
  }

  const quickExclusionPresets = [
    { label: tr("Warmup"), value: "Warmup (outside mappool)" },
    { label: tr("Rematch / Replay"), value: "Rematch / replay excluded" },
    {
      label: tr("Disconnect / Abort"),
      value: "Aborted due to player disconnect",
    },
    { label: tr("Extra game"), value: "Extra game after series decided" },
  ];

  const gameHasAttentionFlag = (g: (typeof preview.games)[number]) => {
    const suggestion = autoPlan.byGame[g.game.id];
    return Boolean(
      g.problems.length ||
        (!exhibition && g.warnings.length) ||
        (!exhibition && suggestion.modCheck.status === "needs_review") ||
        (!exhibition && suggestion.lineupIssues.length > 0),
    );
  };

  const gameNeedsAttentionFilter = (g: (typeof preview.games)[number]) =>
    gameNeedsReview(g) ||
    gameHasAttentionFlag(g) ||
    autoPlan.byGame[g.game.id]?.action === "manual";

  const attentionCount = preview.games.filter(gameNeedsAttentionFilter).length;

  const focusReviewGame = (gameId: number) => {
    const details = document.getElementById(`${reviewGamesId}-${gameId}`);
    if (!(details instanceof HTMLDetailsElement)) return false;
    details.open = true;
    const summary = details.querySelector("summary");
    summary?.scrollIntoView({ behavior: "smooth", block: "center" });
    summary?.focus({ preventScroll: true });
    return true;
  };

  function openReviewGame(gameId: number) {
    if (focusReviewGame(gameId)) return;
    if (filterMode !== "all") {
      setFilterMode("all");
      setPendingFocusGameId(gameId);
    }
  }

  useEffect(() => {
    if (pendingFocusGameId === null) return;
    const gameId = pendingFocusGameId;
    const raf = window.requestAnimationFrame(() => {
      const details = document.getElementById(`${reviewGamesId}-${gameId}`);
      if (details instanceof HTMLDetailsElement) {
        details.open = true;
        const summary = details.querySelector("summary");
        summary?.scrollIntoView({ behavior: "smooth", block: "center" });
        summary?.focus({ preventScroll: true });
      }
      setPendingFocusGameId(null);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [pendingFocusGameId, reviewGamesId]);
  const teamName = (id: string | null) =>
    data.context.teams.find((t) => t.id === id)?.name ?? tr("Unresolved");
  const eligible = preview.games.filter(
    (g) =>
      selected.includes(g.game.id) &&
      autoPlan.byGame[g.game.id].action === "include",
  );
  const allSelected =
    source.games.length > 0 && selected.length === source.games.length;
  function applySelected(included: boolean) {
    clearReviewConfirmation();
    const ids = included ? eligible.map((g) => g.game.id) : selected;
    setDecisions((old) => {
      const next = { ...old };
      for (const id of ids) {
        next[id] = {
          gameId: id,
          included,
          reason: included
            ? (old[id]?.included ? old[id].reason : "")
            : exclusionReason.trim(),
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
    clearReviewConfirmation();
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
  const [home, away] = data.context.teams;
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
          <div className={styles.autoCheckBanner}>
            <div className={styles.autoCheckInfo}>
              <div className={styles.autoCheckTitleRow}>
                <strong>{tr("Auto-check summary")}</strong>
                <span className={styles.statusPill} data-tone="ok">
                  {tr("{value0} suggested include", {
                    value0: autoPlan.suggestedIncludeCount,
                  })}
                </span>
                {autoPlan.suggestedExcludeCount > 0 && (
                  <span className={styles.statusPill} data-tone="neutral">
                    {tr("{value0} suggested exclude", {
                      value0: autoPlan.suggestedExcludeCount,
                    })}
                  </span>
                )}
                {autoPlan.needsManualCount > 0 && (
                  <span className={styles.statusPill} data-tone="warn">
                    {tr("{value0} need manual review", {
                      value0: autoPlan.needsManualCount,
                    })}
                  </span>
                )}
              </div>
              <p className="small muted">
                {tr(
                  "Suggestions fill undecided games. Verify the evidence and confirm the review before submitting.",
                )}
              </p>
            </div>
            <div className={styles.autoCheckActions}>
              <button
                type="button"
                className="button"
                disabled={!suggestionsAvailable}
                onClick={applyAutoSuggestions}
              >
                {tr("Apply auto-check suggestions")}
              </button>
              <div
                className={styles.filterToggleGroup}
                role="group"
                aria-label={tr("Filter games")}
              >
                <button
                  type="button"
                  className={`secondary ${styles.filterPill}`}
                  aria-pressed={filterMode === "all"}
                  onClick={() => setFilterMode("all")}
                >
                  {tr("All ({value0})", { value0: preview.games.length })}
                </button>
                <button
                  type="button"
                  className={`secondary ${styles.filterPill}`}
                  aria-pressed={filterMode === "attention"}
                  onClick={() => setFilterMode("attention")}
                >
                  {tr("Needs review ({value0})", { value0: attentionCount })}
                </button>
              </div>
            </div>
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
              <label className={styles.batchReasonField}>
                <span className="sr-only">{tr("Shared exclusion reason")}</span>
                <input
                  value={exclusionReason}
                  maxLength={1000}
                  placeholder={tr("Shared exclusion reason")}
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
            const suggestion = autoPlan.byGame[g.game.id];
            const modCheck = suggestion.modCheck;
            const tbConfirmed =
              decision?.complianceConfirmed && isAutoConfirmedTb(suggestion);
            const poolMatches =
              g.game.beatmapId !== null
                ? poolEntries.filter((e) => e.beatmapId === g.game.beatmapId)
                : [];
            const poolEntry =
              poolMatches.length === 1 ? poolMatches[0] : undefined;
            const slot = poolEntry
              ? slotLabel(poolEntry.category, poolEntry.position)
              : null;
            const needsAttention = gameHasAttentionFlag(g);
            if (filterMode === "attention" && !gameNeedsAttentionFilter(g)) {
              return null;
            }
            const gameManualOverrides = manualMods[g.game.id] ?? {};
            const hasManualOverrides =
              Object.keys(gameManualOverrides).length > 0;
            const modsNote = hasManualOverrides
              ? formatManualModSummary(
                  modCheck.players.filter((p) => p.source === "manual"),
                  resolvePlayerName,
                )
              : "";
            const isEditingMods =
              editingModsGames[g.game.id] ??
              (modCheck.isFm && modCheck.status === "needs_review");
            const canQuickInclude = suggestion.action === "include";
            const homeWon =
              g.homeScore !== null &&
              g.awayScore !== null &&
              g.homeScore > g.awayScore;
            const awayWon =
              g.homeScore !== null &&
              g.awayScore !== null &&
              g.awayScore > g.homeScore;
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
              <div
                className={styles.gameRow}
                key={g.game.id}
                data-decision={
                  decision
                    ? decision.included
                      ? "included"
                      : "excluded"
                    : "unreviewed"
                }
              >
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
                  open={
                    (modCheck.isFm && modCheck.status === "needs_review") ||
                    undefined
                  }
                >
                  <summary>
                    <span className={styles.gameTitleGroup}>
                      <span className={styles.gameIdx}>
                        {`#${String(i + 1).padStart(2, "0")}`}
                      </span>
                      {slot && poolEntry && (
                        <span
                          className={styles.banModBadge}
                          data-mod={modCategoryFromLabel(poolEntry.category)}
                        >
                          {slot}
                        </span>
                      )}
                      <strong className={styles.gameTitle}>
                        {g.game.beatmap?.title ??
                          (g.game.beatmapId
                            ? tr("Beatmap {value0}", {
                                value0: g.game.beatmapId,
                              })
                            : tr("Unavailable beatmap"))}
                      </strong>
                      {g.exMode && (
                        <span className={styles.inlineTag} data-tone="info">
                          {tr("EX mode")}
                        </span>
                      )}
                      {suggestion.exLineupVerified && (
                        <span className={styles.inlineTag} data-tone="ok">
                          {tr("EX lineup verified")}
                        </span>
                      )}
                      {!exhibition && modCheck.isFm && (
                        <span
                          className={styles.inlineTag}
                          data-tone={modCheck.status === "ok" ? "ok" : "warn"}
                        >
                          {modCheck.status === "ok"
                            ? tr(
                                "FM OK · {value0}/{value1} vs {value2}/{value3}",
                                {
                                  value0: modCheck.homeFmLoadedCount,
                                  value1: modCheck.homePlayerCount,
                                  value2: modCheck.awayFmLoadedCount,
                                  value3: modCheck.awayPlayerCount,
                                },
                              )
                            : tr("FM review needed")}
                        </span>
                      )}
                      {!exhibition &&
                        !modCheck.isFm &&
                        modCheck.status === "ok" && (
                          <span className={styles.inlineTag} data-tone="ok">
                            {tr("Mods OK")}
                          </span>
                        )}
                      {needsAttention && (
                        <span className={styles.inlineTag} data-tone="warn">
                          {tr("Needs attention")}
                        </span>
                      )}
                    </span>
                    <span className={styles.score}>
                      <span
                        data-side={homeWon ? "home" : undefined}
                        className={homeWon ? styles.scoreWin : styles.scoreMute}
                      >
                        {g.homeScore !== null
                          ? g.homeScore.toLocaleString()
                          : "—"}
                      </span>
                      <span className={styles.scoreSep}> : </span>
                      <span
                        data-side={awayWon ? "away" : undefined}
                        className={awayWon ? styles.scoreWin : styles.scoreMute}
                      >
                        {g.awayScore !== null
                          ? g.awayScore.toLocaleString()
                          : "—"}
                      </span>
                    </span>
                    <span
                      className={styles.gameDecisionPill}
                      data-state={
                        decision
                          ? decision.included
                            ? "included"
                            : "excluded"
                          : "unreviewed"
                      }
                    >
                      {decision
                        ? decision.included
                          ? tr("Included")
                          : tr("Excluded")
                        : tr("Unreviewed")}
                    </span>
                  </summary>
                  <div className={styles.gameContent}>
                    <div className={styles.gameMetaRow}>
                      <p className="muted">
                        {tr("Game ID ")}
                        {g.game.id} ·{" "}
                        {g.game.teamType ?? tr("Unknown team mode")} ·{" "}
                        {g.game.scoringType ?? tr("Unknown scoring")} ·{" "}
                        {tr("Lobby mods:")}{" "}
                        {g.game.problems.includes(
                          "Game mod data is unavailable.",
                        )
                          ? tr("Unavailable")
                          : g.game.mods.join(", ") || "NM"}
                      </p>
                      <div className={styles.gameMetaActions}>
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
                        <button
                          type="button"
                          className={`secondary ${styles.compactActionBtn}`}
                          aria-pressed={isEditingMods}
                          onClick={() =>
                            setEditingModsGames((old) => ({
                              ...old,
                              [g.game.id]: !isEditingMods,
                            }))
                          }
                        >
                          {isEditingMods
                            ? tr("Done editing mods")
                            : tr("Select / verify player mods")}
                        </button>
                      </div>
                    </div>
                    {!exhibition &&
                      (modCheck.isFm ||
                        modCheck.issues.length > 0 ||
                        hasManualOverrides) && (
                        <div
                          className={styles.fmCheckCard}
                          data-tone={modCheck.status === "ok" ? "ok" : "warn"}
                        >
                          <div className={styles.fmCheckHead}>
                            <strong>
                              {modCheck.isFm
                                ? modCheck.fmMode === "force_mod"
                                  ? tr("Force Mod verification")
                                  : tr("Free Mod auto-check")
                                : tr("Mod compliance check")}
                            </strong>
                            {modCheck.isFm && (
                              <span className="small">
                                {home.name}: {modCheck.homeFmLoadedCount}/
                                {modCheck.homePlayerCount} · {away.name}:{" "}
                                {modCheck.awayFmLoadedCount}/
                                {modCheck.awayPlayerCount}
                              </span>
                            )}
                          </div>
                          {modCheck.isFm && modCheck.fmRestrictions && (
                            <p className="small">
                              {tr("Configured FM restrictions: {value0}", {
                                value0: modCheck.fmRestrictions,
                              })}
                            </p>
                          )}
                          {modCheck.issues.length > 0 ? (
                            <ul className={styles.fmIssueList}>
                              {modCheck.issues.map((issue, idx) => (
                                <li key={idx}>
                                  {matchReviewMessage(tr, issue)}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="small">
                              {tr(
                                "All players' loaded mods match the expected slot rules.",
                              )}
                            </p>
                          )}
                          {hasManualOverrides && (
                            <div className={styles.fmOverrideBar}>
                              <span className="small muted">
                                {tr(
                                  "Manual mod selections are active for this game.",
                                )}
                              </span>
                              <div className={styles.fmOverrideBtns}>
                                <button
                                  type="button"
                                  className={`secondary ${styles.compactActionBtn}`}
                                  disabled={
                                    !decision?.included ||
                                    !!decision.reason.trim() ||
                                    modsNote.length > 1000
                                  }
                                  onClick={() =>
                                    update(g.game.id, {
                                      reason: modsNote,
                                      complianceConfirmed: false,
                                    })
                                  }
                                >
                                  {tr("Record verified mods in note")}
                                </button>
                                <button
                                  type="button"
                                  className={`secondary ${styles.compactActionBtn}`}
                                  onClick={() => setGameManualMods(g.game.id, {})}
                                >
                                  {tr("Reset all to MP auto-detected")}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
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
                            <th>{tr("Loaded mods")}</th>
                            <th>{tr("Score")}</th>
                            <th>{tr("Lobby side")}</th>
                            <th>{tr("Passed")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {g.players.map((p, n) => {
                            const pMod = modCheck.players[n];
                            const hasOverride =
                              p.osuId !== null &&
                              gameManualOverrides[p.osuId] !== undefined;
                            return (
                              <tr key={`${p.osuId}-${n}`}>
                                <td>{resolvePlayerName(p.osuId)}</td>
                                <td>
                                  {p.teamId
                                    ? `${teamName(p.teamId)} (${p.evidence})`
                                    : tr("Unresolved")}
                                </td>
                                <td className={styles.playerModsCell}>
                                  <div className={styles.playerModBadges}>
                                    {pMod.displayMods.map((code) => (
                                      <span
                                        key={code}
                                        className={styles.modChip}
                                        data-mod-code={code}
                                        data-invalid={
                                          pMod.disallowedMods.includes(code)
                                            ? "true"
                                            : undefined
                                        }
                                      >
                                        {code}
                                      </span>
                                    ))}
                                    <span
                                      className={styles.modSourceTag}
                                      data-source={pMod.source}
                                    >
                                      {pMod.source === "manual"
                                        ? tr("Manual")
                                        : tr("Auto")}
                                    </span>
                                  </div>
                                  {isEditingMods && p.osuId !== null && (
                                    <ModPillPicker
                                      compact={!modCheck.isFm}
                                      variant={modCheck.isFm ? "fm" : "full"}
                                      mods={pMod.rawMods}
                                      ariaLabel={tr("Mods for {value0}", {
                                        value0: resolvePlayerName(p.osuId),
                                      })}
                                      onChange={(next) =>
                                        setPlayerManualMods(
                                          g.game.id,
                                          p.osuId!,
                                          next,
                                        )
                                      }
                                      onReset={
                                        hasOverride
                                          ? () =>
                                              setPlayerManualMods(
                                                g.game.id,
                                                p.osuId!,
                                                undefined,
                                              )
                                          : undefined
                                      }
                                    />
                                  )}
                                </td>
                                <td>
                                  {p.total?.toLocaleString() ??
                                    tr("Unavailable")}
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
                            );
                          })}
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
                            clearReviewConfirmation();
                            setDecisions((old) => {
                              const next = { ...old };
                              delete next[g.game.id];
                              return next;
                            });
                          } else {
                            update(g.game.id, {
                              included: e.target.value === "true",
                              reason: "",
                              complianceConfirmed:
                                e.target.value === "true" &&
                                isAutoConfirmedTb(suggestion),
                            });
                          }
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
                      (!decision.included || needsExplanation(g.game.id)) && (
                        <div className={styles.reasonBlock}>
                          {!decision.included && (
                            <div className={styles.reasonChipBar}>
                              <span className="small muted">
                                {tr("Quick reason:")}
                              </span>
                              {quickExclusionPresets.map((preset) => (
                                <button
                                  key={preset.value}
                                  type="button"
                                  className={`secondary ${styles.filterPill}`}
                                  aria-pressed={
                                    decision.reason === preset.value
                                  }
                                  onClick={() =>
                                    update(g.game.id, { reason: preset.value })
                                  }
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                          )}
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
                              required={
                                !decision.included ||
                                needsExplanation(g.game.id)
                              }
                              value={decision.reason}
                              onChange={(e) =>
                                update(g.game.id, { reason: e.target.value })
                              }
                            />
                          </label>
                        </div>
                      )}
                    {!exhibition && !tbConfirmed && (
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
                    {!exhibition &&
                      suggestion.lineupIssues.map((issue, n) => (
                        <p className="notice" key={`lineup-${n}`}>
                          {matchReviewMessage(tr, issue)}
                        </p>
                      ))}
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
                      {g.homeScore?.toLocaleString() ?? "—"} :{" "}
                      {g.awayScore?.toLocaleString() ?? "—"}.{" "}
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
                <div className={styles.quickRowActions}>
                  {canQuickInclude && !decision?.included && (
                    <button
                      type="button"
                      className={`secondary ${styles.quickRowBtn}`}
                      data-kind="include"
                      onClick={() => quickIncludeGame(g.game.id)}
                    >
                      {tr("Include")}
                    </button>
                  )}
                  {(!decision || decision.included) && (
                    <button
                      type="button"
                      className={`secondary ${styles.quickRowBtn}`}
                      data-kind="exclude"
                      onClick={() => {
                        quickExcludeGame(g.game.id, "");
                        openReviewGame(g.game.id);
                      }}
                    >
                      {tr("Exclude")}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <section
          className={styles.preview}
          aria-labelledby="review-preview-heading"
        >
          <div className={styles.previewHead}>
            <h3 id="review-preview-heading">{tr("New review preview")}</h3>
            {nextGame && (
              <button
                className="secondary"
                type="button"
                aria-controls={`${reviewGamesId}-${nextGame.game.id}`}
                onClick={() => openReviewGame(nextGame.game.id)}
              >
                {tr("Review game {value0}", { value0: nextGameIndex + 1 })}
              </button>
            )}
          </div>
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
          {(data.context.pool || activeBans.length > 0) && (
            <details className={styles.proposalBansDrawer}>
              <summary>
                <span>
                  {tr("Match banned beatmaps")} ({activeBans.length})
                </span>
                <span className="small muted">
                  {home.name}:{" "}
                  {activeBans
                    .filter((b) => b.teamId === home.id)
                    .map((b) => b.slot || b.category)
                    .join(", ") || tr("None")}{" "}
                  · {away.name}:{" "}
                  {activeBans
                    .filter((b) => b.teamId === away.id)
                    .map((b) => b.slot || b.category)
                    .join(", ") || tr("None")}
                </span>
              </summary>
              <div className={styles.proposalBansBody}>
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
              </div>
            </details>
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
          {readyToSubmit && !confirmed && (
            <p className="small muted">
              {tr("Confirm the review to submit a proposed result.")}
            </p>
          )}
          <Operation
            label={tr("Submit proposed result")}
            action="submit"
            data={data}
            slug={slug}
            disabled={!readyToSubmit || !confirmed}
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
  const [home, away] = data.context.teams;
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
          <details className={styles.proposalBansDrawer}>
            <summary>
              <span>
                {tr("Match banned beatmaps")} ({bans.length})
              </span>
              <span className="small muted">
                {home.name}:{" "}
                {bans
                  .filter((b) => b.teamId === home.id)
                  .map((b) => b.slot || b.category)
                  .join(", ") || tr("None")}{" "}
                · {away.name}:{" "}
                {bans
                  .filter((b) => b.teamId === away.id)
                  .map((b) => b.slot || b.category)
                  .join(", ") || tr("None")}
              </span>
            </summary>
            <div className={styles.proposalBansBody}>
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
            </div>
          </details>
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
  const usableRefereeBans =
    data.context.refereeBans?.filter(
      (ban) => !playedBeatmapIds.has(ban.beatmapId),
    ) ?? [];
  return (
    <div className={`panel ${styles.reviewCard}`}>
      <MatchBansEditor
        pool={data.context.pool}
        teams={data.context.teams}
        bans={bans}
        onChange={setBans}
        playedBeatmapIds={playedBeatmapIds}
        refereeBans={usableRefereeBans}
        onImportRefereeBans={
          usableRefereeBans.length > 0
            ? () =>
                setBans(
                  usableRefereeBans.map((ban, index) => ({
                    ...ban,
                    order: index + 1,
                  })),
                )
            : undefined
        }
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
      <div className={styles.banSaveBar}>
        <span className="small muted">
          {dirty
            ? tr("Unsaved ban changes ready to save.")
            : tr("Saved ban list matches the current revision.")}
        </span>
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

export type MatchReviewWorkspaceTab =
  | "release"
  | "review"
  | "streaming"
  | "history";

export function resolveMatchReviewTabFromHash(
  hash: string,
  hasStreaming: boolean,
): MatchReviewWorkspaceTab | null {
  const id = hash.replace(/^#/, "").trim().toLowerCase();
  if (!id) return null;
  if (
    id === "release" ||
    id === "release-heading" ||
    id === "bans" ||
    id === "bans-heading"
  ) {
    return "release";
  }
  if (
    id === "review" ||
    id === "games-heading" ||
    id === "result-source-heading" ||
    id === "referee-review-heading" ||
    id === "review-preview-heading"
  ) {
    return "review";
  }
  if (id === "streaming" || id === "broadcast") {
    return hasStreaming ? "streaming" : null;
  }
  if (id === "history" || id === "history-heading") {
    return "history";
  }
  return null;
}

export function MatchReviewPanel({
  data,
  slug,
  matchStatus,
  streamingPanel,
  streamingSummary,
}: {
  data: MatchReview;
  slug: string;
  matchStatus?: FixtureStatus;
  streamingPanel?: ReactNode;
  streamingSummary?: {
    streamerName: string | null;
    commentatorCount: number;
    hasVod: boolean;
  };
}) {
  const readOnly = useStaffReadOnly() || !data.context.canRecord;
  const tr = useAppTranslations();

  const { context } = data;
  const state = context.result;
  const hasProposal =
    data.published ||
    state?.state === "submitted" ||
    state?.state === "approved";
  const defaultTab: MatchReviewWorkspaceTab = hasProposal
    ? "release"
    : "review";

  const [activeTab, setActiveTab] =
    useState<MatchReviewWorkspaceTab>(defaultTab);
  const tabsRef = useRef<HTMLElement | null>(null);
  const workspaceId = useId();
  const hasStreaming = Boolean(streamingPanel);
  const tabId = (tab: MatchReviewWorkspaceTab) => `${workspaceId}-tab-${tab}`;
  const panelId = (tab: MatchReviewWorkspaceTab) =>
    `${workspaceId}-panel-${tab}`;

  function scrollToWorkspaceTarget(targetId?: string) {
    window.requestAnimationFrame(() => {
      const target = targetId ? document.getElementById(targetId) : null;
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }

  function selectTab(
    tab: MatchReviewWorkspaceTab,
    options?: { scroll?: boolean; targetId?: string },
  ) {
    setActiveTab(tab);
    if (options?.scroll || options?.targetId) {
      scrollToWorkspaceTarget(options.targetId);
    }
  }

  useEffect(() => {
    const syncFromHash = () => {
      const rawHash = window.location.hash;
      const resolved = resolveMatchReviewTabFromHash(rawHash, hasStreaming);
      if (!resolved) return;
      setActiveTab(resolved);
      const id = rawHash.replace(/^#/, "").trim();
      scrollToWorkspaceTarget(id || undefined);
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, [hasStreaming]);
  const [match, setMatch] = useState(
    () =>
      (data.source ? String(data.source.match.id) : null) ??
      (data.refereeMpId ? String(data.refereeMpId) : null) ??
      "",
  );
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
  const base = `/api/admin/tournaments/${slug}/matches/${context.fixture.id}`;
  const [home, away] = context.teams;
  const targetRevision = data.published ?? data.current;
  const activeProposal = targetRevision?.proposal ?? null;
  const recordedBans = activeProposal?.bans ?? [];
  const homeBanCount = recordedBans.filter((b) => b.teamId === home.id).length;
  const awayBanCount = recordedBans.filter((b) => b.teamId === away.id).length;
  const pendingBackfillCount =
    recordedBans.length === 0 && (context.refereeBans?.length ?? 0) > 0
      ? context.refereeBans!.length
      : 0;

  const statusText = matchStatus
    ? matchStatus === "in_progress"
      ? tr("In progress")
      : matchStatus === "ended"
        ? tr("Ended")
        : tr(matchStatus)
    : null;

  const publicationTone = data.published
    ? "ok"
    : state?.state === "approved"
      ? "ok"
      : state?.state === "submitted"
        ? "warn"
        : "neutral";

  const publicationBadge = data.published
    ? tr("Published · Rev #{value0}", { value0: data.published.revision })
    : state?.state === "approved" && data.current?.approvedAt
      ? tr("Approved · Rev #{value0}", { value0: data.current.revision })
      : state?.state === "submitted"
        ? tr("Pending approval")
        : data.current
          ? tr("Draft result")
          : tr("No proposed result");

  const showReleaseActions =
    context.canApprove &&
    state &&
    (state.state === "submitted" ||
      (state.state === "approved" &&
        state.currentRevision !== state.publishedRevision));

  return (
    <StaffReadOnlyContext value={readOnly}>
      <div className={styles.workspace}>
        {/* Top Breadcrumb Shortcut & Quick Links */}
        <div className={styles.topActionBar}>
          <Link
            className="text-link"
            href={`/admin/tournaments/${slug}/matches`}
          >
            {tr("← All matches")}
          </Link>
          <div className={styles.topQuickButtons}>
            {context.fixture.publishedAt && (
              <Link
                className="button secondary"
                href={`/tournaments/${slug}/matches/${context.fixture.id}`}
              >
                {tr("View public match ↗")}
              </Link>
            )}
            <Link
              className="button"
              href={`/admin/tournaments/${slug}/matches/${context.fixture.id}/referee`}
            >
              {tr("Referee panel")}
            </Link>
          </div>
        </div>

        {/* 1. Unified Match Command Header */}
        <section className={`panel ${styles.commandCard}`}>
          <div className={styles.cmdTop}>
            <div className={styles.cmdIdentity}>
              <span className={styles.eyebrowPill}>
                {tr(competitionStageLabel(context.round.stage))} /{" "}
                {context.round.name}
              </span>
              <h1 className={styles.cmdTitle}>{context.fixture.label}</h1>
              <span className={styles.statusPill} data-tone={publicationTone}>
                {publicationBadge}
              </span>
              {statusText && (
                <span className={styles.statusPill} data-tone="neutral">
                  {statusText}
                </span>
              )}
            </div>
            {state?.publishedAt && (
              <span className="small muted">
                {tr("Published · Updated")}{" "}
                {formatDate(
                  state.publishedAt,
                  context.fixture.timeZone,
                  tr.locale,
                )}
              </span>
            )}
          </div>

          <div className={styles.miniScoreboard}>
            <div className={styles.msTeam} data-side="home">
              <span>{home.name}</span>
              {activeProposal?.series.winnerTeamId === home.id && (
                <span className={styles.statusPill} data-tone="ok">
                  {tr("Winner")}
                </span>
              )}
            </div>
            <div className={styles.msScore}>
              {activeProposal ? (
                <>
                  <span data-side="home">{activeProposal.series.homeWins}</span>
                  <span className={styles.msSep}>:</span>
                  <span data-side="away">{activeProposal.series.awayWins}</span>
                </>
              ) : (
                <span className={styles.msSep}>{tr("vs")}</span>
              )}
            </div>
            <div className={styles.msTeam} data-side="away">
              {activeProposal?.series.winnerTeamId === away.id && (
                <span className={styles.statusPill} data-tone="ok">
                  {tr("Winner")}
                </span>
              )}
              <span>{away.name}</span>
            </div>
          </div>

          <div className={styles.metaRibbon}>
            <span className={styles.metaChip}>
              {tr("Match time")}:{" "}
              <strong>
                {context.fixture.scheduledAt
                  ? formatDate(
                      context.fixture.scheduledAt,
                      context.fixture.timeZone,
                      tr.locale,
                    )
                  : `${tr("TBA")} · ${displayTimeZone(context.fixture.timeZone)}`}
              </strong>
            </span>
            <span className={styles.metaChip}>
              {tr("Mappool")}:{" "}
              <strong>
                {context.pool
                  ? `${context.pool.name} (${context.pool.entries.length})`
                  : tr("No mappool associated")}
              </strong>
            </span>
            {data.source && (
              <a
                className={styles.metaChipLink}
                href={`https://osu.ppy.sh/community/matches/${data.source.match.id}`}
                target="_blank"
                rel="noreferrer"
              >
                {tr("MP #")}
                {data.source.match.id} ↗
              </a>
            )}
            <button
              type="button"
              className={styles.metaChipBtn}
              data-tone={pendingBackfillCount > 0 ? "warn" : undefined}
              onClick={() => selectTab("release", { scroll: true })}
            >
              {tr("Banned beatmaps")}:{" "}
              <strong>
                {recordedBans.length > 0
                  ? `${recordedBans.length} (${homeBanCount} / ${awayBanCount})`
                  : pendingBackfillCount > 0
                    ? tr("Needs backfill ({value0})", {
                        value0: pendingBackfillCount,
                      })
                    : tr("None")}
              </strong>
            </button>
            {streamingSummary &&
              (streamingPanel ? (
                <button
                  type="button"
                  className={styles.metaChipBtn}
                  onClick={() =>
                    selectTab("streaming", {
                      scroll: true,
                      targetId: "broadcast",
                    })
                  }
                >
                  {tr("Streamer")}:{" "}
                  <strong>
                    {streamingSummary.streamerName ?? tr("None")}
                  </strong>
                  {streamingSummary.hasVod && ` · ${tr("VOD")}`}
                </button>
              ) : (
                <span className={styles.metaChip}>
                  {tr("Streamer")}:{" "}
                  <strong>
                    {streamingSummary.streamerName ?? tr("None")}
                  </strong>
                  {streamingSummary.hasVod && ` · ${tr("VOD")}`}
                </span>
              ))}
          </div>
        </section>

        {notice && (
          <p className="notice error-text" role="alert">
            {tr(notice)}
          </p>
        )}

        {/* 2. Workspace Segmented Tabs */}
        <nav
          ref={tabsRef}
          className={styles.wsTabs}
          role="tablist"
          aria-label={tr("Match review workspace")}
        >
          <button
            id={tabId("release")}
            type="button"
            role="tab"
            aria-selected={activeTab === "release"}
            aria-controls={panelId("release")}
            className={`secondary ${styles.wsTab}`}
            onClick={() => selectTab("release")}
          >
            <span>{tr("Approval, publication & bans")}</span>
            <span className={styles.tabCount}>
              {recordedBans.length > 0
                ? tr("{value0} banned", { value0: recordedBans.length })
                : pendingBackfillCount > 0
                  ? tr("Needs backfill")
                  : state?.state === "submitted"
                    ? tr("Pending approval")
                    : data.published
                      ? tr("Published")
                      : state?.state === "approved"
                        ? tr("Approved result")
                        : tr("Draft")}
            </span>
          </button>
          <button
            id={tabId("review")}
            type="button"
            role="tab"
            aria-selected={activeTab === "review"}
            aria-controls={panelId("review")}
            className={`secondary ${styles.wsTab}`}
            onClick={() => selectTab("review")}
          >
            <span>{tr("MP import & game review")}</span>
            <span className={styles.tabCount}>
              {data.source
                ? tr("{value0} games", { value0: data.source.games.length })
                : referee
                  ? tr("Referee record")
                  : tr("Import")}
            </span>
          </button>
          {streamingPanel && (
            <button
              id={tabId("streaming")}
              type="button"
              role="tab"
              aria-selected={activeTab === "streaming"}
              aria-controls={panelId("streaming")}
              className={`secondary ${styles.wsTab}`}
              onClick={() => selectTab("streaming")}
            >
              <span>{tr("Streaming & VOD")}</span>
              {streamingSummary && (
                <span className={styles.tabCount}>
                  {streamingSummary.hasVod
                    ? tr("VOD saved")
                    : streamingSummary.streamerName
                      ? tr("Assigned")
                      : tr("Unassigned")}
                </span>
              )}
            </button>
          )}
          <button
            id={tabId("history")}
            type="button"
            role="tab"
            aria-selected={activeTab === "history"}
            aria-controls={panelId("history")}
            className={`secondary ${styles.wsTab}`}
            onClick={() => selectTab("history")}
          >
            <span>{tr("Review history")}</span>
            <span className={styles.tabCount}>{data.revisions.length}</span>
          </button>
        </nav>

        {/* ============================================================
            TAB 1: APPROVAL, PUBLICATION & BANS (2-Column Workbench)
            ============================================================ */}
        <div
          id={panelId("release")}
          role="tabpanel"
          aria-labelledby={tabId("release")}
          hidden={activeTab !== "release"}
        >
          <div className={styles.workbench2col}>
            <div className={styles.workbenchMain}>
              {context.canApprove &&
              targetRevision?.proposal &&
              context.fixture.status !== "cancelled" &&
              (context.pool || recordedBans.length > 0) ? (
                (() => {
                  const playedIds = new Set<number>(
                    targetRevision.proposal.referee
                      ? targetRevision.proposal.referee.games.map(
                          (g) => g.beatmapId,
                        )
                      : targetRevision.proposal.games.flatMap((g) =>
                          g.beatmapId !== null ? [g.beatmapId] : [],
                        ),
                  );
                  const savedBans = targetRevision.proposal.bans ?? [];
                  return (
                    <BansBackfillEditor
                      key={`${targetRevision.revision}-${state?.version ?? 0}-${savedBans.map((b) => `${b.teamId}:${b.beatmapId}`).join(",")}`}
                      data={data}
                      slug={slug}
                      revision={targetRevision.revision}
                      savedBans={savedBans}
                      playedBeatmapIds={playedIds}
                      isPublished={Boolean(data.published)}
                      onError={setNotice}
                    />
                  );
                })()
              ) : !targetRevision?.proposal ? (
                <section className={`panel ${styles.reviewCard}`}>
                  <h2>{tr("No proposed result")}</h2>
                  <p className="muted">
                    {tr(
                      "Import an osu! multiplayer link or review the saved referee session to submit the first result proposal.",
                    )}
                  </p>
                  <div className="actions">
                    <button
                      type="button"
                      className="button"
                      onClick={() => selectTab("review", { scroll: true })}
                    >
                      {tr("Go to MP import & game review →")}
                    </button>
                  </div>
                </section>
              ) : !targetRevision.proposal.referee &&
                (targetRevision.proposal.games.length > 0 ||
                  recordedBans.length > 0) ? (
                <section className={`panel ${styles.reviewCard}`}>
                  <div className={styles.cardHeaderRow}>
                    <h2>{tr("Recorded MP scores")}</h2>
                    <span className={styles.statusPill} data-tone="neutral">
                      {targetRevision.proposal.games.length}
                      {tr(" included games")}
                    </span>
                  </div>
                  {recordedBans.length > 0 && (
                    <MatchBansSummary
                      bans={recordedBans}
                      teams={context.teams}
                    />
                  )}
                  {targetRevision.proposal.games.length > 0 && (
                    <ol className={styles.recordedGamesList}>
                      {targetRevision.proposal.games.map((game, index) => {
                        const poolMatches =
                          game.beatmapId !== null && context.pool
                            ? context.pool.entries.filter(
                                (entry) => entry.beatmapId === game.beatmapId,
                              )
                            : [];
                        const poolEntry =
                          poolMatches.length === 1 ? poolMatches[0] : undefined;
                        const slot = poolEntry
                          ? slotLabel(poolEntry.category, poolEntry.position)
                          : null;
                        const homeWon = game.winnerTeamId === home.id;
                        const awayWon = game.winnerTeamId === away.id;
                        const winnerSide = homeWon
                          ? "home"
                          : awayWon
                            ? "away"
                            : undefined;
                        const winnerName = homeWon
                          ? home.name
                          : awayWon
                            ? away.name
                            : game.tied
                              ? tr("Tied game")
                              : tr("Unresolved");
                        const title =
                          game.beatmap?.title ??
                          (game.beatmapId
                            ? tr("Beatmap {value0}", { value0: game.beatmapId })
                            : tr("Unavailable beatmap"));
                        return (
                          <li
                            key={game.gameId}
                            className={styles.recordedGameRow}
                          >
                            <span className={styles.gameTitleGroup}>
                              <span className={styles.gameIdx}>
                                {`#${String(index + 1).padStart(2, "0")}`}
                              </span>
                              {slot && poolEntry && (
                                <span
                                  className={styles.banModBadge}
                                  data-mod={modCategoryFromLabel(
                                    poolEntry.category,
                                  )}
                                >
                                  {slot}
                                </span>
                              )}
                              {game.beatmapId ? (
                                <a
                                  className={`text-link ${styles.gameTitle}`}
                                  href={`https://osu.ppy.sh/beatmaps/${game.beatmapId}`}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {title}
                                </a>
                              ) : (
                                <strong className={styles.gameTitle}>
                                  {title}
                                </strong>
                              )}
                            </span>
                            <span className={styles.score}>
                              <span
                                data-side={homeWon ? "home" : undefined}
                                className={
                                  homeWon ? styles.scoreWin : styles.scoreMute
                                }
                              >
                                {game.homeScore.toLocaleString()}
                              </span>
                              <span className={styles.scoreSep}> : </span>
                              <span
                                data-side={awayWon ? "away" : undefined}
                                className={
                                  awayWon ? styles.scoreWin : styles.scoreMute
                                }
                              >
                                {game.awayScore.toLocaleString()}
                              </span>
                            </span>
                            <span
                              className={styles.recordedGameWinner}
                              data-side={winnerSide}
                            >
                              {winnerName}
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </section>
              ) : null}

              {data.current?.proposal?.referee && (
                <section className={`panel ${styles.reviewCard}`}>
                  <h2>{tr("Referee-recorded map outcomes")}</h2>
                  <RefereeResultGames
                    data={data}
                    games={data.current.proposal.referee.games}
                  />
                </section>
              )}

              {data.dependents.length > 0 && (
                <section className={`panel ${styles.reviewCard}`}>
                  <h2>
                    {tr(
                      "Dependent fixtures requiring review after a correction",
                    )}
                  </h2>
                  <ul className={styles.dependentList}>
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
                </section>
              )}
            </div>

            <aside className={styles.workbenchRail}>
              <section
                className={`panel ${styles.reviewCard}`}
                aria-labelledby="release-heading"
              >
                <div className={styles.cardHeaderRow}>
                  <h2 id="release-heading">{tr("Approval and publication")}</h2>
                  <span
                    className={styles.statusPill}
                    data-tone={publicationTone}
                  >
                    {data.published ? tr("Published") : tr("Not published")}
                  </span>
                </div>

                <dl className={styles.kvList}>
                  <div className={styles.kvRow}>
                    <dt>{tr("Status")}</dt>
                    <dd>{publicationBadge}</dd>
                  </div>
                  {data.current?.proposal && (
                    <div className={styles.kvRow}>
                      <dt>{tr("Current proposal")}</dt>
                      <dd>
                        {data.current.proposal.series.homeWins} :{" "}
                        {data.current.proposal.series.awayWins} ·{" "}
                        {data.current.approvedAt
                          ? tr("Approved")
                          : tr("Awaiting approval")}
                      </dd>
                    </div>
                  )}
                  {data.published?.proposal && (
                    <div className={styles.kvRow}>
                      <dt>{tr("Published score")}</dt>
                      <dd>
                        {data.published.proposal.series.homeWins} :{" "}
                        {data.published.proposal.series.awayWins}
                      </dd>
                    </div>
                  )}
                  {activeProposal?.publicNote && (
                    <div className={styles.kvRow}>
                      <dt>{tr("Public note")}</dt>
                      <dd>{activeProposal.publicNote}</dd>
                    </div>
                  )}
                </dl>

                <MatchScoreSupplement data={data} url={`${base}/results`} />
                {context.canApprove ? (
                  <>
                    {showReleaseActions && (
                      <>
                        <label className={styles.railCheckBox}>
                          <input
                            type="checkbox"
                            checked={progression}
                            onChange={(e) => setProgression(e.target.checked)}
                          />
                          <span>
                            {tr(
                              "I reviewed the effect on dependent fixtures and public standings or brackets",
                            )}
                          </span>
                        </label>
                        <div className={styles.railActions}>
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
                                className="secondary"
                                data={data}
                                slug={slug}
                                extra={{ revision: state.currentRevision }}
                                onError={setNotice}
                              />
                            </>
                          )}
                          {state?.state === "approved" &&
                            progression &&
                            state.currentRevision !==
                              state.publishedRevision && (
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
                        </div>
                      </>
                    )}

                    <div className={styles.railActions}>
                      {state?.publishedRevision &&
                        context.fixture.publishedAt && (
                          <DiscordResultRepost
                            url={`${base}/results`}
                            fixtureVersion={context.fixture.version}
                            resultVersion={state.version}
                          />
                        )}
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => selectTab("review", { scroll: true })}
                      >
                        {tr("Edit scores / re-review MP →")}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="notice">
                      {tr(
                        "An Admin must approve and publish submitted results.",
                      )}
                    </p>
                    {context.canRecord && (
                      <div className={styles.railActions}>
                        <button
                          type="button"
                          className="button secondary"
                          onClick={() => selectTab("review", { scroll: true })}
                        >
                          {tr("Edit scores / re-review MP →")}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </section>

              {context.canApprove &&
                state &&
                (state.publishedRevision || state.currentRevision > 0) && (
                  <section className={styles.dangerCard}>
                    <h3>{tr("Danger zone")}</h3>
                    <p className="small muted">
                      {tr(
                        "Unpublishing hides the result immediately. Withdrawing returns the match to draft while preserving history.",
                      )}
                    </p>
                    {!showReleaseActions && (
                      <label className={styles.railCheckBox}>
                        <input
                          type="checkbox"
                          checked={progression}
                          onChange={(e) => setProgression(e.target.checked)}
                        />
                        <span>
                          {tr(
                            "I reviewed the effect on dependent fixtures and public standings or brackets",
                          )}
                        </span>
                      </label>
                    )}
                    <div className={styles.dangerActions}>
                      {state.publishedRevision && (
                        <Operation
                          label={tr("Unpublish result")}
                          action="unpublish"
                          className={`secondary ${styles.dangerBtn}`}
                          data={data}
                          slug={slug}
                          onError={setNotice}
                        />
                      )}
                      {state.currentRevision > 0 && (
                        <Operation
                          label={tr("Withdraw official result")}
                          action="void"
                          className={`secondary ${styles.dangerBtn}`}
                          disabled={!progression}
                          data={data}
                          slug={slug}
                          extra={{ progressionAcknowledged: true }}
                          onError={setNotice}
                        />
                      )}
                    </div>
                  </section>
                )}
            </aside>
          </div>
        </div>

        {/* ============================================================
            TAB 2: MP IMPORT, COLLAPSIBLE ROSTERS & GAME REVIEW
            ============================================================ */}
        <div
          id={panelId("review")}
          role="tabpanel"
          aria-labelledby={tabId("review")}
          hidden={activeTab !== "review"}
        >
          <div className={styles.tabStack}>
          <ol
            className={styles.workflowStepper}
            aria-label={tr("Review workflow")}
          >
            <li
              className={styles.workflowStep}
              data-state={data.source ? "done" : "active"}
            >
              <span className={styles.stepNum}>1</span>
              <span>{tr("Fetch MP link")}</span>
            </li>
            <li
              className={styles.workflowStep}
              data-state={
                hasProposal
                  ? "done"
                  : data.source
                    ? "active"
                    : "pending"
              }
            >
              <span className={styles.stepNum}>2</span>
              <span>{tr("Auto-check & verify Free Mod")}</span>
            </li>
            <li
              className={styles.workflowStep}
              data-state={
                hasProposal
                  ? "done"
                  : "pending"
              }
            >
              <span className={styles.stepNum}>3</span>
              <span>{tr("Submit proposed result")}</span>
            </li>
          </ol>

          <section className={`panel ${styles.reviewCard}`}>
            <div className={styles.cardHeaderRow}>
              <h2>{tr("Import official multiplayer data")}</h2>
              {data.source && (
                <span
                  className={styles.statusPill}
                  data-tone={data.source.complete ? "ok" : "warn"}
                >
                  {data.source.complete
                    ? tr("Completed source history")
                    : tr("Incomplete / ongoing source")}
                </span>
              )}
            </div>
            {data.refereeMpId && (
              <div className={styles.refereeMpHint}>
                <span className="small">
                  {tr("Saved referee room: MP #{value0}.", {
                    value0: data.refereeMpId,
                  })}
                </span>
                {!readOnly && match.trim() !== String(data.refereeMpId) && (
                  <button
                    type="button"
                    className={`secondary ${styles.compactActionBtn}`}
                    onClick={() => {
                      setMatch(String(data.refereeMpId));
                      setKey(crypto.randomUUID());
                    }}
                  >
                    {tr("Use referee MP")}
                  </button>
                )}
              </div>
            )}
            <div className={styles.importControls}>
              <label className="field">
                <span>{tr("osu! MP link or match ID")}</span>
                <input
                  type="text"
                  disabled={readOnly}
                  inputMode="url"
                  maxLength={250}
                  value={match}
                  onChange={(e) => {
                    setMatch(e.target.value);
                    setKey(crypto.randomUUID());
                  }}
                  placeholder="https://osu.ppy.sh/community/matches/…"
                />
              </label>
              <ConfirmMutation
                requireConfirmation={false}
                canConfirm={Boolean(match.trim())}
                loadingFeedback="button"
                className={data.source ? "secondary" : "button"}
                label={
                  data.source
                    ? tr("Refresh MP data")
                    : tr("Fetch MP & auto-check")
                }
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
              {!readOnly &&
                context.canApprove &&
                !state?.currentRevision &&
                context.fixture.status !== "cancelled" &&
                context.round.stage !== "exhibition" &&
                referee &&
                match.trim() && (
                  <MatchAutoApproval
                    key={match}
                    slug={slug}
                    fixture={context.fixture}
                    resultVersion={state?.version ?? 0}
                    match={match}
                    onSuccess={() => {
                      setNotice("");
                      selectTab("release", { scroll: true });
                    }}
                  />
                )}
            </div>
            {data.sourceError && (
              <p className="notice">
                {matchReviewMessage(tr, data.sourceError)}
              </p>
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

          <details className={`panel ${styles.rosterDrawer}`}>
            <summary>
              <strong>
                {context.round.stage === "exhibition"
                  ? tr("Exhibition sides")
                  : tr("Official teams and scoring rules")}
              </strong>
              <span className="small muted">
                {home.name} ({home.members.length}) · {away.name} (
                {away.members.length})
              </span>
            </summary>
            <div className={styles.rosterDrawerBody}>
              <div className={styles.officialTeams}>
                {context.teams.map((team, index) => (
                  <div
                    key={team.id}
                    className={styles.officialTeam}
                    data-side={index === 0 ? "home" : "away"}
                  >
                    <h3>{team.name}</h3>
                    {team.members.length ? (
                      <ul className={styles.officialRoster}>
                        {team.members.map((member) => (
                          <li key={member.osuId}>
                            <span>{member.username}</span>
                            <span className={styles.rosterId}>
                              #{member.osuId}
                            </span>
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
            </div>
          </details>

          {(referee || data.source) && (
            <div className={`panel ${styles.reviewCard}`}>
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
                    key={JSON.stringify([
                      data.importId,
                      context.fixture.version,
                      context.round.version,
                      context.pool?.version,
                      context.pool?.fmMode,
                      context.pool?.fmRestrictions,
                      context.exDeclarations,
                    ])}
                    data={data}
                    slug={slug}
                    onError={setNotice}
                  />
                </div>
              )}
            </div>
          )}
          </div>
        </div>

        {/* ============================================================
            TAB 3: STREAMING & VOD
            ============================================================ */}
        {streamingPanel && (
          <div
            id={panelId("streaming")}
            role="tabpanel"
            aria-labelledby={tabId("streaming")}
            hidden={activeTab !== "streaming"}
          >
            {streamingPanel}
          </div>
        )}

        {/* ============================================================
            TAB 4: REVIEW HISTORY TIMELINE
            ============================================================ */}
        <div
          id={panelId("history")}
          role="tabpanel"
          aria-labelledby={tabId("history")}
          hidden={activeTab !== "history"}
        >
          <section className={`panel ${styles.reviewCard}`}>
            <h2 id="history-heading">{tr("Review history")}</h2>
            {data.revisions.length > 0 ? (
              <ol className={styles.historyTimeline}>
                {data.revisions.map((r) => {
                  const isPub = r.revision === state?.publishedRevision;
                  const isApp = Boolean(r.approvedAt);
                  return (
                    <li key={r.revision} className={styles.historyItem}>
                      <div className={styles.historyItemTop}>
                        <div className={styles.historyBadges}>
                          <span
                            className={styles.statusPill}
                            data-tone={isPub || isApp ? "ok" : "neutral"}
                          >
                            {isPub
                              ? tr("Published result")
                              : isApp
                                ? tr("Approved result")
                                : tr("Submitted result")}
                          </span>
                          {r.proposal && (
                            <strong>
                              {r.proposal.series.homeWins} :{" "}
                              {r.proposal.series.awayWins}
                            </strong>
                          )}
                        </div>
                        <span className="small muted">
                          {formatDate(
                            r.createdAt,
                            context.fixture.timeZone,
                            tr.locale,
                          )}
                        </span>
                      </div>
                      {r.reason && <p>{r.reason}</p>}
                      <p className="small muted">
                        {tr("Submitted by osu! ID ")}
                        {r.createdBy}
                        {r.approvedBy === SYSTEM_RESULT_APPROVER ? (
                          <> · {tr("Automatically approved by the system")}</>
                        ) : r.approvedBy ? (
                          <>
                            {" · "}
                            {tr("Approved by osu! ID ")}
                            {r.approvedBy}
                          </>
                        ) : null}
                      </p>
                      {!!r.proposal?.bans?.length && (
                        <MatchBansSummary
                          bans={r.proposal.bans}
                          teams={context.teams}
                        />
                      )}
                      <details>
                        <summary className="small">
                          {tr("Technical provenance")}
                        </summary>
                        <p className="small muted">
                          {tr("Result reference: ")}
                          {r.revision} {tr(" · Scoring release:")}{" "}
                          {r.proposal
                            ? (r.proposal.rulesSnapshot?.version ??
                              tr("Recorded MP scores"))
                            : tr("Unavailable")}
                        </p>
                      </details>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="muted">{tr("No results submitted.")}</p>
            )}
          </section>
        </div>
      </div>
    </StaffReadOnlyContext>
  );
}
