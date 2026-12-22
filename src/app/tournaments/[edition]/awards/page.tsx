import { defaultAwardThresholds } from "@/lib/award-model";
import { Avatar } from "@/components/avatar";
import { AwardPolicy } from "@/components/award-policy";
import { AwardTable } from "@/components/award-table";
import { historicalPage } from "@/components/historical-archive";
import { PlayerClassBadge } from "@/components/player-class-badge";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { awardValue, isMraPolicy } from "@/lib/award-model";
import { publicAwards } from "@/lib/award-reads";
import { awardTierLabel } from "@/lib/award-tiers";
import { displayTimeZone } from "@/lib/edition-time";
import { remotePage } from "@/lib/remote-page";
import { seasonPageTitle } from "@/lib/season-page-title";
import Link from "next/link";
import { notFound } from "next/navigation";
import styles from "./awards.module.css";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ edition: string }>;
}) {
  const tr = await getAppTranslations();
  return {
    title: seasonPageTitle((await params).edition, tr("Weekly awards")),
  };
}

function shortRange(
  startsAt: string,
  endsAt: string,
  timeZone: string,
  locale: string,
) {
  const fmt = new Intl.DateTimeFormat(locale, {
    timeZone,
    month: "numeric",
    day: "numeric",
  });
  return `${fmt.format(new Date(startsAt))} – ${fmt.format(new Date(endsAt))}`;
}

