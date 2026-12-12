import { scoringRulesSchema } from "./competition-model";
import { slotLabel } from "./mappool-model";
import { hasMatchClosureEvent, OPEN_MATCH_WARNING } from "./match-model";
import { previewNewMpReview } from "./match-scoring";
import type {
  GameDecision,
  GamePreview,
  MatchContext,
  MatchImportPreview,
  MatchSource,
} from "./match-model";

export const REVIEW_MOD_OPTIONS = [
  "NM",
  "HD",
  "HR",
  "EZ",
  "DT",
  "HT",
  "NF",
  "FL",
  "SD",
  "PF",
  "SO",
] as const;

export const FM_MOD_OPTIONS = ["NF", "HD", "HR", "EZ"] as const;

export type ReviewModCode = (typeof REVIEW_MOD_OPTIONS)[number];

export const FREE_MOD_VALID_POOL = new Set(["HD", "HR", "EZ"]);
const IGNORED_COMPLIANCE_MODS = new Set(["NF", "SV2", "SCOREV2", "V2", "TD"]);
const MOD_DISPLAY_ORDER = new Map<string, number>(
  REVIEW_MOD_OPTIONS.map((code, index) => [code, index]),
);

const MUTUALLY_EXCLUSIVE: Record<string, readonly string[]> = {
  HR: ["EZ"],
  EZ: ["HR"],
  DT: ["HT", "NC"],
  NC: ["HT", "DT"],
  HT: ["DT", "NC"],
  NF: ["SD", "PF"],
  SD: ["NF", "PF"],
  PF: ["NF", "SD"],
};

export function sortModCodes(mods: readonly string[]): string[] {
  const unique = [
    ...new Set(mods.map((m) => m.trim().toUpperCase()).filter(Boolean)),
  ];
  return unique.sort((a, b) => {
    const orderA = MOD_DISPLAY_ORDER.get(a) ?? 99;
    const orderB = MOD_DISPLAY_ORDER.get(b) ?? 99;
    return orderA - orderB || a.localeCompare(b);
  });
}

/** Toggle a mod pill while enforcing standard osu! mutual exclusions. */
export function toggleModSelection(
  current: readonly string[],
  code: string,
): string[] {
  const upper = code.trim().toUpperCase();
  const normalized = sortModCodes(current).filter((m) => m !== "NM");
  if (upper === "NM") return [];
  if (normalized.includes(upper)) {
    return normalized.filter((m) => m !== upper);
  }
  const blocked = new Set(MUTUALLY_EXCLUSIVE[upper] ?? []);
  return sortModCodes([...normalized.filter((m) => !blocked.has(m)), upper]);
}

/** Toggle a Free Mod pill where NF represents NoMod (room-default NoFail only). */
export function toggleFmModSelection(
  current: readonly string[],
  code: string,
): string[] {
  const upper = code.trim().toUpperCase();
  if (upper === "NF" || upper === "NM") return ["NF"];
  const gameplay = sortModCodes(current).filter(
    (m) => m !== "NM" && m !== "NF",
  );
  const nextGameplay = toggleModSelection(gameplay, upper);
  return sortModCodes(
    current.includes("NF") ? [...nextGameplay, "NF"] : nextGameplay,
  );
}

export function effectivePlayerMods(
  gameMods: readonly string[],
  playerMods: readonly string[],
  manualOverride?: readonly string[],
) {
  if (manualOverride !== undefined) {
    const cleaned = sortModCodes(manualOverride).filter((m) => m !== "NM");
    return {
      source: "manual" as const,
      rawMods: cleaned,
      displayMods: cleaned.length ? cleaned : ["NM"],
      gameplayMods: cleaned.filter((m) => !IGNORED_COMPLIANCE_MODS.has(m)),
    };
  }
  const combined = sortModCodes([...gameMods, ...playerMods]).filter(
    (m) => m !== "NM" && m !== "SCOREV2" && m !== "V2",
  );
  return {
    source: "auto" as const,
    rawMods: combined,
    displayMods: combined.length ? combined : ["NM"],
    gameplayMods: combined.filter((m) => !IGNORED_COMPLIANCE_MODS.has(m)),
  };
}

