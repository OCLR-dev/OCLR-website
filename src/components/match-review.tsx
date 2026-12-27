"use client";
import compact from "./compact-controls.module.css";

import {
  ReadOnlyFields,
  StaffReadOnlyContext,
  useStaffReadOnly,
} from "./staff-read-only";
import { useAppTranslations } from "@/i18n/shared";
import { matchReviewMessage } from "@/i18n/match-review";
import { competitionStageLabel } from "@/lib/competition-stage";
import { MatchReviewHeading } from "./match-review-heading";
import { MatchReviewProgress } from "./match-review-progress";
import { SheetIcon } from "./sheet-icon";
import { WorkspaceTabs } from "./workspace-tabs";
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
import { withDraftScores } from "@/lib/match-score-supplement";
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
  onComplete,
  className,
  onError,
}: {
  label: string;
  action: string;
  data: MatchReview;
  slug: string;
  extra?: Record<string, unknown>;
  disabled?: boolean;
  onComplete?: () => void;
  className?: string;
  onError: (message: string) => void;
}) {
  const tr = useAppTranslations();

  const [requestKey, setKey] = useState(() => crypto.randomUUID());
  const [decisionNote, setDecisionNote] = useState("");
  const needsExplanation = action === "reject" || action === "void";
  const submitting = action === "submit" || action === "submit_referee";
  const publishing = action === "approve_publish" || action === "publish";
  const before = data.published?.proposal?.series;
  const after = data.current?.proposal?.series;
  return (
    <ConfirmMutation
      loadingFeedback="button"
      refreshAfterRequest={!submitting}
      destructive={needsExplanation || action === "unpublish"}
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
              : publishing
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
        onComplete?.();
      }}
      onError={onError}
    >
      {needsExplanation ? (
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
      ) : publishing && data.current && after ? (
        <div className={styles.comparison}>
          {data.published && before && (
            <span>
              {tr("Published · Rev #{value0}", {
                value0: data.published.revision,
              })}{" "}
              <strong>
                {before.homeWins} : {before.awayWins}
              </strong>{" "}
              →
            </span>
          )}
          <span>
            {tr("Revision {value0}", { value0: data.current.revision })}{" "}
            <strong>
              {after.homeWins} : {after.awayWins}
            </strong>
          </span>
          {before && before.winnerTeamId !== after.winnerTeamId && (
            <strong>{tr("Winner changed")}</strong>
          )}
        </div>
      ) : action === "update_bans" && typeof extra.revision === "number" ? (
        <strong>{tr("Revision {value0}", { value0: extra.revision })}</strong>
      ) : null}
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

  const source = withDraftScores(data.source!, data.draftScores);
  const draftGames = new Set(data.draftScores?.map((s) => s.gameId));
  const warnings = hasMatchClosureEvent(source)
    ? source.warnings.filter((warning) => warning !== OPEN_MATCH_WARNING)
    : source.warnings;
  const exhibition = data.context.round.stage === "exhibition";
  const [decisions, setDecisions] = useState<Record<number, GameDecision>>(() =>
    computeInitialAutoReview(source, data.context, Boolean(data.diff)),
  );
  const [checked, setSelected] = useState<number[]>([]);
  const [exclusionReason, setExclusionReason] = useState("");
  const [manualMods, setManualMods] = useState<ManualPlayerModsMap>({});
  const [editingModsGames, setEditingModsGames] = useState<
    Record<number, boolean>
  >({});
  const [filterMode, setFilterMode] = useState<
    "all" | "attention" | "included" | "excluded"
  >("all");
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
    (draftGames.has(game.game.id) && !game.decision.included) ||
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

  // Keep the edited row available for its required reason or rules check.
  function keepGameVisible(gameId: number) {
    if (filterMode !== "included" && filterMode !== "excluded") return;
    changeFilter("all");
    setPendingFocusGameId(gameId);
  }

  function quickIncludeGame(gameId: number) {
    keepGameVisible(gameId);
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
    keepGameVisible(gameId);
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
  const includedCount = list.filter((d) => d.included).length;

  const visibleIds = new Set(
    preview.games
      .filter((game) => {
        if (filterMode === "attention") return gameNeedsAttentionFilter(game);
        if (filterMode === "all") return true;
        return (
          decisions[game.game.id]?.included === (filterMode === "included")
        );
      })
      .map(({ game }) => game.id),
  );
  const selected = checked.filter((id) => visibleIds.has(id));
  function changeFilter(mode: typeof filterMode) {
    if (mode !== filterMode) {
      setSelected([]);
      setFilterMode(mode);
    }
  }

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
      changeFilter("all");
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
    visibleIds.size > 0 && selected.length === visibleIds.size;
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
            ? old[id]?.included
              ? old[id].reason
              : ""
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
  const [showUnconfirmedList, setShowUnconfirmedList] = useState(false);

  const complianceBlockerPattern =
    /^Game \d+: confirm mod and rule compliance\.$/;
  const nonComplianceBlockers = preview.blockers.filter(
    (blocker) => !complianceBlockerPattern.test(blocker),
  );
  const unconfirmedComplianceGames = exhibition
    ? []
    : preview.games
        .map((g, index) => ({ game: g, index }))
        .filter(
          ({ game }) =>
            decisions[game.game.id]?.included &&
            !decisions[game.game.id]?.complianceConfirmed,
        );
  const confirmableComplianceGames = unconfirmedComplianceGames.filter(
    ({ game }) =>
      autoPlan.byGame[game.game.id]?.action === "include" &&
      !game.problems.length,
  );

  function confirmAllCompliantGames() {
    if (!confirmableComplianceGames.length) return;
    clearReviewConfirmation();
    setDecisions((old) => {
      const next = { ...old };
      for (const { game } of confirmableComplianceGames) {
        const existing = next[game.game.id];
        if (existing?.included) {
          next[game.game.id] = { ...existing, complianceConfirmed: true };
        }
      }
      return next;
    });
  }

  const [home, away] = data.context.teams;
  return (
    <ReadOnlyFields>
      <section className={styles.reviewSection} aria-labelledby="games-heading">
        <div className={styles.gamesSectionHead}>
          <h2 id="games-heading">{tr("Review MP games")}</h2>
          {source.games.length > 0 && (
            <div className={styles.autoCheckTitleRow}>
              <strong className="sr-only">{tr("Auto-check summary")}</strong>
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
          )}
        </div>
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
            <div
              className={styles.filterToggleGroup}
              role="group"
              aria-label={tr("Filter games")}
            >
              <button
                type="button"
                className={`secondary ${styles.filterPill}`}
                aria-pressed={filterMode === "all"}
                onClick={() => changeFilter("all")}
              >
                {tr("All ({value0})", { value0: preview.games.length })}
              </button>
              {(["included", "excluded"] as const).map((mode) => (
                <button
                  type="button"
                  key={mode}
                  className={`secondary ${styles.filterPill}`}
                  aria-pressed={filterMode === mode}
                  onClick={() => changeFilter(mode)}
                >
                  {mode === "included"
                    ? tr("Included ({value0})", { value0: includedCount })
                    : tr("Excluded ({value0})", {
                        value0: list.length - includedCount,
                      })}
                </button>
              ))}
              <button
                type="button"
                className={`secondary ${styles.filterPill}`}
                aria-pressed={filterMode === "attention"}
                onClick={() => changeFilter("attention")}
              >
                {tr("Needs review ({value0})", { value0: attentionCount })}
              </button>
            </div>
            <div className={styles.autoCheckActions}>
              <button
                type="button"
                className={`secondary ${styles.compactActionBtn}`}
                disabled={!suggestionsAvailable}
                onClick={applyAutoSuggestions}
              >
                {tr("Apply auto-check suggestions")}
              </button>
              {confirmableComplianceGames.length > 0 && (
                <button
                  type="button"
                  className={`button ${styles.compactActionBtn}`}
                  onClick={confirmAllCompliantGames}
                >
                  {tr("Confirm all compliant ({value0})", {
                    value0: confirmableComplianceGames.length,
                  })}
                </button>
              )}
            </div>
          </div>
        )}
        {!exhibition && preview.games.some((game) => game.exMode) && (
          <p className="muted small">
            {tr(
              "Check EX usage limits, opening picks, TB, FM and exceptional wins against this edition’s rules. Lineup checks cover the recorded players and declared player count.",
            )}
          </p>
        )}
        {source.games.length > 0 && !visibleIds.size && (
          <p role="status" className="muted">
            {tr("No games match this filter.")}
          </p>
        )}
        {visibleIds.size > 0 && (
          <div className={styles.batch} data-active={selected.length > 0 || undefined}>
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
                    setSelected(allSelected ? [] : [...visibleIds])
                  }
                />
                {filterMode === "all"
                  ? tr("Select all games")
                  : tr("Select visible games")}
              </label>
              {selected.length > 0 && (
                <>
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
                      : tr(
                          "Include eligible games and confirm rules ({value0})",
                          {
                            value0: eligible.length,
                          },
                        )}
                  </button>
                </>
              )}
            </div>
            {selected.length > 0 && (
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
            )}
          </div>
        )}
        <div className={styles.games}>
          {preview.games.map((g, i) => {
            if (!visibleIds.has(g.game.id)) return null;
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
                      {draftGames.has(g.game.id) && (
                        <span className={styles.inlineTag} data-tone="warn">
                          {tr("score_supplement_badge")}
                        </span>
                      )}
                      {g.exMode && (
                        <span className={styles.inlineTag} data-tone="info">
                          {tr("EX mode")}
                        </span>
                      )}
                      {!exhibition &&
                        modCheck.isFm &&
                        modCheck.status !== "ok" && (
                          <span className={styles.inlineTag} data-tone="warn">
                            {tr("FM review needed")}
                          </span>
                        )}
                      {needsAttention &&
                        !(
                          !exhibition &&
                          modCheck.isFm &&
                          modCheck.status !== "ok"
                        ) && (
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
                            ? !exhibition && !decision.complianceConfirmed
                              ? "pending"
                              : "included"
                            : "excluded"
                          : "unreviewed"
                      }
                    >
                      {decision
                        ? decision.included
                          ? !exhibition && !decision.complianceConfirmed
                            ? tr("Pending check")
                            : tr("Included")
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
                                  onClick={() =>
                                    setGameManualMods(g.game.id, {})
                                  }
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
                            const supplemental = data.draftScores?.some(
                              (s) =>
                                s.gameId === g.game.id && s.osuId === p.osuId,
                            );
                            const hasOverride =
                              p.osuId !== null &&
                              gameManualOverrides[p.osuId] !== undefined;
                            return (
                              <tr key={`${p.osuId}-${n}`}>
                                <td>
                                  {resolvePlayerName(p.osuId)}{" "}
                                  {supplemental && (
                                    <span
                                      className={styles.inlineTag}
                                      data-tone="warn"
                                    >
                                      {tr("score_supplement_badge")}
                                    </span>
                                  )}
                                </td>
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
                                      data-source={
                                        supplemental ? "manual" : pMod.source
                                      }
                                    >
                                      {supplemental || pMod.source === "manual"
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
                    {g.game.endTime &&
                      g.game.beatmapId &&
                      g.game.scores.length > 0 &&
                      !data.context.fixture.openExhibition && (
                        <MatchScoreSupplement
                          data={data}
                          game={g.game}
                          url={`/api/admin/tournaments/${slug}/matches/${data.context.fixture.id}/results`}
                          onDraftChange={() => {
                            clearReviewConfirmation();
                            if (decision?.included)
                              update(g.game.id, { complianceConfirmed: false });
                          }}
                        />
                      )}
                    {draftGames.has(g.game.id) &&
                      decision &&
                      !decision.included && (
                        <p className="error-text">
                          {tr("Include this game or remove its draft scores.")}
                        </p>
                      )}
                    {g.exMode && <p className="badge">{tr("EX mode")}</p>}
                    <label className="field">
                      <span>
                        {tr("Game ")}
                        {i + 1} {tr(" decision")}
                      </span>
                      <select
                        value={decision ? String(decision.included) : ""}
                        onChange={(e) => {
                          keepGameVisible(g.game.id);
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
                        <fieldset
                          key={p.osuId}
                          className={styles.subEvidenceCard}
                        >
                          <legend>
                            {tr("Non-roster player ")}
                            {p.osuId}
                            {tr(": substitution evidence")}
                          </legend>
                          <p className={styles.subEvidenceHint}>
                            {exhibition
                              ? tr(
                                  "Identify the player’s side and give a reason.",
                                )
                              : tr(
                                  "Requires a configured substitution policy. This does not change the official roster.",
                                )}
                          </p>
                          <div className={styles.subEvidenceGrid}>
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
                                  replace(
                                    existing?.teamId ?? "",
                                    e.target.value,
                                  )
                                }
                              />
                            </label>
                          </div>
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
                  {canQuickInclude &&
                    decision?.included &&
                    !exhibition &&
                    !tbConfirmed &&
                    !g.problems.length && (
                      <button
                        type="button"
                        className={`secondary ${styles.quickRowBtn}`}
                        data-kind={
                          decision.complianceConfirmed ? "verified" : "include"
                        }
                        onClick={() =>
                          update(g.game.id, {
                            complianceConfirmed: !decision.complianceConfirmed,
                          })
                        }
                      >
                        {decision.complianceConfirmed
                          ? tr("Confirmed")
                          : tr("Confirm")}
                      </button>
                    )}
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
            <div className={styles.previewSummaryRow}>
              <h3 id="review-preview-heading">{tr("New review preview")}</h3>
              <strong className={styles.score}>
                <span
                  data-side="home"
                  className={
                    preview.series.winnerTeamId === home.id
                      ? styles.scoreWin
                      : undefined
                  }
                >
                  {preview.series.homeWins}
                </span>
                <span className={styles.scoreSep}> : </span>
                <span
                  data-side="away"
                  className={
                    preview.series.winnerTeamId === away.id
                      ? styles.scoreWin
                      : undefined
                  }
                >
                  {preview.series.awayWins}
                </span>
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
            </div>
            {unconfirmedComplianceGames.length === 0 &&
            nonComplianceBlockers.length === 0 &&
            preview.series.includedGames > 0 ? (
              <span className={styles.statusPill} data-tone="ok">
                {tr("All games confirmed")}
              </span>
            ) : (
              nextGame && (
                <button
                  className={`secondary ${styles.compactActionBtn}`}
                  type="button"
                  aria-controls={`${reviewGamesId}-${nextGame.game.id}`}
                  onClick={() => openReviewGame(nextGame.game.id)}
                >
                  {tr("Review game {value0}", { value0: nextGameIndex + 1 })}
                </button>
              )
            )}
          </div>
          {unconfirmedComplianceGames.length > 0 && (
            <div className={styles.complianceBanner} data-tone="warn">
              <div className={styles.complianceBannerTop}>
                <div className={styles.complianceBannerText}>
                  <strong>
                    {tr(
                      "{value0} included games still need mod and rule confirmation",
                      { value0: unconfirmedComplianceGames.length },
                    )}
                  </strong>
                  <button
                    type="button"
                    className={styles.complianceToggle}
                    aria-expanded={showUnconfirmedList}
                    onClick={() => setShowUnconfirmedList((open) => !open)}
                  >
                    {showUnconfirmedList
                      ? tr("Hide game list")
                      : tr("Show games ({value0})", {
                          value0: unconfirmedComplianceGames
                            .map(
                              ({ index }) =>
                                `#${String(index + 1).padStart(2, "0")}`,
                            )
                            .join(", "),
                        })}
                  </button>
                </div>
                <div className={styles.complianceBannerActions}>
                  <button
                    type="button"
                    className={`secondary ${styles.compactActionBtn}`}
                    onClick={() =>
                      openReviewGame(unconfirmedComplianceGames[0].game.game.id)
                    }
                  >
                    {tr("Review game {value0}", {
                      value0: unconfirmedComplianceGames[0].index + 1,
                    })}
                  </button>
                  {confirmableComplianceGames.length > 0 && (
                    <button
                      type="button"
                      className={`button ${styles.compactActionBtn}`}
                      onClick={confirmAllCompliantGames}
                    >
                      {tr("Confirm all compliant ({value0})", {
                        value0: confirmableComplianceGames.length,
                      })}
                    </button>
                  )}
                </div>
              </div>
              {showUnconfirmedList && (
                <div className={styles.complianceChips}>
                  {unconfirmedComplianceGames.map(({ game, index }) => {
                    const entry =
                      game.game.beatmapId !== null
                        ? poolEntries.find(
                            (e) => e.beatmapId === game.game.beatmapId,
                          )
                        : undefined;
                    const gameSlot = entry
                      ? slotLabel(entry.category, entry.position)
                      : null;
                    return (
                      <button
                        key={game.game.id}
                        type="button"
                        className={`secondary ${styles.complianceChip}`}
                        onClick={() => openReviewGame(game.game.id)}
                      >
                        <span>{`#${String(index + 1).padStart(2, "0")}`}</span>
                        {gameSlot && <strong>{gameSlot}</strong>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {!!nonComplianceBlockers.length && (
            <ul className={`notice ${styles.messages}`}>
              {nonComplianceBlockers.map((blocker, i) => (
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
                <span className={styles.banSummaryInline}>
                  {([home, away] as const).map((team, sideIdx) => {
                    const teamBans = activeBans.filter(
                      (b) => b.teamId === team.id,
                    );
                    return (
                      <span
                        key={team.id}
                        className={styles.banSummaryTeam}
                        data-side={sideIdx === 0 ? "home" : "away"}
                      >
                        <span className={styles.sideDot} aria-hidden="true" />
                        <span className="small muted">{team.name}</span>
                        {teamBans.length > 0 ? (
                          teamBans.map((b, idx) => {
                            const label = b.slot || b.category;
                            return (
                              <span
                                key={`${team.id}-${idx}`}
                                className={styles.banModBadge}
                                data-mod={modCategoryFromLabel(label)}
                              >
                                {label}
                              </span>
                            );
                          })
                        ) : (
                          <span className="small muted">{tr("None")}</span>
                        )}
                      </span>
                    );
                  })}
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

function banKey(items: readonly MatchBan[]) {
  return JSON.stringify(
    items.map(({ teamId, beatmapId, category }) => [
      teamId,
      beatmapId,
      category,
    ]),
  );
}

function BansBackfillEditor({
  data,
  slug,
  revision,
  savedBans,
  playedBeatmapIds,
  isPublished,
  onCancel,
  onError,
}: {
  data: MatchReview;
  slug: string;
  revision: number;
  savedBans: readonly MatchBan[];
  playedBeatmapIds: ReadonlySet<number>;
  isPublished: boolean;
  onCancel: () => void;
  onError: (message: string) => void;
}) {
  const tr = useAppTranslations();
  const [bans, setBans] = useState<MatchBan[]>(() => [...savedBans]);
  const dirty = banKey(bans) !== banKey(savedBans);
  const usableRefereeBans =
    data.context.refereeBans?.filter(
      (ban) => !playedBeatmapIds.has(ban.beatmapId),
    ) ?? [];
  return (
    <div className={styles.tabStack}>
      <MatchBansEditor
        defaultToUnplayed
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
        <button type="button" className="secondary" onClick={onCancel}>
          {tr("Cancel")}
        </button>
        <Operation
          onComplete={onCancel}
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
  "release" | "review" | "streaming" | "history";

export function resolveMatchReviewTabFromHash(
  hash: string,
  hasStreaming: boolean,
): MatchReviewWorkspaceTab | null {
  const id = hash.replace(/^#/, "").trim().toLowerCase();
  if (!id) return null;
  if (
    id === "release" ||
    id === "release-heading" ||
    id === "saved-games" ||
    id === "saved-game" ||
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

type Revision = NonNullable<MatchReview["current"]>;

function ResultActions({
  data,
  slug,
  onReview,
  badge,
  onError,
}: {
  data: MatchReview;
  slug: string;
  badge?: string;
  onReview: () => void;
  onError: (error: string) => void;
}) {
  const tr = useAppTranslations();
  const readOnly = useStaffReadOnly();
  const { context, current, published, dependents } = data;
  const state = context.result;
  const [progression, setProgression] = useState(false);
  const [withdrawalReviewed, setWithdrawalReviewed] = useState(false);
  const approve = context.canApprove && !readOnly;
  const pending = state?.state === "submitted";
  const publishable =
    state &&
    (pending ||
      (state.state === "approved" &&
        state.currentRevision !== state.publishedRevision));
  const readyToPublish = Boolean(
    approve && current?.proposal && context.fixture.publishedAt,
  );
  const url = `/api/admin/tournaments/${slug}/matches/${context.fixture.id}/results`;
  const operation = { data, slug, onError };
  const impact = tr(
    "I reviewed the effect on dependent fixtures and public standings or brackets",
  );
  return (
    <section
      className={`panel ${styles.reviewCard}`}
      aria-labelledby="release-heading"
    >
      <h2 id="release-heading">
        <SheetIcon kind="shield" />{" "}
        {publishable ? tr("Approval and publication") : tr("Result management")}
      </h2>
      {!publishable && published && state?.publishedAt && (
        <div className={styles.publishedTime}>
          <span className={styles.statusPill} data-tone="ok">
            <SheetIcon kind="check" />
            {tr("Published · Updated")}
          </span>
          {formatDate(state.publishedAt, context.fixture.timeZone, tr.locale)}
        </div>
      )}
      {dependents.length > 0 && (
        <div className={styles.related}>
          <h3>
            {tr("Dependent fixtures requiring review after a correction")}
          </h3>
          <ul className={styles.dependentList}>
            {dependents.map((f) => (
              <li key={f.id}>
                <Link
                  className="text-link"
                  href={`/admin/tournaments/${slug}/matches/${f.id}`}
                >
                  {f.label}
                </Link>
                {" · "}
                {f.published ? tr("Published fixture") : tr("Private fixture")}
              </li>
            ))}
          </ul>
        </div>
      )}
      {publishable && (
        <>
          {published?.proposal && current?.proposal ? (
            <div className={`${styles.comparison} ${styles.versions}`}>
              <span>
                {tr("Published · Rev #{value0}", {
                  value0: published.revision,
                })}{" "}
                <strong>
                  {published.proposal.series.homeWins} :{" "}
                  {published.proposal.series.awayWins}
                </strong>
              </span>
              <span>
                {badge}{" "}
                <strong>
                  {current.proposal.series.homeWins} :{" "}
                  {current.proposal.series.awayWins}
                </strong>
              </span>
              {published.proposal.series.winnerTeamId !==
                current.proposal.series.winnerTeamId && (
                <strong>{tr("Winner changed")}</strong>
              )}
            </div>
          ) : (
            <div className={styles.decisionSummary}>
              <span
                className={styles.statusPill}
                data-tone={pending ? "warn" : "ok"}
              >
                {badge}
              </span>
              {current?.proposal && (
                <div className={styles.decisionScoreRow}>
                  <span
                    className={styles.decisionTeam}
                    data-side="home"
                    data-winner={
                      current.proposal.series.winnerTeamId ===
                        context.teams[0].id || undefined
                    }
                  >
                    <strong>{context.teams[0].name}</strong>
                    {current.proposal.series.winnerTeamId ===
                      context.teams[0].id && (
                      <span className={styles.decisionWinnerTag}>
                        {tr("Winner")}
                      </span>
                    )}
                  </span>
                  <strong className={styles.decisionScore}>
                    {current.proposal.series.homeWins} :{" "}
                    {current.proposal.series.awayWins}
                  </strong>
                  <span
                    className={styles.decisionTeam}
                    data-side="away"
                    data-winner={
                      current.proposal.series.winnerTeamId ===
                        context.teams[1].id || undefined
                    }
                  >
                    <strong>{context.teams[1].name}</strong>
                    {current.proposal.series.winnerTeamId ===
                      context.teams[1].id && (
                      <span className={styles.decisionWinnerTag}>
                        {tr("Winner")}
                      </span>
                    )}
                  </span>
                </div>
              )}
            </div>
          )}
          {!current?.proposal ? (
            <p className="muted">{tr("Result details are unavailable.")}</p>
          ) : !approve ? (
            <p className="muted">
              {tr("An Admin must approve and publish submitted results.")}
            </p>
          ) : !context.fixture.publishedAt ? (
            <p className="muted">
              {tr(
                "Publish the fixture and approve this revision before publishing its result.",
              )}
            </p>
          ) : (
            <label className={styles.railCheckBox}>
              <input
                type="checkbox"
                checked={progression}
                onChange={(event) => setProgression(event.target.checked)}
              />
              <span>{impact}</span>
            </label>
          )}
          {approve && (
            <div className={styles.approvalButtons}>
              <Operation
                {...operation}
                label={
                  pending
                    ? tr("Approve & publish result")
                    : tr("Publish approved result")
                }
                className="button"
                action={pending ? "approve_publish" : "publish"}
                disabled={!readyToPublish || !progression}
                extra={{
                  revision: state.currentRevision,
                  progressionAcknowledged: true,
                }}
              />
              {pending && (
                <Operation
                  {...operation}
                  label={tr("Reject proposed result")}
                  action="reject"
                  className={styles.dangerBtn}
                  extra={{ revision: state.currentRevision }}
                />
              )}
            </div>
          )}
        </>
      )}
      <div className={styles.quickActions}>
        {context.canRecord && (
          <button type="button" className="secondary" onClick={onReview}>
            <SheetIcon kind="reload" />
            {data.source ? tr("Re-review MP") : tr("Game review")}
          </button>
        )}
        <MatchScoreSupplement data={data} url={url} />
      </div>
      {approve &&
        state &&
        (state.publishedRevision || state.currentRevision > 0) && (
          <details className={styles.moreActions}>
            <summary>{tr("More actions")}</summary>
            <div className={styles.moreBody}>
              {published && context.fixture.publishedAt && (
                <DiscordResultRepost
                  url={url}
                  fixtureVersion={context.fixture.version}
                  resultVersion={state.version}
                />
              )}
              <section className={styles.dangerCard}>
                <h3>{tr("Danger zone")}</h3>
                <p className="small muted">
                  {tr(
                    "Unpublishing hides the result immediately. Withdrawing returns the match to draft while preserving history.",
                  )}
                </p>
                {state.currentRevision > 0 && (
                  <label className={styles.railCheckBox}>
                    <input
                      type="checkbox"
                      checked={withdrawalReviewed}
                      onChange={(event) =>
                        setWithdrawalReviewed(event.target.checked)
                      }
                    />
                    <span>
                      {tr(
                        "I reviewed the impact of withdrawal on dependent fixtures and standings.",
                      )}
                    </span>
                  </label>
                )}
                <div className={styles.dangerActions}>
                  {state.publishedRevision && (
                    <Operation
                      {...operation}
                      label={tr("Unpublish result")}
                      action="unpublish"
                      className={`secondary ${styles.dangerBtn}`}
                    />
                  )}
                  {state.currentRevision > 0 && (
                    <Operation
                      {...operation}
                      label={tr("Withdraw official result")}
                      action="void"
                      className={`secondary ${styles.dangerBtn}`}
                      disabled={!withdrawalReviewed}
                      extra={{ progressionAcknowledged: true }}
                    />
                  )}
                </div>
              </section>
            </div>
          </details>
        )}
    </section>
  );
}

function ResultBans({
  data,
  slug,
  revision,
  editing,
  setEditing,
  onError,
}: {
  data: MatchReview;
  slug: string;
  revision: Revision;
  editing: boolean;
  setEditing: (value: boolean) => void;
  onError: (error: string) => void;
}) {
  const tr = useAppTranslations();
  const readOnly = useStaffReadOnly();
  const { context, published } = data;
  const proposal = revision.proposal;
  if (!proposal) return null;
  const bans = proposal.bans ?? [];
  const proposedBans =
    published &&
    data.current?.proposal &&
    data.current.revision !== published.revision &&
    context.result?.state !== "draft"
      ? (data.current.proposal.bans ?? [])
      : null;
  const canEdit =
    !readOnly &&
    context.canApprove &&
    context.fixture.status !== "cancelled" &&
    Boolean(context.pool || bans.length);
  const played = new Set(
    proposal.referee
      ? proposal.referee.games.map((g) => g.beatmapId)
      : proposal.games.flatMap((g) =>
          g.beatmapId === null ? [] : [g.beatmapId],
        ),
  );
  const available =
    context.refereeBans?.filter((ban) => !played.has(ban.beatmapId)).length ??
    0;
  return (
    <section id="bans" className={`panel ${styles.reviewCard}`}>
      <div className={styles.cardHeaderRow}>
        <h2 id="bans-heading">
          <SheetIcon kind="ban" /> {tr("Banned beatmaps")}{" "}
          <span className="small muted">{bans.length}</span>
        </h2>
        {canEdit && !editing && (
          <button
            type="button"
            className={`secondary ${styles.editBans}`}
            onClick={() => {
              setEditing(true);
              requestAnimationFrame(() =>
                document
                  .getElementById("bans")
                  ?.scrollIntoView({ block: "start" }),
              );
            }}
          >
            <SheetIcon kind="note" />
            {tr("Edit bans")}
          </button>
        )}
      </div>
      {published && published.revision !== data.current?.revision && (
        <span className="small muted">
          {tr("Published · Rev #{value0}", { value0: published.revision })}
        </span>
      )}
      {canEdit && !bans.length && available > 0 && (
        <span className={styles.needsBans}>
          {tr("Needs backfill ({value0})", { value0: available })}
        </span>
      )}
      {canEdit && editing ? (
        <BansBackfillEditor
          data={data}
          slug={slug}
          revision={revision.revision}
          savedBans={bans}
          playedBeatmapIds={played}
          isPublished={Boolean(published)}
          onCancel={() => setEditing(false)}
          onError={onError}
        />
      ) : (
        <MatchBansSummary
          bans={bans}
          teams={context.teams}
          pool={context.pool}
        />
      )}
      {proposedBans && banKey(proposedBans) !== banKey(bans) && (
        <div className={styles.comparison}>
          <strong>
            {tr("Current proposal")} · {tr("Banned beatmaps")} (
            {proposedBans.length})
          </strong>
          {proposedBans.length > 0 && (
            <MatchBansSummary
              bans={proposedBans}
              teams={context.teams}
              pool={context.pool}
            />
          )}
        </div>
      )}
    </section>
  );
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

  const { context, current, published } = data;
  const state = context.result;
  const reviewing =
    state?.state === "submitted" ||
    (state?.state === "approved" &&
      state.currentRevision !== state.publishedRevision);
  // A pending correction drives review. Ban backfills still target the released snapshot.
  const revision = reviewing ? current : published;
  const proposal = revision?.proposal;
  const banRevision = published ?? current;
  // Link the import behind the displayed revision, even after a newer MP fetch.
  const mp =
    !proposal || proposal.referee
      ? undefined
      : data.source?.fingerprint === proposal.sourceFingerprint
        ? data.source.apiVersion !== "offline"
          ? data.source.match.id
          : undefined
        : data.imports.find(
            (row) =>
              row.id === revision?.importId &&
              row.fingerprint === proposal.sourceFingerprint,
          )?.externalMatchId;
  const status = matchStatus ?? context.fixture.status;
  const scheduled =
    status === "scheduled" && !data.source && !data.refereeReview?.games.length;
  const defaultTab = reviewing || published || scheduled ? "release" : "review";
  const [selectedTab, setActiveTab] = useState<MatchReviewWorkspaceTab | null>(
    null,
  );
  const activeTab = selectedTab ?? defaultTab;
  const [editingBans, setEditingBans] = useState(false);
  const tabsRef = useRef<HTMLElement | null>(null);
  const workspaceId = useId();
  const hasStreaming = Boolean(streamingPanel);
  const tabId = (tab: MatchReviewWorkspaceTab) => `${workspaceId}-tab-${tab}`;
  const panelId = (tab: MatchReviewWorkspaceTab) =>
    `${workspaceId}-panel-${tab}`;
  const items: { value: MatchReviewWorkspaceTab; label: string }[] = [
    { value: "release", label: tr("Result overview") },
    {
      value: "review",
      label: proposal ? tr("MP import & game review") : tr("Game review"),
    },
  ];
  if (hasStreaming)
    items.push({ value: "streaming", label: tr("Streaming & VOD") });
  items.push({ value: "history", label: tr("Review history") });

  function scrollToWorkspaceTarget(targetId?: string) {
    window.requestAnimationFrame(() => {
      const target = targetId ? document.getElementById(targetId) : null;
      (target ?? tabsRef.current)?.scrollIntoView({ block: "start" });
      if (targetId === "saved-game") target?.focus({ preventScroll: true });
    });
  }

  function selectTab(
    tab: MatchReviewWorkspaceTab,
    options?: { scroll?: boolean; targetId?: string },
  ) {
    setActiveTab(tab);
    if (options?.scroll || options?.targetId)
      scrollToWorkspaceTarget(options.targetId);
  }

  const [match, setMatch] = useState(
    () =>
      (data.source ? String(data.source.match.id) : null) ??
      (data.refereeMpId ? String(data.refereeMpId) : null) ??
      "",
  );
  const [requestKey, setKey] = useState(() => crypto.randomUUID());
  const [notice, setNotice] = useState("");
  // Prefer an imported MP source even when the active revision is
  // referee-sourced: only MP games can produce reviewed scores and ratings.
  // Fall back to the referee record when no MP source exists, and let an
  // explicit choice survive subsequent data refreshes.
  const defaultReviewKind: "mp" | "referee" =
    data.source || !data.refereeReview ? "mp" : "referee";
  const [chosenReviewKind, setReviewKind] = useState<"mp" | "referee" | null>(
    null,
  );
  const reviewKind = chosenReviewKind ?? defaultReviewKind;
  const hasExistingReview = Boolean(proposal || current || published);
  const [reReviewStep, setReReviewStep] = useState<
    "locked" | "confirm" | "active"
  >("locked");
  const nextRevisionNumber =
    (state?.currentRevision ??
      Math.max(0, ...data.revisions.map((r) => r.revision))) + 1;
  const showReReviewGate = hasExistingReview && reReviewStep !== "active";

  useEffect(() => {
    const syncFromHash = () => {
      const id = window.location.hash.slice(1).trim().toLowerCase();
      const resolved = resolveMatchReviewTabFromHash(id, hasStreaming);
      if (!resolved) return;
      setActiveTab(resolved);
      if (id === "bans" || id === "bans-heading") setEditingBans(true);
      if (id === "referee-review-heading") setReviewKind("referee");
      if (id === "games-heading" || id === "review-preview-heading")
        setReviewKind("mp");
      scrollToWorkspaceTarget(id);
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, [hasStreaming]);

  const referee = data.draftScores?.length ? undefined : data.refereeReview;
  const showReferee = Boolean(
    referee && (reviewKind === "referee" || !data.source),
  );
  const base = `/api/admin/tournaments/${slug}/matches/${context.fixture.id}`;
  const [home, away] = context.teams;
  const statusText =
    status === "in_progress"
      ? tr("In progress")
      : status === "ended"
        ? tr("Ended")
        : tr(status);
  const publicationBadge =
    state?.state === "submitted"
      ? tr("Pending approval · Rev #{value0}", {
          value0: state.currentRevision,
        })
      : reviewing
        ? tr("Approved · Rev #{value0}", { value0: state.currentRevision })
        : published
          ? tr("Published · Rev #{value0}", { value0: published.revision })
          : current
            ? tr("Draft result")
            : undefined;
  const goToReview = () => {
    if (data.source) setReviewKind("mp");
    if (hasExistingReview && reReviewStep === "locked") {
      setReReviewStep("confirm");
    }
    selectTab("review", {
      scroll: true,
      targetId:
        hasExistingReview && reReviewStep !== "active"
          ? "rereview-gate-heading"
          : data.source
            ? "games-heading"
            : showReferee
              ? "referee-review-heading"
              : "import-heading",
    });
  };
  const staffSummary = !proposal && (data.assignedReferees || streamingSummary);
  const showManagement = Boolean(
    (proposal && context.canRecord) ||
    reviewing ||
    data.dependents.length ||
    current?.proposal?.scoreSupplement ||
    (!readOnly && context.canApprove && state?.currentRevision),
  );
  const showBans = Boolean(
    banRevision?.proposal &&
    (context.pool ||
      banRevision.proposal.bans?.length ||
      proposal?.bans?.length),
  );
  const wideEditor = editingBans && showBans && !readOnly && context.canApprove;
  const controls = (showBans || showManagement) && (
    <div
      className={styles.workbench}
      data-reviewing={reviewing}
      data-editing={wideEditor}
    >
      {showBans && banRevision && (
        <ResultBans
          key={`${banRevision.revision}-${state?.version}`}
          revision={banRevision}
          data={data}
          slug={slug}
          editing={editingBans}
          setEditing={setEditingBans}
          onError={setNotice}
        />
      )}
      {showManagement && (
        <ResultActions
          key={`${state?.version}-${context.fixture.version}`}
          data={data}
          slug={slug}
          onError={setNotice}
          badge={publicationBadge}
          onReview={goToReview}
        />
      )}
    </div>
  );
  return (
    <StaffReadOnlyContext value={readOnly}>
      <div className={styles.workspace}>
        <MatchReviewHeading
          fixture={context.fixture}
          stage={tr(competitionStageLabel(context.round.stage))}
          status={statusText}
          badge={publicationBadge}
          teams={context.teams}
          series={proposal?.series}
          mp={mp}
          tone={
            state?.state === "submitted"
              ? "warn"
              : published || reviewing
                ? "ok"
                : "neutral"
          }
        />
        {notice && (
          <p className="notice error-text" role="alert">
            {tr(notice)}
          </p>
        )}
        <nav
          ref={tabsRef}
          className={`match-review-navigation ${styles.navigation}`}
          aria-label={tr("Match review workspace")}
        >
          <WorkspaceTabs
            id={`${workspaceId}-tab`}
            label={tr("Match review workspace")}
            items={items}
            value={activeTab}
            panelId={panelId}
            appearance="line"
            onChange={(tab) => selectTab(tab)}
          />
          <div className={styles.links}>
            {context.fixture.publishedAt && (
              <Link href={`/tournaments/${slug}/matches/${context.fixture.id}`}>
                {tr("View public match ↗")}
              </Link>
            )}
            <Link
              className={
                !proposal && status !== "cancelled" ? "button" : undefined
              }
              href={`/admin/tournaments/${slug}/matches/${context.fixture.id}/referee`}
            >
              {tr("Referee panel")} <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </nav>
        {staffSummary && (
          <div className={styles.staffSummary}>
            {data.assignedReferees && (
              <span>
                {tr("Assigned referees:")}{" "}
                <strong>
                  {data.assignedReferees.join(", ") || tr("None")}
                </strong>
              </span>
            )}
            {streamingSummary && (
              <span>
                {tr("Streamer")} ·{" "}
                <strong>{streamingSummary.streamerName ?? tr("None")}</strong>　
                {tr("Commentators")} · {streamingSummary.commentatorCount}
              </span>
            )}
          </div>
        )}
        <div
          id={panelId("release")}
          role="tabpanel"
          aria-labelledby={tabId("release")}
          hidden={activeTab !== "release"}
        >
          <div className={styles.tabStack}>
            {proposal && revision ? (
              <>
                <MatchReviewProgress
                  key={revision.revision}
                  data={data}
                  revision={revision}
                  previous={reviewing ? published : null}
                  editingBans={wideEditor}
                >
                  {controls}
                </MatchReviewProgress>
                {proposal.publicNote && (
                  <p className={styles.publicNote}>
                    <strong>{tr("Public note")}</strong>　{proposal.publicNote}
                  </p>
                )}
              </>
            ) : (
              <section className={`panel ${styles.reviewCard}`}>
                <div className={styles.cardHeaderRow}>
                  <h2>
                    {reviewing || published
                      ? tr("Result details are unavailable.")
                      : tr("No proposed result")}
                  </h2>
                  <button
                    type="button"
                    className="secondary"
                    onClick={goToReview}
                  >
                    {tr("Go to MP import & game review →")}
                  </button>
                </div>
                <p className="muted">
                  {tr(
                    "Import an osu! multiplayer link or review the saved referee session to submit the first result proposal.",
                  )}
                </p>
              </section>
            )}
            {!proposal && controls}
            <div className={styles.footer}>
              <span>
                {context.round.name} ·{" "}
                {context.pool
                  ? `${context.pool.name} (${context.pool.entries.length})`
                  : tr("No mappool associated")}
              </span>
              {streamingPanel && streamingSummary && proposal && (
                <button
                  type="button"
                  className={`secondary ${styles.streamLink}`}
                  onClick={() =>
                    selectTab("streaming", {
                      scroll: true,
                      targetId: "broadcast",
                    })
                  }
                >
                  {tr("Streamer")} ·{" "}
                  {streamingSummary.streamerName ?? tr("None")}
                  {streamingSummary.hasVod && ` · ${tr("VOD")}`} →
                </button>
              )}
              {published &&
                state?.publishedAt &&
                (reviewing || !showManagement) && (
                  <span>
                    {tr("Published · Updated")}{" "}
                    {formatDate(
                      state.publishedAt,
                      context.fixture.timeZone,
                      tr.locale,
                    )}
                  </span>
                )}
            </div>
          </div>
        </div>

        {/* ============================================================
            TAB 2: MP IMPORT & GAME REVIEW (WITH RE-REVIEW GATE)
            ============================================================ */}
        <div
          id={panelId("review")}
          role="tabpanel"
          aria-labelledby={tabId("review")}
          hidden={activeTab !== "review"}
        >
          <div className={styles.tabStack}>
            {showReReviewGate ? (
              <section
                className={`panel ${styles.reviewCard} ${styles.reReviewGate}`}
                aria-labelledby="rereview-gate-heading"
              >
                <div className={styles.reReviewGateHead}>
                  <div className={styles.reReviewGateTitle}>
                    <div className={styles.cardHeaderRow}>
                      <h2 id="rereview-gate-heading">
                        {tr("Existing review record")}
                      </h2>
                      {publicationBadge && (
                        <span
                          className={styles.statusPill}
                          data-tone={
                            state?.state === "submitted"
                              ? "warn"
                              : published || reviewing
                                ? "ok"
                                : "neutral"
                          }
                        >
                          {publicationBadge}
                        </span>
                      )}
                      {mp && (
                        <a
                          className={styles.reReviewMpLink}
                          href={`https://osu.ppy.sh/community/matches/${mp}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {tr("MP #")}
                          {mp} ↗
                        </a>
                      )}
                    </div>
                    {revision && (
                      <p className="small muted">
                        {formatDate(
                          revision.createdAt,
                          context.fixture.timeZone,
                          tr.locale,
                        )}
                        {proposal
                          ? ` · ${proposal.series.includedGames} ${tr(" included games")}`
                          : ""}
                      </p>
                    )}
                  </div>
                  {!readOnly &&
                    context.canRecord &&
                    reReviewStep === "locked" && (
                      <button
                        type="button"
                        className="button"
                        onClick={() => setReReviewStep("confirm")}
                      >
                        {tr("Re-review")}
                      </button>
                    )}
                </div>

                {reReviewStep === "confirm" &&
                  !readOnly &&
                  context.canRecord && (
                    <div
                      className={styles.reReviewConfirm}
                      role="region"
                      aria-label={tr("Confirm re-review")}
                    >
                      <div className={styles.reReviewConfirmText}>
                        <strong>{tr("Confirm starting a re-review?")}</strong>
                        <p className="small muted">
                          {tr(
                            "Re-reviewing opens the game editor and submits Revision #{value0}. Any currently published result stays unchanged until approved.",
                            { value0: nextRevisionNumber },
                          )}
                        </p>
                      </div>
                      <div className={styles.reReviewConfirmActions}>
                        <button
                          type="button"
                          className={`secondary ${styles.compactActionBtn}`}
                          onClick={() => setReReviewStep("locked")}
                        >
                          {tr("Cancel")}
                        </button>
                        <button
                          type="button"
                          className={`button ${styles.compactActionBtn}`}
                          onClick={() => setReReviewStep("active")}
                        >
                          {tr("Start re-review")}
                        </button>
                      </div>
                    </div>
                  )}

                {proposal && (
                  <div className={styles.reReviewSnapshot}>
                    <div className={styles.reReviewMetric}>
                      <span className="small muted">
                        {tr("Reviewed score")}
                      </span>
                      <div className={styles.reReviewScore}>
                        <span
                          className={styles.scoreWin}
                          data-side="home"
                        >
                          {home.name} {proposal.series.homeWins}
                        </span>
                        <span className={styles.scoreSep}>:</span>
                        <span
                          className={styles.scoreWin}
                          data-side="away"
                        >
                          {proposal.series.awayWins} {away.name}
                        </span>
                      </div>
                    </div>
                    <div className={styles.reReviewMetric}>
                      <span className="small muted">
                        {tr("Match banned beatmaps")} (
                        {proposal.bans?.length ?? 0})
                      </span>
                      <div className={styles.banSummaryInline}>
                        {([home, away] as const).map((team, sideIdx) => {
                          const teamBans = (proposal.bans ?? []).filter(
                            (b) => b.teamId === team.id,
                          );
                          return (
                            <span
                              key={team.id}
                              className={styles.banSummaryTeam}
                              data-side={sideIdx === 0 ? "home" : "away"}
                            >
                              <span
                                className={styles.sideDot}
                                aria-hidden="true"
                              />
                              {teamBans.length > 0 ? (
                                teamBans.map((b, idx) => {
                                  const label = b.slot || b.category;
                                  return (
                                    <span
                                      key={`${team.id}-${idx}`}
                                      className={styles.banModBadge}
                                      data-mod={modCategoryFromLabel(label)}
                                    >
                                      {label}
                                    </span>
                                  );
                                })
                              ) : (
                                <span className="small muted">
                                  {tr("None")}
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                    <div className={styles.reReviewMetric}>
                      <span className="small muted">{tr("Result source")}</span>
                      <div className={styles.reReviewSourceVal}>
                        <span>
                          {proposal.referee
                            ? tr("Referee record")
                            : tr("MP Link")}
                        </span>
                        {!proposal.referee &&
                          data.source?.fingerprint ===
                            proposal.sourceFingerprint && (
                            <span className="small muted">
                              ·{" "}
                              {data.source.complete
                                ? tr("Completed source history")
                                : tr("Incomplete / ongoing source")}
                            </span>
                          )}
                      </div>
                    </div>
                  </div>
                )}
              </section>
            ) : (
              <>
                {hasExistingReview && reReviewStep === "active" && (
                  <div className={styles.reReviewActiveBanner} role="status">
                    <div className={styles.reReviewActiveInfo}>
                      <strong>{tr("Re-review mode")}</strong>
                      <span className="small muted">
                        {tr(
                          "Submitting will create Revision #{value0}. Any published result stays unchanged until approved.",
                          { value0: nextRevisionNumber },
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      className={`secondary ${styles.compactActionBtn}`}
                      onClick={() => setReReviewStep("locked")}
                    >
                      {tr("Exit re-review")}
                    </button>
                  </div>
                )}
                <section className={`panel ${styles.reviewCard}`}>
                  <div className={styles.cardHeaderRow}>
                    <div className={styles.importHeadGroup}>
                      <h2 id="import-heading">
                        {tr("Import official multiplayer data")}
                      </h2>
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
                    {data.source && (
                      <a
                        className="text-link small"
                        href={`https://osu.ppy.sh/community/matches/${data.source.match.id}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {tr("MP #")}
                        {data.source.match.id} ↗
                      </a>
                    )}
                  </div>
                  {data.refereeMpId && (
                    <div className={styles.refereeMpHint}>
                      <span className="small">
                        {tr("Saved referee room: MP #{value0}.", {
                          value0: data.refereeMpId,
                        })}
                      </span>
                      {!readOnly &&
                        match.trim() !== String(data.refereeMpId) && (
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
                  <div className={`${styles.importControls} ${compact.fields}`}>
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
                      className={data.source ? compact.secondary : compact.primary}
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
                      <details className={styles.inlineDrawer}>
                        <summary>
                          {data.source.match.title} ·{" "}
                          {tr("Advanced source details")}
                        </summary>
                        <div className={styles.inlineDrawerBody}>
                          <p className="small muted">
                            {tr("Retrieved at {value0}", {
                              value0: formatDate(
                                data.source.fetchedAt,
                                context.fixture.timeZone,
                                tr.locale,
                              ),
                            })}
                          </p>
                          <p className="break-anywhere small">
                            {tr("Fingerprint: ")}
                            <code>{data.source.fingerprint}</code>
                          </p>
                          <p className="small muted">
                            {data.source.pages} {tr(" API pages · ")}
                            {data.source.events.length}{" "}
                            {tr("normalized events")}
                          </p>
                        </div>
                      </details>
                    </div>
                  )}
                </section>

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
                          <option value="referee">
                            {tr("Referee record")}
                          </option>
                        </select>
                      ) : (
                        <span className="small muted">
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
              </>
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
                          <strong>
                            {tr("Revision {value0}", { value0: r.revision })}
                          </strong>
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
                      <details className={styles.inlineDrawer}>
                        <summary>{tr("Technical provenance")}</summary>
                        <div className={styles.inlineDrawerBody}>
                          <p className="small muted">
                            {tr("Result reference: ")}
                            {r.revision} {tr(" · Scoring release:")}{" "}
                            {r.proposal
                              ? (r.proposal.rulesSnapshot?.version ??
                                tr("Recorded MP scores"))
                              : tr("Unavailable")}
                          </p>
                        </div>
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
