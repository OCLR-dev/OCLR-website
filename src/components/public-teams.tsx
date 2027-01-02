"use client";

import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { GROUP_TONE_COUNT } from "@/lib/group-tone";
import type { publishedTeams } from "@/lib/team-reads";
import type { TeamRosterProfiles } from "@/lib/team-roster-profiles";
import Link from "./pending-link";
import { PlayerCard } from "./player-card";
import { TeamAvatar } from "./team-avatar";
import teamToolbarStyles from "./public-teams.module.css";

type PublishedTeam = Awaited<ReturnType<typeof publishedTeams>>[number];
type PublishedTiers = Partial<Record<number, number>>;

function TeamSection({
  team,
  tiers,
  profiles,
  slug,
  groupName,
  groupTone,
  position,
}: {
  team: PublishedTeam;
  tiers: PublishedTiers;
  profiles: TeamRosterProfiles;
  slug: string;
  groupName?: string;
  groupTone?: number;
  position: number;
}) {
  const tr = useAppTranslations();
  const captain = { osuId: team.captainId, username: team.captainName };
  const members = team.members ?? [];
  const coaches = team.members ? team.coaches : [];
  const coachIds = new Set(coaches.map((coach) => coach.osuId));
  const players = new Map(
    [captain, ...members, ...coaches].map((person) => [person.osuId, person]),
  );

  return (
    <section className="archive-team-section">
      <h2 className="team-directory-heading">
        <span className="muted">#{position}</span>
        {team.avatarKey && <TeamAvatar team={team} />}
        <Link href={`/tournaments/${slug}/teams/${team.id}`}>{team.name}</Link>
        {groupName && (
          <span className="team-directory-group" data-group-tone={groupTone}>
            {groupTone !== undefined && (
              <span className="group-swatch" aria-hidden="true" />
            )}
            {groupName}
          </span>
        )}
      </h2>
      <ul className="archive-player-grid">
        {Array.from(players.values(), (person) => {
          const isCaptain = person.osuId === team.captainId;
          const isCoach = coachIds.has(person.osuId);
          return (
            <PlayerCard
              key={person.osuId}
              osuId={person.osuId}
              username={person.username}
              profileHref={`/players/${person.osuId}?edition=${slug}`}
              roleCode={isCaptain ? "captain" : isCoach ? "coach" : "player"}
              draftTier={isCaptain ? 0 : tiers[person.osuId]}
              badgesAboveName
              profile={profiles[person.osuId]}
              roleLabel={isCoach ? tr("Coach") : undefined}
            />
          );
        })}
        {team.members === null && (
          <li className="team-roster-pending">
            <span className="team-roster-pending-icon" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="5" y="10" width="14" height="11" rx="2" />
                <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2" />
              </svg>
            </span>
            <div>
              <strong>{tr("Roster awaiting publication")}</strong>
              <p className="muted small">
                {tr(
                  "Roster details remain private until finalized and approved for release.",
                )}
              </p>
            </div>
          </li>
        )}
      </ul>
    </section>
  );
}

export function PublicTeams({
  teams,
  tiers,
  profiles = {},
  groups,
  slug,
}: {
  teams: PublishedTeam[];
  tiers: PublishedTiers;
  profiles?: TeamRosterProfiles;
  groups: { key: string; name: string; teamIds: string[] }[];
  slug: string;
}) {
  const tr = useAppTranslations();

  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const term = search.trim().toLocaleLowerCase();
  const selectedGroup = groups.some((option) => option.key === group)
    ? group
    : "";
  const showGroupTones = groups.length >= 2;
  const groupByTeam = new Map(
    groups.flatMap((option, index) => {
      const tone = showGroupTones ? index % GROUP_TONE_COUNT : undefined;
      return option.teamIds.map((id) => [id, { ...option, tone }] as const);
    }),
  );
  const options = [
    { key: "", name: tr("All teams"), count: teams.length, tone: undefined },
    ...groups.map((option, index) => ({
      key: option.key,
      name: option.name,
      count: option.teamIds.length,
      tone: showGroupTones ? index % GROUP_TONE_COUNT : undefined,
    })),
  ];
  const filtered = teams
    .map((team, index) => ({ team, position: index + 1 }))
    .filter(
      ({ team: t }) =>
        (!selectedGroup || groupByTeam.get(t.id)?.key === selectedGroup) &&
        (!term ||
          [
            t.name,
            t.captainName,
            t.captainId,
            ...(t.members ? t.coaches : []).flatMap((c) => [
              c.username,
              c.osuId,
            ]),
            ...(t.members ?? []).flatMap((m) => [m.username, m.osuId]),
          ]
            .join(" ")
            .toLocaleLowerCase()
            .includes(term)),
    );
  return (
    <>
      <div className={`team-browse-toolbar ${teamToolbarStyles.toolbar}`}>
        {groups.length > 0 && (
          <fieldset
            className={`team-group-filter ${teamToolbarStyles.groupFilter}`}
          >
            <legend className={teamToolbarStyles.groupLegend}>
              {tr("Team groups")}
            </legend>
            <div
              className={`team-group-buttons ${teamToolbarStyles.groupButtons}`}
            >
              {options.map(({ key, name, count, tone }) => (
                <button
                  key={key}
                  type="button"
                  className="secondary"
                  data-group-tone={tone}
                  aria-pressed={selectedGroup === key}
                  onClick={() => setGroup(key)}
                >
                  {tone !== undefined && (
                    <span className="group-swatch" aria-hidden="true" />
                  )}
                  {name}
                  <span className="team-group-count" aria-hidden="true">
                    {count}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <label className={`field ${teamToolbarStyles.searchField}`}>
          <span className="sr-only">{tr("Search teams")}</span>
          <input
            type="search"
            placeholder={tr("Team, captain or published player")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      <p className="sr-only" role="status">
        {selectedGroup || term
          ? `${filtered.length} / ${teams.length}${tr(" teams")}`
          : null}
      </p>
      <div className={`public-team-workspace stack ${teamToolbarStyles.workspace}`}>
        {filtered.map(({ team, position }) => {
          const teamGroup = groupByTeam.get(team.id);
          return (
            <TeamSection
              key={team.id}
              team={team}
              tiers={tiers}
              profiles={profiles}
              position={position}
              slug={slug}
              groupName={teamGroup?.name}
              groupTone={teamGroup?.tone}
            />
          );
        })}
        {!filtered.length && (
          <p className="notice">{tr("No teams match this search.")}</p>
        )}
      </div>
    </>
  );
}
