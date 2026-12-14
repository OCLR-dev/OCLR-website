import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import "../../src/app/globals.css";
import type { BeatmapRankCardData } from "../../src/components/beatmap-rank-card";
import { PlayerLeaderboardCards } from "../../src/components/player-leaderboard-cards";
import { BeatmapLeaderboardCards } from "../../src/components/beatmap-leaderboard-cards";
import type { PlayerRankCardData } from "../../src/components/player-rank-card";
import { PLAYER_CLASS_POLICY } from "../../src/lib/player-class";
import en from "../../messages/en";

const stats = {
  rws: 0.1,
  wins: 2,
  losses: 1,
  appearances: 3,
  winRate: 2 / 3,
  participation: 1,
  nm: 1,
  mod: 1,
  hd: 1,
  hr: 1,
  dt: 1,
};
const statPositions = {
  rws: 0.5,
  wins: 0.5,
  losses: 0.5,
  appearances: 0.5,
  winRate: 0.5,
  participation: 0.5,
  nm: 0.5,
  mod: 0.5,
  hd: 0.5,
  hr: 0.5,
  dt: 0.5,
};
const params = new URLSearchParams(location.search);
const motion = params.has("motion");
const ratings = motion
  ? Array.from({ length: 50 }, (_, i) => 50 - i)
  : [3, 2, 1];
const players: PlayerRankCardData[] = ratings.map((mra, index) => ({
  rank: index + 1,
  osuId: 990001 + index,
  username: motion
    ? `Synthetic player ${mra} with a long display name for motion testing`
    : `Synthetic ${mra}`,
  pp: mra * 1000,
  mra,
  stats,
  mraPosition: 0.5,
  statPositions,
  classification: motion
    ? { category: "BC", code: "SMA", policy: PLAYER_CLASS_POLICY }
    : null,
  classIndices: null,
  avatarUrl: null,
  coverUrl: null,
}));
const maps: BeatmapRankCardData[] = [3, 1].map((picks, index) => ({
  rank: index + 1,
  beatmapId: 990001 + index,
  title: `Synthetic map ${picks}`,
  artist: "Synthetic artist",
  beatmapSetId: null,
  difficulty: "Synthetic difficulty",
  slot: "NM1",
  season: null,
  editionName: "Test edition",
  appearance: null,
  round: "Final",
  archive: false,
  roundId: "",
  stars: null,
  fittedStars: null,
  fittedOffset: null,
  offsetColor: null,
  picks,
  bans: 0,
  plays: picks,
  averageAccuracy: null,
  averageCombo: null,
  statPositions: {
    picks: null,
    bans: null,
    plays: null,
    averageAccuracy: null,
    averageCombo: null,
  },
}));

createRoot(document.getElementById("root")!).render(
  <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
    {params.get("board") === "beatmap" || params.has("beatmaps") ? (
      <BeatmapLeaderboardCards maps={params.has("beatmaps") ? [] : maps} />
    ) : (
      <PlayerLeaderboardCards players={players} />
    )}
  </NextIntlClientProvider>,
);