export type PlayerModCheck = {
  osuId: number | null;
  teamId: string | null;
  source: "auto" | "manual";
  rawMods: string[];
  displayMods: string[];
  gameplayMods: string[];
  hasValidFmMod: boolean;
  isSoloHdOrEz: boolean;
  isSoloHr: boolean;
  hasEz: boolean;
  disallowedMods: string[];
  compliant: boolean;
};

export type GameModCheck = {
  category: string | null;
  slot: string | null;
  isFm: boolean;
  fmMode: string | null;
  fmRestrictions: string;
  status: "ok" | "needs_review" | "info";
  issues: string[];
  homeFmLoadedCount: number;
  homeHdEzCount: number;
  homeHrCount: number;
  homePlayerCount: number;
  awayFmLoadedCount: number;
  awayHdEzCount: number;
  awayHrCount: number;
  awayPlayerCount: number;
  hasEz: boolean;
  players: PlayerModCheck[];
};

export type ManualPlayerModsMap = Record<number, Record<number, string[]>>;

export type AutoReviewContext = Omit<MatchContext, "pool" | "teams"> & {
  exLineupTiers?: Readonly<Record<string, number>>;
  teams: readonly (MatchContext["teams"][number] & {
    captainId?: number | null;
  })[];
  pool:
    | (Omit<NonNullable<MatchContext["pool"]>, "entries"> & {
        entries: readonly {
          beatmapId: number;
          category: string;
          position?: number;
        }[];
      })
    | null;
};

