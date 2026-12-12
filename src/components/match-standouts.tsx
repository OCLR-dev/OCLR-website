"use client";

import Image from "next/image";
import { useAppTranslations } from "@/i18n/shared";
import type { MatchDetails } from "@/lib/match-details-model";
import type {
  MatchStandout,
  StandoutComparison,
} from "@/lib/match-standouts-model";
import { Avatar } from "./avatar";
import Link from "./pending-link";
import { PlayerClassBadge } from "./player-class-badge";
import styles from "./match-standouts.module.css";
import { StandoutPerformance } from "./standout-card-parts";

export type StandoutProfile = {
  coverUrl: string | null;
  pp: number | null;
  ppEstimated: boolean;
};

export function MatchStandouts({
  players,
  comparisons,
  profiles,
  ratings,
  teams,
  slug,
  comparing = false,
}: {
  players: (MatchStandout | null)[];
  comparisons?: (StandoutComparison | null)[];
  profiles?: Record<number, StandoutProfile>;
  ratings?: NonNullable<MatchDetails["rating"]>["players"];
  teams: { id: string; name: string }[];
  slug: string;
  comparing?: boolean;
}) {
  const tr = useAppTranslations();
  if (!players.some(Boolean)) return null;
  const mraMax = Math.max(
    2,
    ...players.flatMap((player) =>
      player && Number.isFinite(player.mra) ? [player.mra] : [],
    ),
  );
  return (
    <section className={styles.section} aria-label={tr("Match standouts")}>
      <div className={styles.cards}>
        {players.map((player, side) => {
          if (!player)
            return (
              <div key={side} className={styles.empty}>
                {tr("No approved scored games available for rating.")}
              </div>
            );
          const comparison = comparisons?.[side];
          const profile = profiles?.[player.userId];
          const evaluation = ratings?.find((p) => p.userId === player.userId);
          return (
            <article
              className={styles.card}
              data-side={side === 0 ? "home" : "away"}
              key={side}
            >
              <div
                className={styles.identity}
                data-banner={profile?.coverUrl ? "true" : undefined}
              >
                {profile?.coverUrl && (
                  <Image
                    className={styles.identityBanner}
                    src={profile.coverUrl}
                    alt=""
                    fill
                    sizes="(max-width: 928px) 40vw, 20vw"
                    unoptimized
                  />
                )}
                <Link
                  prefetch={false}
                  href={`/players/${player.userId}?edition=${slug}`}
                  className={styles.avatarLink}
                  aria-label={player.username}
                >
                  <Avatar osuId={player.userId} username={player.username} />
                </Link>
                <div className={styles.name}>
                  <Link
                    prefetch={false}
                    href={`/players/${player.userId}?edition=${slug}`}
                  >
                    {player.username}
                  </Link>
                  <span className={styles.team}>
                    {teams.find((t) => t.id === player.teamId)?.name}
                  </span>
                  <span className={styles.pp}>
                    {profile?.pp != null
                      ? `${profile.pp.toLocaleString(tr.locale, { maximumFractionDigits: 0 })} ${tr(profile.ppEstimated ? "Derived pp" : "PP")}`
                      : `— ${tr("PP")}`}
                  </span>
                  <div className={styles.evaluation}>
                    <PlayerClassBadge
                      classification={evaluation?.classification ?? null}
                      indices={evaluation}
                    />
                  </div>
                </div>
              </div>
              <StandoutPerformance
                mra={player.mra}
                mraMax={mraMax}
                tallies={player}
                metrics={player.metrics}
                placementFor={(metric) => comparison?.[metric]}
                fallbackLabel={
                  comparing ? tr("Comparing season data…") : undefined
                }
              />
            </article>
          );
        })}
      </div>
    </section>
  );
}
