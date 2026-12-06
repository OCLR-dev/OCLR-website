import { Suspense, type ComponentProps } from "react";
import { remoteMode } from "@/lib/data-source";
import { MatchRatings } from "./match-ratings";

type Props = ComponentProps<typeof MatchRatings>;

async function RatingsWithBanners(props: Props) {
  const report = props.details.rating;
  if (!report || report.issues.length) return <MatchRatings {...props} />;
  const excluded = new Set(props.excludedPlayerIds);
  const ids = [
    ...new Set(
      report.players
        .filter((player) => !excluded.has(player.userId))
        .map((player) => player.userId),
    ),
  ];
  const remote = remoteMode();
  const playerCovers = Object.fromEntries(
    await Promise.all(
      ids.map(async (id) => {
        try {
          // Read published saved profiles without refreshing the provider.
          const data = remote
            ? await (
                await import("@/lib/frontend-data")
              ).frontendProfile(String(id), props.slug)
            : await (
                await import("@/lib/player-profiles")
              ).publishedPlayerProfile(
                String(id),
                "osu",
                props.slug,
                undefined,
                true,
              );
          return [id, data.snapshot?.profile.coverUrl ?? null] as const;
        } catch {
          // A missing banner must not hide the player's rating.
          return [id, null] as const;
        }
      }),
    ),
  );
  return <MatchRatings {...props} playerCovers={playerCovers} />;
}

export function MatchRatingsSection(props: Props) {
  return (
    <Suspense fallback={<MatchRatings {...props} />}>
      <RatingsWithBanners {...props} />
    </Suspense>
  );
}
