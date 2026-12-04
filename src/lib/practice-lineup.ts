import type {
  FmPracticeMod,
  PracticeAttempt,
  PracticeTeamScores,
  PracticeVariant,
} from "./player-workspace-model";

type ScoreRecord = {
  userId: number;
  score: number | null;
  mods?: FmPracticeMod | null;
  scoreAttempts?: readonly PracticeAttempt[];
  teamScores?: PracticeTeamScores | null;
  stale?: boolean;
};
type LineupPlayer = { osuId: number; tier?: number };
type LineupScore = {
  userId: number;
  score: number;
  average: number | null;
  mods?: FmPracticeMod | null;
  variant: PracticeVariant;
};

function validScore(score: number | null): score is number {
  return score !== null && Number.isSafeInteger(score) && score >= 0;
}

export function practiceSoloScores(record: Omit<ScoreRecord, "userId">) {
  return [
    ...(validScore(record.score)
      ? [{ index: null, score: record.score, mods: record.mods ?? null }]
      : []),
    ...(record.scoreAttempts ?? []).flatMap(({ score, mods }, index) =>
      validScore(score) ? [{ index, score, mods }] : [],
    ),
  ];
}

export function practiceScoreStats(record: Omit<ScoreRecord, "userId">) {
  const scores = practiceSoloScores(record)
    .filter(({ mods }) => mods === (record.mods ?? null))
    .map(({ score }) => score);
  if (!scores.length) return { best: null, average: null, count: 0 };
  const total = scores.reduce((sum, score) => sum + BigInt(score), 0n);
  const count = BigInt(scores.length);
  return {
    best: Math.max(...scores),
    average: Number((total + count / 2n) / count),
    count: scores.length,
  };
}

export function practiceTeamScoreStats(record: Omit<ScoreRecord, "userId">) {
  return record.teamScores
    ? { ...record.teamScores, count: null }
    : practiceScoreStats(record);
}

export function practiceScoreRanks(records: readonly ScoreRecord[]) {
  const ordered = records
    .flatMap((record) => {
      if (record.stale) return [];
      const { best, average } = practiceTeamScoreStats(record);
      const score = best ?? average;
      return score === null ? [] : [{ userId: record.userId, score }];
    })
    .sort((a, b) => b.score - a.score || a.userId - b.userId);
  return new Map(ordered.map(({ userId }, index) => [userId, index + 1]));
}

function compareScores(a: LineupScore, b: LineupScore) {
  return b.score - a.score || a.userId - b.userId || a.variant - b.variant;
}

export function bestPracticeLineup(
  players: readonly LineupPlayer[],
  variants: readonly {
    variant: PracticeVariant;
    records: readonly ScoreRecord[];
  }[],
  category: string,
  ex: boolean,
) {
  const activeEx = ex && category !== "TB";
  const required = activeEx ? 3 : 4;
  // The public draft is authoritative. An unknown tier cannot establish EX eligibility.
  const eligible = new Set(
    players
      .filter(
        (player) =>
          !activeEx || (player.tier !== undefined && player.tier >= 2),
      )
      .map((player) => player.osuId),
  );
  const scores = variants
    .flatMap(({ variant, records }) =>
      records.flatMap((record): LineupScore[] => {
        if (record.stale || !eligible.has(record.userId)) return [];
        const { best, average } = practiceTeamScoreStats(record);
        return best === null
          ? []
          : [
              {
                userId: record.userId,
                score: best,
                average,
                mods: record.mods,
                variant,
              },
            ];
      }),
    )
    .sort(compareScores);
  const bestByPlayer = new Map<number, LineupScore>();
  for (const score of scores) {
    if (!bestByPlayer.has(score.userId)) bestByPlayer.set(score.userId, score);
  }
  const ranked = [...bestByPlayer.values()];
  let lineup: LineupScore[] = [];
  let total: bigint | null = null;
  function consider(candidate: LineupScore[]) {
    if (candidate.length !== required) return;
    const sum = candidate.reduce(
      (value, score) => value + BigInt(score.score),
      0n,
    );
    if (total === null || sum > total) {
      lineup = candidate.toSorted(compareScores);
      total = sum;
    }
  }
  if (category === "FM") {
    for (const hd of scores.filter((score) => score.mods === "HD")) {
      for (const hr of scores.filter(
        (score) => score.mods === "HR" || score.mods === "HD+HR",
      )) {
        if (hd.userId === hr.userId) continue;
        consider([
          hd,
          hr,
          ...ranked
            .filter(
              ({ userId }) => userId !== hd.userId && userId !== hr.userId,
            )
            .slice(0, required - 2),
        ]);
      }
    }
  } else {
    consider(ranked.slice(0, required));
  }
  return {
    lineup,
    total: total as bigint | null,
    average: lineup.reduce<bigint | null>(
      (sum, { average }) =>
        sum === null || average === null ? null : sum + BigInt(average),
      lineup.length ? 0n : null,
    ),
    required,
    activeEx,
  };
}