async function Issue271Page({
  params,
  searchParams,
}: {
  params: Promise<{ edition: string }>;
  searchParams: Promise<{ week?: string }>;
}) {
  const tr = await getAppTranslations();
  const slug = (await params).edition;
  const archivePage = await historicalPage(slug, "awards");
  if (archivePage) return archivePage;
  const releases = await publicAwards(slug);
  if (!releases) notFound();

  const orderedReleases = [...releases].sort((a, b) => b.week - a.week);
  const latestWeek = orderedReleases[0]?.week;
  const requested = Number((await searchParams).week);
  const selectedRelease =
    orderedReleases.find((r) => r.week === requested) ?? orderedReleases[0];
  const thresholds = selectedRelease?.thresholds ?? defaultAwardThresholds;
  const activePolicy = selectedRelease?.policy ?? "relative-game-mean-v1";

  return (
    <div className={styles.page}>
      <PageHeading title={tr("Weekly awards")} />

      {!orderedReleases.length ? (
        <section className={`panel ${styles.emptyPanel}`}>
          <h2>{tr("No weekly awards published yet.")}</h2>
          <p>
            {tr(
              "Once a week's reviewed match results are approved and published, MVP, MIP, and Best Rookie standings will appear here.",
            )}
          </p>
        </section>
      ) : (
        <>
          <nav
            className={`panel ${styles.weekBar}`}
            aria-label={tr("Review week")}
          >
            <div className={styles.weekTabs}>
              {orderedReleases.map((r) => {
                const isSelected = r.week === selectedRelease?.week;
                const isLatest = r.week === latestWeek;
                return (
                  <Link
                    key={r.week}
                    href={`?week=${r.week}`}
                    className={styles.weekTab}
                    aria-current={isSelected ? "page" : undefined}
                  >
                    <span className={styles.weekTabTitle}>
                      <span>{tr("Week {value0}", { value0: r.week })}</span>
                      {isLatest && (
                        <span className={styles.latestTag}>{tr("Latest")}</span>
                      )}
                    </span>
                    <span className={styles.weekTabDate}>
                      {shortRange(r.startsAt, r.endsAt, r.timeZone, tr.locale)}
                    </span>
                  </Link>
                );
              })}
            </div>
            {selectedRelease && (
              <div className={styles.weekMeta}>
                <span>
                  {tr("{value0} weeks", { value0: orderedReleases.length })}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {tr("Published {value0}", {
                    value0: new Intl.DateTimeFormat(tr.locale, {
                      timeZone: selectedRelease.timeZone,
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(selectedRelease.publishedAt)),
                  })}
                </span>
              </div>
            )}
          </nav>

          {selectedRelease && (
            <section
              className={`panel section ${styles.releasePanel}`}
              key={selectedRelease.week}
            >
              <header className={styles.releaseHeader}>
                <div className={styles.releaseHeading}>
                  <div className={styles.releaseTitleRow}>
                    <h2>
                      {tr("Week {value0}", { value0: selectedRelease.week })}
                    </h2>
                    {selectedRelease.week === latestWeek && (
                      <span className={styles.releasePill}>
                        {tr("Latest release")}
                      </span>
                    )}
                  </div>
                  <p className={styles.releaseWindow}>
                    {new Intl.DateTimeFormat(tr.locale, {
                      timeZone: selectedRelease.timeZone,
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(selectedRelease.startsAt))}{" "}
                    –{" "}
                    {new Intl.DateTimeFormat(tr.locale, {
                      timeZone: selectedRelease.timeZone,
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(selectedRelease.endsAt))}{" "}
                    · {displayTimeZone(selectedRelease.timeZone)}
                  </p>
                </div>

                {!selectedRelease.stale && (
                  <div className={styles.kpiPills}>
                    <div className={styles.kpiPill}>
                      <span className={styles.kpiLabel}>
                        {tr("Candidates")}
                      </span>
                      <span className={styles.kpiValue}>
                        {selectedRelease.candidates.length}
                      </span>
                    </div>
                    <div className={styles.kpiPill}>
                      <span className={styles.kpiLabel}>
                        {tr("MVP threshold ({count}+)", {
                          count: thresholds.mvp,
                        })}
                      </span>
                      <span className={styles.kpiValue}>
                        {
                          selectedRelease.candidates.filter(
                            (c) => c.appearances >= thresholds.mvp,
                          ).length
                        }
                      </span>
                    </div>
                    <div className={styles.kpiPill}>
                      <span className={styles.kpiLabel}>
                        {tr("Rookie pool (T{tier}+)", {
                          tier: thresholds.rookieTier,
                        })}
                      </span>
                      <span className={styles.kpiValue}>
                        {
                          selectedRelease.candidates.filter(
                            (c) =>
                              c.tier !== null &&
                              c.tier >= thresholds.rookieTier,
                          ).length
                        }
                      </span>
                    </div>
                  </div>
                )}
              </header>

              {selectedRelease.stale ? (
                <div className={styles.staleBox}>
                  <p className={styles.staleStatus} role="status">
                    {tr("Source changed; review required.")}
                  </p>
                  <p className={styles.staleHint}>
                    {tr(
                      "Reviewed match results or week boundaries changed after publication. Standings are hidden until staff republish this week.",
                    )}
                  </p>
                </div>
              ) : (
                <>
                  <div className={`award-winners ${styles.winnersGrid}`}>
                    {(
                      [
                        {
                          kind: "mvp",
                          kicker: "MOST VALUABLE PLAYER",
                          title: "MVP",
                          rule: tr("{count}+ appearances", {
                            count: thresholds.mvp,
                          }),
                        },
                        {
                          kind: "mip",
                          kicker: "MOST IMPROVED PLAYER",
                          title: "MIP",
                          rule: tr(
                            "Week 2+ · {count}+ both weeks · positive gain",
                            { count: thresholds.mip },
                          ),
                        },
                        {
                          kind: "rookie",
                          kicker: "BEST ROOKIE",
                          title: tr("Best Rookie"),
                          rule: tr("{count}+ appearances · Tier T{tier}+", {
                            count: thresholds.rookie,
                            tier: thresholds.rookieTier,
                          }),
                        },
                      ] as const
                    ).map(({ kind, kicker, title, rule }) => {
                      const ids = selectedRelease[kind];
                      const winners = ids
                        .map((id) =>
                          selectedRelease.candidates.find(
                            (p) => p.userId === id,
                          ),
                        )
                        .filter(
                          (
                            player,
                          ): player is (typeof selectedRelease.candidates)[number] =>
                            Boolean(player),
                        );

                      return (
                        <article
                          key={kind}
                          className={styles.awardCard}
                          data-kind={kind}
                        >
                          <header className={styles.awardCardHead}>
                            <div>
                              <p className={styles.awardKicker}>{kicker}</p>
                              <h3>{title}</h3>
                            </div>
                            <div className={styles.awardBadges}>
                              {winners.length > 1 && (
                                <span className={styles.tiedChip}>
                                  {tr("Tied")}
                                </span>
                              )}
                              <span className={styles.ruleChip}>{rule}</span>
                            </div>
                          </header>

                          {!winners.length ? (
                            <p className={styles.emptyAward}>
                              {kind === "mip" && selectedRelease.week === 1
                                ? tr("Available starting from week 2.")
                                : tr("No eligible winner.")}
                            </p>
                          ) : (
                            <div className={styles.winnerStack}>
                              {winners.map((player) => {
                                const tierKind =
                                  player.tier === 0
                                    ? "captain"
                                    : player.tier !== null &&
                                        player.tier >= thresholds.rookieTier
                                      ? "rookie"
                                      : "drafted";
                                return (
                                  <div
                                    key={player.userId}
                                    className={`award-winner ${styles.winnerRow}`}
                                  >
                                    <Avatar
                                      osuId={player.userId}
                                      username={player.username}
                                    />
                                    <div className={styles.winnerBody}>
                                      <a
                                        className={styles.winnerLink}
                                        href={`https://osu.ppy.sh/users/${player.userId}`}
                                        target="_blank"
                                        rel="noreferrer"
                                      >
                                        {player.username}
                                      </a>

                                      <div className={styles.winnerMetricRow}>
                                        <span className={styles.winnerMetric}>
                                          {kind === "mip"
                                            ? isMraPolicy(
                                                selectedRelease.policy,
                                              )
                                              ? `+${awardValue(player.improvement!, selectedRelease.policy)}`
                                              : tr(
                                                  "{value0} percentage points",
                                                  {
                                                    value0: `+${(player.improvement! / 10_000_000).toFixed(7)}`,
                                                  },
                                                )
                                            : awardValue(
                                                player.performance,
                                                selectedRelease.policy,
                                              )}
                                        </span>
                                        {isMraPolicy(
                                          selectedRelease.policy,
                                        ) && (
                                          <span className={styles.winnerUnit}>
                                            {"MRA"}
                                          </span>
                                        )}
                                      </div>

                                      {kind === "mip" &&
                                        player.previousPerformance !== null && (
                                          <div
                                            className={styles.progressionPill}
                                          >
                                            <span>
                                              {awardValue(
                                                player.previousPerformance,
                                                selectedRelease.policy,
                                              )}
                                            </span>
                                            <span aria-hidden="true">→</span>
                                            <strong>
                                              {awardValue(
                                                player.performance,
                                                selectedRelease.policy,
                                              )}
                                            </strong>
                                          </div>
                                        )}

                                      <div className={styles.winnerMetaChips}>
                                        {player.tier !== null && (
                                          <span
                                            className={styles.metaChip}
                                            data-tier={tierKind}
                                          >
                                            {awardTierLabel(player.tier)}
                                          </span>
                                        )}
                                        <span className={styles.metaChip}>
                                          {tr("{value0} appearances", {
                                            value0: player.appearances,
                                          })}
                                        </span>
                                        {isMraPolicy(selectedRelease.policy) &&
                                          player.ratingClass && (
                                            <PlayerClassBadge
                                              classification={
                                                player.ratingClass
                                              }
                                              indices={player.rating}
                                              showNotes={false}
                                            />
                                          )}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>

                  <div className={styles.boardSection}>
                    <div className={styles.boardHeader}>
                      <h3>{tr("Weekly standings")}</h3>
                      <span className="muted small">
                        {tr("Sorted by weekly performance")}
                      </span>
                    </div>
                    <AwardTable
                      {...selectedRelease}
                      weekNumber={selectedRelease.week}
                      filterable
                    />
                  </div>
                </>
              )}
            </section>
          )}
        </>
      )}

      <div className={styles.policySection} id="award-policy">
        <AwardPolicy policy={activePolicy} thresholds={thresholds} />
      </div>
    </div>
  );
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
