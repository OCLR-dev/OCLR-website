import type { PickemOutcome, PickemRules, PickemScore } from "./pickem-model";

export type PickemSaved = {
  outcomeKey: PickemOutcome;
  score: PickemScore | null;
  version: number;
  updatedAt: string;
};

export type PickemStatus = "open" | "closed" | "pending" | "settled" | "void";
export type PickemTeam = { id: string; name: string; avatarKey: string | null };
export type PickemGroup = { key: string; name: string; tone: number };
export type PickemFixture = {
  fixtureId: string;
  windowId: string;
  label: string;
  roundId: string;
  roundName: string;
  group?: PickemGroup | null;
  scheduledAt: string | null;
  closesAt: string;
  timeZone: string;
  home: PickemTeam;
  away: PickemTeam;
  status: PickemStatus;
  voidReason: string | null;
  outcomes: readonly PickemOutcome[];
  scoreRules: PickemRules | null;
  mine: PickemSaved | null;
  predictionCount: number | null;
  distribution?: { outcomeKey: PickemOutcome; count: number }[];
  result: {
    outcomeKey: PickemOutcome;
    officialScore: PickemScore;
    score: PickemScore | null;
    revision: number;
  } | null;
  points: { outcomePoints: number; scorePoints: number; points: number } | null;
};

export type PickemRank = {
  osuId?: number;
  position: number;
  tied: boolean;
  username: string;
  mine: boolean;
  points: number;
  correct: number;
  exact: number;
  settled: number;
};

export type PickemNamedPage = {
  rows: {
    osuId?: number;
    username: string;
    outcomeKey: PickemOutcome;
    score: PickemScore | null;
  }[];
  nextCursor: number | null;
};
