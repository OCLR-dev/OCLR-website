import { Suspense } from "react";
import { after } from "next/server";
import type { MatchDetails } from "@/lib/match-details-model";
import { publicMappoolMatchDetails } from "@/lib/public-competition";
import { publicMappoolBeatmapsByPool } from "@/lib/mappool-reads";
import { remoteMode } from "@/lib/data-source";
import { HttpError } from "@/lib/http";
import {
  cachedDirectoryStatistics,
  refreshDirectoryStatistics,
} from "@/lib/osu-profiles";
import {
  compareStandout,
  matchPerformances,
  teamStandouts,
  type MatchStandout,
  type StandoutComparison,
} from "@/lib/match-standouts-model";
import { MatchStandouts, type StandoutProfile } from "./match-standouts";

type Props = {
  slug: string;
  fixtureId: string;
  poolId: string | null;
  details: MatchDetails;
  teams: { id: string; name: string }[];
};

async function readStandoutProfiles(
  players: (MatchStandout | null)[],
  slug: string,
): Promise<Record<number, StandoutProfile>> {
  const remote = remoteMode();
  const ids = [...new Set(players.flatMap((p) => (p ? [p.userId] : [])))];
  const loaded = await Promise.all(
    ids.map(async (id) => {
      try {
        // Public saved profiles only: never refresh the provider during this read.
        const data = remote
          ? await (
              await import("@/lib/frontend-data")
            ).frontendProfile(String(id), slug)
          : await (
              await import("@/lib/player-profiles")
            ).publishedPlayerProfile(String(id), "osu", slug, undefined, true);
        return { id, snapshot: data.snapshot };
      } catch (error) {
        // A 404 removes the saved artwork with the profile. Other read failures
        // keep the saved snapshot so its pp and banner still render.
        if (remote || (error instanceof HttpError && error.status === 404))
          return null;
        const { readSavedPlayerProfile } =
          await import("@/lib/player-profiles");
        const snapshot = await readSavedPlayerProfile(id, "osu").catch(
          () => null,
        );
        return snapshot ? { id, snapshot } : null;
      }
    }),
  );
  const visible = loaded.filter((p) => p !== null);
  const missingPp = visible
    .filter(({ snapshot }) => (snapshot?.profile.statistics.pp ?? 0) <= 0)
    .map(({ id }) => id);
  let derived = new Map<number, number | null>();
  if (!remote && missingPp.length) {
    try {
      derived = await (
        await import("@/lib/player-best-scores")
      ).readDerivedPlayerPp(missingPp);
    } catch {
      // Artwork and official pp remain usable if the saved BP cache is unavailable.
    }
  }
  return Object.fromEntries(
    visible.map(({ id, snapshot }) => {
      const official = snapshot?.profile.statistics.pp ?? null;
      const estimate = derived.get(id);
      const ppEstimated =
        (official === null || official <= 0) &&
        typeof estimate === "number" &&
        Number.isFinite(estimate) &&
        estimate > 0;
      return [
        id,
        {
          coverUrl: snapshot?.profile.coverUrl ?? null,
          pp: ppEstimated ? estimate : official,
          ppEstimated,
        },
      ];
    }),
  );
}

async function ComparedStandouts(props: Props) {
  const players = teamStandouts(props.details);
  const profiles = readStandoutProfiles(players, props.slug);
  let comparisons: (StandoutComparison | null)[] | undefined;
  try {
    const poolBeatmaps = props.poolId
      ? await publicMappoolBeatmapsByPool(props.slug)
      : new Map<string, number[]>();
    const beatmapIds = new Set(
      props.poolId ? (poolBeatmaps.get(props.poolId) ?? []) : [],
    );
    if (!beatmapIds.size)
      for (const game of props.details.games)
        if (game.beatmapId !== null) beatmapIds.add(game.beatmapId);
    const mappool = beatmapIds.size
      ? await publicMappoolMatchDetails(
          props.slug,
          props.fixtureId,
          beatmapIds,
          poolBeatmaps,
        )
      : [];
    const population = [props.details, ...mappool].flatMap(matchPerformances);
    comparisons = players.map((p) =>
      p ? compareStandout(p, population) : null,
    );
  } catch {
    // Never label a partially fetched population as the whole mappool.
  }
  return (
    <MatchStandouts
      slug={props.slug}
      teams={props.teams}
      players={players}
      ratings={props.details.rating?.players}
      comparisons={comparisons}
      profiles={await profiles}
    />
  );
}

export function MatchStandoutsSection(props: Props) {
  const players = teamStandouts(props.details);
  if (!players.some(Boolean)) return null;
  if (!remoteMode()) {
    const ids = [...new Set(players.flatMap((p) => (p ? [p.userId] : [])))];
    // The cards read saved profiles only. Fill a never-cached profile after the
    // response so its pp and banner appear on the next visit.
    try {
      after(async () => {
        try {
          const { refreshIds } = await cachedDirectoryStatistics(ids);
          if (refreshIds.length)
            await refreshDirectoryStatistics(
              refreshIds,
              async () => new Set(refreshIds.slice(0, 2)),
            );
        } catch {
          // A profile refresh must never affect an otherwise usable match page.
        }
      });
    } catch {
      // Rendering outside a Next request has no response to defer into.
    }
  }
  return (
    <Suspense
      fallback={
        <MatchStandouts
          slug={props.slug}
          teams={props.teams}
          players={players}
          ratings={props.details.rating?.players}
          comparing
        />
      }
    >
      <ComparedStandouts {...props} />
    </Suspense>
  );
}
