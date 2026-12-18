import { captainDiscordBindingsForAdmin } from "@/lib/captain-discord";
import { TeamDirectory } from "@/components/team-directory";
import { TeamManagementWorkspace } from "@/components/team-management-workspace";
import styles from "@/components/team-workspace.module.css";
import { StageGroups } from "@/components/stage-groups";
import { StaffReadOnlyContext } from "@/components/staff-read-only";
import { staffGroupWorkspace } from "@/lib/fixture-reads";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { authorizedPage } from "@/lib/auth/page";
import { requireStaff } from "@/lib/auth/staff-request";
import { captainSetupPresence } from "@/lib/captain-reads";
import { remotePage } from "@/lib/remote-page";
import { staffTeams } from "@/lib/team-reads";
import Link from "next/link";
async function Issue271Page({
  params,
}: {
  params: Promise<{ edition: string }>;
}) {
  const tr = await getAppTranslations();

  return authorizedPage(async () => {
    const actor = await requireStaff();
    const { edition } = await params;
    const setup = await captainSetupPresence(actor, edition);
    const data = await staffTeams(actor, edition);
    const discordBindings = await captainDiscordBindingsForAdmin(
      actor,
      edition,
    );
    const competition = await staffGroupWorkspace(actor, edition);
    const teamAvatars = new Map(
      data.teams.map((team) => [team.id, team.avatarKey]),
    );
    const groupTeams = competition.teams.map((team) => ({
      ...team,
      avatarKey: teamAvatars.get(team.id),
    }));
    const stages = competition.stages;
    const groups = stages.flatMap((stage) =>
      (stage.groupConfiguration?.groups ?? []).map((group, index) => ({
        id: stage.id + ":" + (group.key ?? index),
        name: group.name,
        teamIds: group.teamIds,
        tone: index % 8,
      })),
    );
    const assignedIds = new Set(groups.flatMap((group) => group.teamIds));
    const publishedCount = data.teams.filter(
      (team) => team.identityPublished,
    ).length;
    const unassignedCount = data.teams.filter(
      (team) => !assignedIds.has(team.id),
    ).length;
    return (
      <>
        <div className={styles.pageTop}>
          <PageHeading
            eyebrow={tr("PARTICIPANTS")}
            title={tr("Team management")}
          />
          {data.locked && (
            <p className={styles.lockBanner} role="status">
              <span>
                {tr(
                  "Roster capacity is locked for the draft. Team name and avatar can still be corrected.",
                )}
              </span>
              <Link href={`/admin/tournaments/${edition}/draft`}>
                {tr("Open live draft")}
              </Link>
            </p>
          )}
        </div>
        {!data.locked && !data.teams.length && !setup.hasCaptains && (
          <section
            className={styles.setupCard}
            aria-labelledby="team-setup-heading"
          >
            <h2 id="team-setup-heading">{tr("No teams yet")}</h2>
            <p className={styles.setupHint}>
              {tr(
                "Appoint captains to configure teams. Players join through the draft.",
              )}
            </p>
            <div className={styles.setupActions}>
              <Link
                className="button"
                href={`/admin/tournaments/${edition}/captains`}
              >
                {tr("Appoint captains")}
              </Link>
              {!setup.hasCandidates && (
                <Link
                  className="button secondary"
                  href={`/admin/tournaments/${edition}/registrations`}
                >
                  {tr("Review registrations")}
                </Link>
              )}
            </div>
          </section>
        )}
        <TeamManagementWorkspace
          summary={{
            total: data.teams.length,
            published: publishedCount,
            unassigned: unassignedCount,
            hasGroups: groups.length > 0,
          }}
          directory={
            <TeamDirectory
              data={data}
              edition={edition}
              groups={groups}
              discordBindings={discordBindings}
            />
          }
        >
          {stages.map((stage) => (
            <section
              key={stage.id}
              className={styles.stage}
              aria-label={tr("Group Stage")}
            >
              <h2>{tr("Group Stage")}</h2>
              <StaffReadOnlyContext
                key={`${stage.id}:${stage.version}`}
                value={!competition.canManage}
              >
                <StageGroups
                  slug={edition}
                  stage={stage}
                  data={{ teams: groupTeams }}
                  scheduling={{
                    rounds: competition.rounds
                      .filter((round) => round.stageId === stage.id)
                      .map(({ id, name }) => ({ id, name })),
                    timeZone: competition.timeZone,
                  }}
                />
              </StaffReadOnlyContext>
            </section>
          ))}
          {!stages.length && (
            <p className="muted">{tr("No Group Stage configured yet.")}</p>
          )}
        </TeamManagementWorkspace>
      </>
    );
  });
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