export function analyzeGameMods(
  gamePreview: GamePreview,
  context: AutoReviewContext,
  manualPlayerMods?: Record<number, string[]>,
): GameModCheck {
  const matchingSlots =
    gamePreview.game.beatmapId !== null
      ? (context.pool?.entries.filter(
          (entry) => entry.beatmapId === gamePreview.game.beatmapId,
        ) ?? [])
      : [];
  const entry =
    matchingSlots.length === 1
      ? matchingSlots[0]
      : (matchingSlots.find((item) => item.category === "FM") ??
        matchingSlots[0]);
  const category = entry?.category ?? null;
  const slot =
    entry && typeof entry.position === "number"
      ? slotLabel(entry.category, entry.position)
      : category;
  const isFm = category === "FM";
  const fmMode = context.pool?.fmMode ?? null;
  const fmRestrictions = context.pool?.fmRestrictions?.trim() ?? "";

  const modDataMissing =
    gamePreview.game.problems.includes("Game mod data is unavailable.") ||
    gamePreview.players.some((player) =>
      player.problems.includes("Player mod data is unavailable."),
    );

  const issues: string[] = [];
  const players: PlayerModCheck[] = gamePreview.players.map((player) => {
    const manual =
      player.osuId !== null ? manualPlayerMods?.[player.osuId] : undefined;
    const resolved = effectivePlayerMods(
      gamePreview.game.mods,
      player.mods,
      manual,
    );
    const hasValidFmMod = resolved.gameplayMods.some((m) =>
      FREE_MOD_VALID_POOL.has(m),
    );
    const disallowedMods = isFm
      ? resolved.gameplayMods.filter((m) => !FREE_MOD_VALID_POOL.has(m))
      : [];
    const hasEz = resolved.gameplayMods.includes("EZ");
    const isSoloHdOrEz =
      disallowedMods.length === 0 &&
      resolved.gameplayMods.length === 1 &&
      (resolved.gameplayMods[0] === "HD" || resolved.gameplayMods[0] === "EZ");
    const isSoloHr =
      disallowedMods.length === 0 &&
      resolved.gameplayMods.length === 1 &&
      resolved.gameplayMods[0] === "HR";

    let compliant = true;
    if (category === "NM") {
      compliant = resolved.gameplayMods.length === 0;
    } else if (category === "HD") {
      compliant =
        resolved.gameplayMods.length === 1 && resolved.gameplayMods[0] === "HD";
    } else if (category === "HR") {
      compliant =
        resolved.gameplayMods.length === 1 && resolved.gameplayMods[0] === "HR";
    } else if (category === "DT") {
      compliant =
        resolved.gameplayMods.length === 1 &&
        (resolved.gameplayMods[0] === "DT" ||
          resolved.gameplayMods[0] === "NC");
    } else if (isFm) {
      compliant = disallowedMods.length === 0;
    }

    return {
      osuId: player.osuId,
      teamId: player.teamId,
      source: resolved.source,
      rawMods: resolved.rawMods,
      displayMods: resolved.displayMods,
      gameplayMods: resolved.gameplayMods,
      hasValidFmMod,
      isSoloHdOrEz,
      isSoloHr,
      hasEz,
      disallowedMods,
      compliant,
    };
  });

  const homeTeamId = context.fixture.homeTeamId;
  const awayTeamId = context.fixture.awayTeamId;
  const homePlayers = players.filter((p) => p.teamId === homeTeamId);
  const awayPlayers = players.filter((p) => p.teamId === awayTeamId);
  const homeFmLoadedCount = homePlayers.filter((p) => p.hasValidFmMod).length;
  const awayFmLoadedCount = awayPlayers.filter((p) => p.hasValidFmMod).length;
  const homeHdEzCount = homePlayers.filter((p) => p.isSoloHdOrEz).length;
  const homeHrCount = homePlayers.filter((p) => p.isSoloHr).length;
  const awayHdEzCount = awayPlayers.filter((p) => p.isSoloHdOrEz).length;
  const awayHrCount = awayPlayers.filter((p) => p.isSoloHr).length;
  const hasEz = players.some((p) => p.hasEz);

  const hasManualFixForMissing =
    modDataMissing &&
    players.length > 0 &&
    players.every((p) => p.source === "manual");

  if (modDataMissing && !hasManualFixForMissing) {
    issues.push(
      "Provider mod data is incomplete. Check the MP evidence before submitting.",
    );
  }

  if (players.some((player) => player.source === "manual")) {
    issues.push("Document the manually verified mods before submitting.");
  }

  let status: GameModCheck["status"] = "info";
  // TB permits any recorded Mods, without FM lineup requirements.
  if (
    category === "NM" ||
    category === "HD" ||
    category === "HR" ||
    category === "DT" ||
    category === "TB"
  ) {
    const mismatched = players.filter((p) => !p.compliant);
    if (mismatched.length > 0) {
      issues.push(
        `Expected ${category} mods; ${mismatched.length} player record(s) differ.`,
      );
      status = "needs_review";
    } else if (!issues.length && players.length > 0) {
      status = "ok";
    } else {
      status = "needs_review";
    }
  } else if (isFm) {
    const disallowed = players.filter((p) => p.disallowedMods.length > 0);
    if (disallowed.length > 0) {
      issues.push("Non-standard Free Mod selection detected (e.g. DT/HT/FL).");
    }
    const checkTeamFm = (
      side: "Home" | "Away",
      teamPlayers: PlayerModCheck[],
      loadedCount: number,
      hdEzCount: number,
      hrCount: number,
    ) => {
      if (teamPlayers.length === 0) return;
      if (loadedCount === 0) {
        issues.push(`${side} team has no Free Mod (HD/HR/EZ) loaded.`);
        return;
      }
      if (teamPlayers.length >= 2) {
        if (hdEzCount < 1) {
          issues.push(
            `${side} team needs at least 1 solo HD/EZ player for Free Mod.`,
          );
        }
        if (hrCount < 1) {
          issues.push(
            `${side} team needs at least 1 solo HR player for Free Mod.`,
          );
        }
      }
    };
    if (fmMode === "free_mod" && !fmRestrictions) {
      checkTeamFm(
        "Home",
        homePlayers,
        homeFmLoadedCount,
        homeHdEzCount,
        homeHrCount,
      );
      checkTeamFm(
        "Away",
        awayPlayers,
        awayFmLoadedCount,
        awayHdEzCount,
        awayHrCount,
      );
      if (hasEz) {
        issues.push(
          "EZ detected. Verify the saved scoring rules; the preview uses the recorded MP scores.",
        );
      }
    } else {
      issues.push(
        fmMode === "force_mod"
          ? "Force Mod restrictions must be verified manually."
          : "Verify the tournament's FM policy manually.",
      );
    }
    status = issues.length > 0 ? "needs_review" : "ok";
  } else {
    issues.push("Verify the played slot and its mod rules manually.");
    status = "needs_review";
  }

  return {
    category,
    slot,
    isFm,
    fmMode,
    fmRestrictions,
    status,
    issues,
    homeFmLoadedCount,
    homeHdEzCount,
    homeHrCount,
    homePlayerCount: homePlayers.length,
    awayFmLoadedCount,
    awayHdEzCount,
    awayHrCount,
    awayPlayerCount: awayPlayers.length,
    hasEz,
    players,
  };
}

