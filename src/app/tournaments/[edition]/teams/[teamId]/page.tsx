import { historicalPage } from "@/components/historical-archive";
import { PlayerCard } from "@/components/player-card";
import { TeamAvatar } from "@/components/team-avatar";
import { EmptyState } from "@/components/ui";
import styles from "./team-detail.module.css";
import { getAppTranslations } from "@/i18n/server";
import { publicDraftResults } from "@/lib/broadcast";
import { remotePage } from "@/lib/remote-page";
import { publishedTeam } from "@/lib/team-reads";
import { publishedTeamRosterProfiles } from "@/lib/team-roster-profiles";
import Link from "next/link";
import { notFound } from "next/navigation";
async function Issue271Page({
  params,
}: {
  params: Promise<{ edition: string; teamId: string }>;
}) {
  const tr = await getAppTranslations();

  const { edition, teamId } = await params;
  const archivePage = await historicalPage(edition, "team", teamId);
  if (archivePage) return archivePage;
  const team = await publishedTeam(edition, teamId);
  if (!team) notFound();
  const [draft, profiles] = await Promise.all([
    team.members?.length ? publicDraftResults(edition) : null,
    team.members ? publishedTeamRosterProfiles(edition, [team]) : null,
  ]);
  const tiers = new Map(
    draft?.picks.map(({ player, tier }) => [player.osuId, tier] as const),
  );
  return (
    <>
      <div className={styles.backRow}>
        <Link className="context-link" href={`/tournaments/${edition}/teams`}>
          {tr("All teams")}
        </Link>
      </div>
      <header className={styles.dossier}>
        <TeamAvatar team={team} />
        <div className={styles.dossierMain}>
          <div className={styles.dossierPills}>
            {team.members && (
              <>
                <span className={styles.pill} data-tone="ok">
                  {tr("Published roster")}
                </span>
                <span className={styles.pill}>
                  {tr("Players")} · {team.members.length}
                </span>
              </>
            )}
            {team.members && team.coaches.length > 0 && (
              <span className={styles.pill}>
                {tr("Coaches")} · {team.coaches.length}
              </span>
            )}
          </div>
          <h1 className={styles.dossierTitle}>{team.name}</h1>
        </div>
      </header>
      {team.members ? (
        <section aria-labelledby="roster-heading">
          <h2 id="roster-heading">{tr("Published roster")}</h2>
          <ul className="public-roster-grid">
            {team.members.map((member) => {
              const tier =
                member.osuId === team.captainId ? 0 : tiers.get(member.osuId);
              return (
                <PlayerCard
                  key={member.osuId}
                  osuId={member.osuId}
                  username={member.username}
                  profileHref={`/players/${member.osuId}?edition=${edition}`}
                  profile={profiles?.[member.osuId]}
                  draftTier={tier}
                  badgesAboveName
                />
              );
            })}
          </ul>
        </section>
      ) : (
        <EmptyState title={tr("Roster awaiting publication")}>
          {tr(
            "Roster details remain private until finalized and approved for release.",
          )}
        </EmptyState>
      )}
      {team.members && team.coaches.length > 0 && (
        <section className="spaced" aria-labelledby="coach-heading">
          <h2 id="coach-heading">{tr("Coaches")}</h2>
          <ul className="public-roster-grid">
            {team.coaches.map((c) => (
              <PlayerCard
                key={c.osuId}
                osuId={c.osuId}
                username={c.username}
                profileHref={`/players/${c.osuId}?edition=${edition}`}
                profile={profiles?.[c.osuId]}
                roleLabel={tr("Coach")}
                badgesAboveName
              />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
