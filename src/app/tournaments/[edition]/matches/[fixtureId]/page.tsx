import {
  exhibitionNotice,
  competitionStageLabel,
} from "@/lib/competition-stage";
import { InfoNote } from "@/components/info-note";
import { historicalPage } from "@/components/historical-archive";
import { MatchDetailsView } from "@/components/match-details";
import { MappoolActionIcon } from "@/components/mappool-action-icon";
import { RefreshAt } from "@/components/refresh-at";
import { SheetIcon } from "@/components/sheet-icon";
import { uniqueBeatmap } from "@/lib/match-details-model";
import { slotLabel } from "@/lib/mappool-model";
import { publicMappools } from "@/lib/mappool-reads";
import { modCategoryFromLabel } from "@/lib/mod-category";
import styles from "./match-summary.module.css";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { formatDate } from "@/lib/editions";
import { publicFixture } from "@/lib/public-competition";
import { nextFixtureStart } from "@/lib/fixture-status";
import { remotePage } from "@/lib/remote-page";
import Link from "next/link";
import { notFound } from "next/navigation";
export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Match details") };
}

async function Issue271Page({
  params,
}: {
  params: Promise<{ edition: string; fixtureId: string }>;
}) {
  const tr = await getAppTranslations();

  const { edition: slug, fixtureId } = await params;
  const archivePage = await historicalPage(slug, "match", fixtureId);
  if (archivePage) return archivePage;
  const f = await publicFixture(slug, fixtureId);
  if (!f) notFound();
  const result = f.result;
  const detailPoolId =
    result?.refereeGames?.length || result?.bans?.length
      ? f.pool?.id
      : undefined;
  const detailPool = detailPoolId
    ? (await publicMappools(slug, detailPoolId)).find(
        (pool) => pool.id === detailPoolId,
      )
    : undefined;
  const matchBans = result?.bans ?? [];
  const homeBans = matchBans.filter((ban) => ban.teamId === f.home.team?.id);
  const awayBans = matchBans.filter((ban) => ban.teamId === f.away.team?.id);
  const renderBanSide = (
    side: "home" | "away",
    teamName: string,
    bans: typeof matchBans,
  ) => (
    <div className={styles.banSideBox} data-side={side}>
      <div className={styles.banSideHead}>
        <span>{teamName}</span>
        <span className={styles.banSideRole}>
          {side === "home"
            ? tr("Red bans · {value0}", { value0: bans.length })
            : tr("Blue bans · {value0}", { value0: bans.length })}
        </span>
      </div>
      <ul className={styles.banList}>
        {bans.length ? (
          bans.map((ban, index) => {
            const entry =
              detailPool?.entries.find(
                (e) =>
                  e.beatmapId === ban.beatmapId &&
                  e.category.toUpperCase() === ban.category.toUpperCase(),
              ) ?? uniqueBeatmap(detailPool?.entries ?? [], ban.beatmapId);
            const slot =
              ban.slot ||
              (entry
                ? slotLabel(entry.category, entry.position)
                : ban.category);
            const title =
              entry?.metadata.artist && entry?.metadata.title
                ? `${entry.metadata.artist} — ${entry.metadata.title}`
                : entry?.metadata.title ||
                  tr("Beatmap {value0}", { value0: ban.beatmapId });
            const difficulty = entry?.metadata.difficulty;
            const content = (
              <>
                {ban.order !== undefined && (
                  <span className={styles.banSeq}>{`B${ban.order}`}</span>
                )}
                <span
                  className={styles.mod}
                  data-mod={modCategoryFromLabel(ban.category)}
                >
                  {slot}
                </span>
                <span className={styles.banMapInfo}>
                  <span className={styles.banMapTitle}>{title}</span>
                  {difficulty && (
                    <span className={styles.banMapDiff}>{difficulty}</span>
                  )}
                </span>
                <span className={styles.banExt} aria-hidden="true">
                  ↗
                </span>
              </>
            );
            return (
              <li
                key={`${ban.teamId}-${ban.beatmapId}-${index}`}
                className={styles.banItem}
              >
                {f.pool && entry ? (
                  <Link
                    href={`/tournaments/${slug}/mappools?pool=${encodeURIComponent(f.pool.id)}#map-${entry.id}`}
                    title={`${slot} · ${title}`}
                  >
                    {content}
                  </Link>
                ) : (
                  <a
                    href={`https://osu.ppy.sh/beatmaps/${ban.beatmapId}`}
                    target="_blank"
                    rel="noreferrer"
                    title={`${slot} · ${title}`}
                  >
                    {content}
                  </a>
                )}
              </li>
            );
          })
        ) : (
          <li className={styles.banEmpty}>{tr("No banned beatmaps")}</li>
        )}
      </ul>
    </div>
  );
  const nextStart = nextFixtureStart([f]);
  function teamLabel(
    { team, label }: NonNullable<typeof f>["home"],
    side: "home" | "away",
  ) {
    return (
      <div className={styles.team} data-side={side}>
        {team && !team.exhibition ? (
          <Link href={`/tournaments/${slug}/teams/${team.id}`}>{label}</Link>
        ) : (
          <span>{label}</span>
        )}
        {team && result?.winnerTeamId === team.id && (
          <small className={styles.winner}>
            <SheetIcon kind="check" />
            {tr("Winner")}
          </small>
        )}
      </div>
    );
  }
  return (
    <>
      {nextStart !== null && <RefreshAt time={nextStart} />}
      <Link
        className="text-link"
        href={`/tournaments/${slug}/schedule#row-${f.id}`}
      >
        {tr("← All matches")}
      </Link>
      {f.stage === "exhibition" && (
        <p className="notice">{tr(exhibitionNotice)}</p>
      )}
      <PageHeading
        eyebrow={`${tr(competitionStageLabel(f.stage))} / ${f.roundName}`}
        title={f.label}
      >
        {f.status === "cancelled" ? (
          tr("Cancelled — no winner assumed")
        ) : result ? (
          tr("Approved and published result")
        ) : (
          <>
            {f.status === "ended" && <>{tr("Ended")} · </>}
            {f.status === "in_progress" && <>{tr("In progress")} · </>}
            {tr("Awaiting published result")}
          </>
        )}
      </PageHeading>
      <section className={`panel ${styles.summary}`}>
        <div className={styles.scoreboard}>
          {teamLabel(f.home, "home")}
          <strong className={styles.score}>
            {result ? (
              <>
                <span data-side="home">{result.homeWins}</span>
                <span className={styles.separator}> : </span>
                <span data-side="away">{result.awayWins}</span>
              </>
            ) : (
              tr("vs")
            )}
          </strong>
          {teamLabel(f.away, "away")}
        </div>
        {result?.draw && <p className={styles.draw}>{tr("Approved draw")}</p>}
        {matchBans.length > 0 && (
          <section
            className={styles.bansSection}
            aria-label={tr("Banned beatmaps")}
          >
            <div className={styles.bansHeader}>
              <span className={styles.bansTitle}>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="m5.6 5.6 12.8 12.8" />
                </svg>
                {tr("Banned beatmaps")}
              </span>
              <span className={styles.bansMeta}>
                {tr("{value0} banned", { value0: matchBans.length })}
              </span>
            </div>
            <div className={styles.bansGrid}>
              {renderBanSide("home", f.home.label, homeBans)}
              {renderBanSide("away", f.away.label, awayBans)}
            </div>
          </section>
        )}
        <div className={styles.resources}>
          {f.scheduledAt ? (
            <time dateTime={f.scheduledAt}>
              {formatDate(f.scheduledAt, f.timeZone, tr.locale)}
            </time>
          ) : (
            <span>{tr("Match time TBA")}</span>
          )}
          {f.pool && (
            <Link
              href={`/tournaments/${slug}/mappools?pool=${encodeURIComponent(f.pool.id)}`}
            >
              {tr("Released mappool: ")}
              {f.pool.name}
            </Link>
          )}
          {result?.mpUrl && (
            <a href={result.mpUrl} target="_blank" rel="noreferrer">
              {tr("osu! multiplayer source #")}
              {result.mpId} ↗
            </a>
          )}
          {result?.vodUrl && (
            <a href={result.vodUrl} target="_blank" rel="noreferrer">
              <MappoolActionIcon kind="replays" />
              {tr("Watch match recording")}
            </a>
          )}
        </div>
        {!f.confirmed && (
          <p className="notice">
            {tr(
              "This fixture awaits confirmation against published progression. No score or multiplayer source is shown until the teams agree with the approved record.",
            )}
          </p>
        )}
        {result ? (
          <>
            {result.publicNote && (
              <InfoNote>
                <p className="notice">{result.publicNote}</p>
              </InfoNote>
            )}
            {!!result.refereeGames?.length && (
              <section className={styles.outcomes}>
                <h2>{tr("Referee-recorded map outcomes")}</h2>
                <ol>
                  {result.refereeGames.map((game, index) => {
                    const entry = uniqueBeatmap(
                      detailPool?.entries.filter(
                        (e) => e.category === game.category,
                      ) ?? [],
                      game.beatmapId,
                    );
                    const slot = entry
                      ? slotLabel(entry.category, entry.position)
                      : game.category;
                    const title =
                      entry?.metadata.title ||
                      f.details?.games.find(
                        (recorded) =>
                          recorded.beatmapId === game.beatmapId &&
                          recorded.beatmap?.title,
                      )?.beatmap?.title;
                    const side =
                      game.winnerTeamId === f.home.team?.id
                        ? "home"
                        : game.winnerTeamId === f.away.team?.id
                          ? "away"
                          : undefined;
                    return (
                      <li key={index}>
                        <span className={styles.order} aria-hidden="true">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <a
                          href={`https://osu.ppy.sh/beatmaps/${game.beatmapId}`}
                        >
                          <span
                            className={styles.mod}
                            data-mod={modCategoryFromLabel(game.category)}
                          >
                            {slot}
                          </span>
                          {game.exMode && (
                            <span className="badge">{tr("EX mode")}</span>
                          )}
                          <span>
                            {title ||
                              tr("Beatmap {value0}", {
                                value0: game.beatmapId,
                              })}
                          </span>
                        </a>
                        <span className={styles.outcome} data-side={side}>
                          {side
                            ? f[side].label
                            : tr(
                                game.winnerTeamId ? "Unresolved" : "Tied game",
                              )}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}
            <p className={styles.updated}>
              {tr("Published · Updated")}{" "}
              {tr(formatDate(result.updatedAt, f.timeZone, tr.locale))}
            </p>
          </>
        ) : (
          <InfoNote>
            <p className="muted">
              {tr(
                "Scores and source links appear after separate review, approval and publication.",
              )}
            </p>
          </InfoNote>
        )}
      </section>
      {(f.details || !result?.refereeGames) && (
        <MatchDetailsView
          details={f.details}
          mpRecordOnly={Boolean(result?.refereeGames)}
          slug={slug}
          teams={[f.home.team, f.away.team].flatMap((t) => (t ? [t] : []))}
          timeZone={f.timeZone}
        />
      )}
    </>
  );
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