export type AutoGameSuggestion = {
  gameId: number;
  action: "include" | "exclude" | "manual";
  reason: string;
  modCheck: GameModCheck;
  lineupIssues: string[];
  exLineupVerified?: true;
  manualReasons: string[];
};

export type AutoReviewPlan = {
  byGame: Record<number, AutoGameSuggestion>;
  suggestedIncludeCount: number;
  suggestedExcludeCount: number;
  needsManualCount: number;
};

function checkExLineupPlayers(
  players: GamePreview["players"],
  { teams, exLineupTiers }: AutoReviewContext,
) {
  const issues = exLineupTiers
    ? []
    : ["Verify EX lineup eligibility against the tournament rules manually."];
  for (const { teamId, osuId } of players) {
    const team = teams.find((side) => side.id === teamId);
    if (!team || osuId === null) continue;
    const tier = exLineupTiers?.[osuId];
    const isCaptain = team.captainId === osuId || tier === 0;
    if (!isCaptain && !exLineupTiers) continue;
    const name =
      team.members.find((member) => member.osuId === osuId)?.username ??
      `#${osuId}`;
    if (isCaptain)
      issues.push(
        `EX mode check: team captain (${name}) played in this EX game.`,
      );
    else if (tier === 1)
      issues.push(`EX mode check: T1 player (${name}) played in this EX game.`);
    else if (tier === undefined)
      issues.push(`EX mode check: no published Tier for player (${name}).`);
  }
  return issues;
}

export function buildAutoReviewPlan(
  preview: MatchImportPreview,
  context: AutoReviewContext,
  manualPlayerModsByGame?: ManualPlayerModsMap,
): AutoReviewPlan {
  const exhibition = context.round.stage === "exhibition";
  const parsedRules = scoringRulesSchema.safeParse(context.round.scoringRules);
  const rules = !exhibition && parsedRules.success ? parsedRules.data : null;

  const byGame: Record<number, AutoGameSuggestion> = {};
  let suggestedIncludeCount = 0;
  let suggestedExcludeCount = 0;
  let needsManualCount = 0;

  for (const game of preview.games) {
    const modCheck = analyzeGameMods(
      game,
      context,
      manualPlayerModsByGame?.[game.game.id],
    );
    // A missing end time in a closed source can suggest an exclusion. An
    // outside-pool map, missing score, replay or extra map needs a decision.
    if (
      !game.game.endTime &&
      game.game.beatmapId !== null &&
      !game.warnings.length
    ) {
      byGame[game.game.id] = {
        gameId: game.game.id,
        action: "exclude",
        reason: "Aborted or incomplete game",
        modCheck,
        lineupIssues: [],
        manualReasons: [],
      };
      suggestedExcludeCount++;
      continue;
    }

    const lineupIssues: string[] = [];
    let exLineupVerified = false;
    if (!exhibition && rules && game.problems.length === 0) {
      const homeCount = modCheck.homePlayerCount;
      const awayCount = modCheck.awayPlayerCount;
      if (game.exMode) {
        lineupIssues.push(...checkExLineupPlayers(game.players, context));
        const expectedEx = rules.exPlayersPerTeam ?? rules.playersPerTeam;
        if (homeCount !== expectedEx || awayCount !== expectedEx) {
          lineupIssues.push(
            `EX mode expects ${expectedEx}v${expectedEx}, but recorded ${homeCount}v${awayCount}.`,
          );
        }
        exLineupVerified = lineupIssues.length === 0;
      } else {
        const expected = rules.playersPerTeam;
        const looksLikeUndeclaredEx =
          typeof rules.exPlayersPerTeam === "number" &&
          rules.exPlayersPerTeam !== expected &&
          homeCount === rules.exPlayersPerTeam &&
          awayCount === rules.exPlayersPerTeam;
        if (looksLikeUndeclaredEx) {
          lineupIssues.push(
            `Recorded ${homeCount}v${awayCount} matches EX mode (${rules.exPlayersPerTeam}v${rules.exPlayersPerTeam}) without an EX declaration; verify EX mode and lineup eligibility.`,
          );
        } else if (
          homeCount > expected ||
          awayCount > expected ||
          (!rules.allowShortHanded &&
            (homeCount < expected || awayCount < expected))
        ) {
          lineupIssues.push(
            `Expected ${expected}v${expected}, but recorded ${homeCount}v${awayCount}.`,
          );
        }
      }
    }

    const manualReasons: string[] = [];
    if (game.problems.length > 0) manualReasons.push(...game.problems);
    if (!exhibition && game.warnings.length > 0)
      manualReasons.push(...game.warnings);
    if (!exhibition && modCheck.status === "needs_review")
      manualReasons.push(...modCheck.issues);
    if (lineupIssues.length > 0) manualReasons.push(...lineupIssues);

    if (manualReasons.length > 0) {
      byGame[game.game.id] = {
        gameId: game.game.id,
        action: "manual",
        reason: "",
        modCheck,
        lineupIssues,
        ...(exLineupVerified && { exLineupVerified: true }),
        manualReasons: [...new Set(manualReasons)],
      };
      needsManualCount++;
      continue;
    }

    byGame[game.game.id] = {
      gameId: game.game.id,
      action: "include",
      reason: "",
      modCheck,
      lineupIssues: [],
      ...(exLineupVerified && { exLineupVerified: true }),
      manualReasons: [],
    };
    suggestedIncludeCount++;
  }

  return {
    byGame,
    suggestedIncludeCount,
    suggestedExcludeCount,
    needsManualCount,
  };
}

