import { exhibitionNotice } from "@/lib/competition-stage";
import { historicalPage } from "@/components/historical-archive";
import { MatchDetailsView } from "@/components/match-details";
import { MatchRatingsSection } from "@/components/match-ratings-section";
import { MatchStandoutsSection } from "@/components/match-standouts-section";
import { MappoolActionIcon } from "@/components/mappool-action-icon";
import { RefreshAt } from "@/components/refresh-at";
import { SheetIcon } from "@/components/sheet-icon";
import styles from "./match-summary.module.css";
import { getAppTranslations } from "@/i18n/server";
import { formatDate } from "@/lib/editions";
import { publicFixture } from "@/lib/public-competition";
import { nextFixtureStart } from "@/lib/fixture-status";
import { slotLabel } from "@/lib/mappool-model";
import { publicMappools } from "@/lib/mappool-reads";
import { uniqueBeatmap } from "@/lib/match-details-model";
import { teamStandouts } from "@/lib/match-standouts-model";
import { modCategoryFromLabel } from "@/lib/mod-category";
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
  const refereeGames = result?.refereeGames ?? [];
  const poolId = f.pool?.id;
  const refereePool =
    refereeGames.length && poolId
      ? (await publicMappools(slug, poolId)).find((pool) => pool.id === poolId)
      : undefined;
  const nextStart = nextFixtureStart([f]);
  const standoutDetails =
    f.stage !== "exhibition" && f.status !== "cancelled" ? f.details : null;
  const standoutPlayerIds = teamStandouts(standoutDetails).flatMap((player) =>
    player ? [player.userId] : [],
  );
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
      <header className={styles.matchHeader}>
        <div className={styles.headerActions}>
          <Link
            className="button"
            href={`/tournaments/${slug}/schedule#row-${f.id}`}
          >
            {tr("← All matches")}
          </Link>
          {result?.mpId && result.mpUrl && (
            <a
              className="button secondary"
              href={result.mpUrl}
              target="_blank"
              rel="noreferrer"
            >
              {tr("MP #")}
              {result.mpId} ↗
            </a>
          )}
          {f.pool && (
            <Link
              className="button secondary"
              href={`/tournaments/${slug}/mappools?pool=${encodeURIComponent(f.pool.id)}`}
            >
              {tr("Mappool: {name}", { name: f.pool.name })}
            </Link>
          )}
          {result?.vodUrl && (
            <a
              className="button secondary"
              href={result.vodUrl}
              target="_blank"
              rel="noreferrer"
            >
              <MappoolActionIcon kind="replays" />
              {tr("Watch match recording")}
            </a>
          )}
        </div>
        <div className={styles.matchMeta}>
          {result && (
            <>
              <span className={styles.updated}>
                {tr("Published · Updated")}{" "}
                <time dateTime={result.updatedAt}>
                  {formatDate(result.updatedAt, f.timeZone, tr.locale)}
                </time>
              </span>
              {" · "}
            </>
          )}
          <h1>{f.label}</h1>
          {" · "}
          <span>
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
          </span>
        </div>
      </header>
      <section className={styles.scoreboardSummary}>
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
        {refereeGames.length > 0 && (
          <section className={styles.outcomes}>
            <h2>{tr("Referee-recorded map outcomes")}</h2>
            <ol role="list">
              {refereeGames.map((game, index) => {
                const entry = uniqueBeatmap(
                  refereePool?.entries.filter(
                    (entry) => entry.category === game.category,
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
                    <span className={styles.mapOrder}>{index + 1}</span>
                    <a href={`https://osu.ppy.sh/beatmaps/${game.beatmapId}`}>
                      <span
                        className={styles.mapSlot}
                        data-mod={modCategoryFromLabel(game.category)}
                      >
                        {slot}
                      </span>
                      {game.exMode && (
                        <span className="badge">{tr("EX mode")}</span>
                      )}
                      <span>
                        {title ||
                          tr("Beatmap {value0}", { value0: game.beatmapId })}
                      </span>
                    </a>
                    <span className={styles.outcome} data-side={side}>
                      {side
                        ? f[side].label
                        : tr(game.winnerTeamId ? "Unresolved" : "Tied game")}
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        )}
      </section>
      {standoutDetails && (
        <MatchStandoutsSection
          slug={slug}
          fixtureId={fixtureId}
          details={standoutDetails}
          teams={[f.home.team, f.away.team].flatMap((t) => (t ? [t] : []))}
        />
      )}
      {f.stage === "exhibition" && (
        <p className="notice">{tr(exhibitionNotice)}</p>
      )}
      {(f.details || !result?.refereeGames) && (
        <MatchDetailsView
          details={f.details}
          mpRecordOnly={Boolean(result?.refereeGames)}
          excludedPlayerIds={standoutPlayerIds}
          bans={result?.bans}
          ratingContent={
            f.details && !result?.refereeGames && f.stage !== "exhibition" ? (
              <MatchRatingsSection
                details={f.details}
                slug={slug}
                teams={[f.home.team, f.away.team].flatMap((t) =>
                  t ? [t] : [],
                )}
                excludedPlayerIds={standoutPlayerIds}
              />
            ) : undefined
          }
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
