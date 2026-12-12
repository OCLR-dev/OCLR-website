"use client";

import type { CSSProperties } from "react";
import Image from "next/image";
import { useAppTranslations } from "@/i18n/shared";
import { classColorVars, type PlayerClass } from "@/lib/player-class";
import type { PlayerRating } from "@/lib/yumu-rating";
import type { SeriesPerformance } from "@/lib/season-series-model";
import {
  standoutPlacement,
  type StandoutMetric,
} from "@/lib/match-standouts-model";
import { Avatar } from "./avatar";
import Link from "./pending-link";
import { PlayerClassBadge } from "./player-class-badge";
import matchStyles from "./match-standouts.module.css";
import styles from "./series-standouts.module.css";
import { StandoutPerformance } from "./standout-card-parts";

export type SeriesStandoutPlayer = {
  rank: number;
  userId: number;
  username: string;
  team: string;
  appearances: number;
  mra: number;
  rws: number;
  classification: PlayerClass | null;
  indices?: PlayerRating;
  performance: SeriesPerformance;
};

export type SeriesProfile = {
  coverUrl: string | null;
  pp: number | null;
};

const rankAccents: Record<
  number,
  { color: string; wash: string; ink?: string }
> = {
  1: {
    color: "var(--stat-rank-1-ink)",
    wash: "var(--stat-rank-1-bg)",
  },
  2: {
    color: "var(--stat-rank-2-ink)",
    wash: "var(--stat-rank-2-bg)",
  },
  3: {
    color: "var(--stat-rank-3-ink)",
    wash: "var(--stat-rank-3-bg)",
  },
};

export function SeriesStandouts({
  players,
  profiles,
  slug,
  maxMra,
  population,
  accentMode = "rank",
}: {
  players: SeriesStandoutPlayer[];
  profiles: Record<number, SeriesProfile>;
  slug?: string;
  maxMra: number;
  population: Record<StandoutMetric, (number | null)[]>;
  /**
   * Filtered views keep the original global ranks, so a podium accent would
   * claim a position the player may not hold in the current view. Use the
   * player's class colour there instead.
   */
  accentMode?: "rank" | "class";
}) {
  const tr = useAppTranslations();
  if (!players.length) return null;
  const mraMax = Math.max(2, maxMra);
  return (
    <div className={styles.grid} aria-label={tr("Top rated players")}>
      {players.map((player) => {
        const profile = profiles[player.userId];
        const playerHref = slug
          ? `/players/${player.userId}?edition=${slug}`
          : `/players/${player.userId}`;
        const values: Record<StandoutMetric, number | null> = {
          wins: player.performance.wins,
          rws: player.rws,
          attendance: player.performance.attendance,
          score: player.performance.score,
          accuracy: player.performance.accuracy,
          combo: player.performance.combo,
        };
        const accent =
          accentMode === "class"
            ? player.classification
              ? {
                  color: "var(--class-color)",
                  wash: "color-mix(in srgb, var(--class-color) 11%, var(--site-surface))",
                  ink: "color-mix(in srgb, var(--class-color) 50%, var(--site-foreground))",
                }
              : undefined
            : rankAccents[player.rank];
        return (
          <div key={player.userId} className={styles.cell}>
            <article
              className={matchStyles.card}
              data-layout="stacked"
              data-accent={accentMode}
              style={
                accent
                  ? ({
                      ...(classColorVars(player.classification?.category) ??
                        {}),
                      "--side-color": accent.color,
                      "--side-wash": accent.wash,
                      ...(accent.ink ? { "--side-ink": accent.ink } : {}),
                    } as CSSProperties)
                  : undefined
              }
            >
              <div
                className={matchStyles.identity}
                data-banner={profile?.coverUrl ? "true" : undefined}
              >
                {profile?.coverUrl && (
                  <Image
                    className={matchStyles.identityBanner}
                    src={profile.coverUrl}
                    alt=""
                    fill
                    sizes="(max-width: 960px) 90vw, 30vw"
                    unoptimized
                  />
                )}
                <Link
                  prefetch={false}
                  href={playerHref}
                  className={matchStyles.avatarLink}
                  aria-label={player.username}
                >
                  <Avatar osuId={player.userId} username={player.username} />
                </Link>
                <div className={matchStyles.name}>
                  <Link prefetch={false} href={playerHref}>
                    {player.username}
                  </Link>
                  <span className={matchStyles.team}>
                    {player.team} ·{" "}
                    {player.appearances.toLocaleString(tr.locale)}
                  </span>
                  <span className={matchStyles.pp}>
                    {profile?.pp != null
                      ? `${profile.pp.toLocaleString(tr.locale, {
                          maximumFractionDigits: 0,
                        })} ${tr("PP")}`
                      : `— ${tr("PP")}`}
                  </span>
                  <div className={matchStyles.evaluation}>
                    <PlayerClassBadge
                      classification={player.classification}
                      indices={player.indices}
                    />
                  </div>
                </div>
              </div>
              <StandoutPerformance
                mra={player.mra}
                mraMax={mraMax}
                tallies={player.performance}
                metrics={values}
                placementFor={(metric) =>
                  standoutPlacement(values[metric], population[metric])
                }
              />
            </article>
          </div>
        );
      })}
    </div>
  );
}