export function isAutoConfirmedTb(suggestion: AutoGameSuggestion) {
  return (
    suggestion.action === "include" &&
    suggestion.modCheck.category === "TB" &&
    suggestion.modCheck.status === "ok"
  );
}

export function decisionsFromAutoPlan(
  plan: AutoReviewPlan,
  existing: Record<number, GameDecision>,
): Record<number, GameDecision> {
  const next: Record<number, GameDecision> = { ...existing };
  for (const suggestion of Object.values(plan.byGame)) {
    if (suggestion.action === "manual" || existing[suggestion.gameId]) continue;
    next[suggestion.gameId] = {
      gameId: suggestion.gameId,
      included: suggestion.action === "include",
      reason: suggestion.reason,
      complianceConfirmed: isAutoConfirmedTb(suggestion),
      substitutions: [],
    };
  }
  return next;
}

/** A complete event range is not evidence that the lobby has finished. */
export function canApplyReviewSuggestions(
  source: MatchSource,
  hasDiff: boolean,
) {
  const closureEvent = hasMatchClosureEvent(source);
  return (
    !hasDiff &&
    source.complete &&
    source.currentGameId === null &&
    (source.match.endTime !== null || closureEvent) &&
    source.warnings.every(
      (warning) => closureEvent && warning === OPEN_MATCH_WARNING,
    )
  );
}

export function computeInitialAutoReview(
  source: MatchSource,
  context: AutoReviewContext,
  hasDiff: boolean,
): Record<number, GameDecision> {
  if (!canApplyReviewSuggestions(source, hasDiff)) return {};
  const plan = buildAutoReviewPlan(
    previewNewMpReview(source, context),
    context,
  );
  if (
    plan.needsManualCount ||
    plan.suggestedExcludeCount ||
    !plan.suggestedIncludeCount
  )
    return {};
  const decisions = decisionsFromAutoPlan(plan, {});
  // Check series completion without changing outstanding confirmations.
  const proposed = Object.values(decisions).map((decision) => ({
    ...decision,
    complianceConfirmed: true,
  }));
  return previewNewMpReview(source, context, proposed).canSubmit
    ? decisions
    : {};
}

export function formatManualModSummary(
  players: readonly PlayerModCheck[],
  resolveName: (osuId: number | null) => string,
): string {
  const items = players.map(
    (p) => `${resolveName(p.osuId)} [${p.displayMods.join("+")}]`,
  );
  return `Verified mods: ${items.join(", ")}`;
}
