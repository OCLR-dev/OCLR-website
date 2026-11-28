"use client";

import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { publishedTeams } from "@/lib/team-reads";
import Link from "./pending-link";
import { PlayerCard } from "./player-card";
import { TeamAvatar } from "./team-avatar";

type PublishedTeam = Awaited<ReturnType<typeof publishedTeams>>[number];
type PublishedTiers = Partial<Record<number, number>>;

function TeamSection({
  team,
  tiers,
  slug,
  groupName,
  position,
}: {
  team: PublishedTeam;
  tiers: PublishedTiers;
  slug: string;
  groupName?: string;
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
        {groupName && <span className="team-directory-group">{groupName}</span>}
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
  groups,
  slug,
}: {
  teams: PublishedTeam[];
  tiers: PublishedTiers;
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
  const groupByTeam = new Map(
    groups.flatMap((option) =>
      option.teamIds.map((id) => [id, option] as const),
    ),
  );
  const options = [
    { key: "", name: tr("All teams"), count: teams.length },
    ...groups.map((option) => ({
      key: option.key,
      name: option.name,
      count: option.teamIds.length,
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
      <div className="team-browse-toolbar">
        {groups.length > 0 && (
          <fieldset className="team-group-filter">
            <legend>{tr("Team groups")}</legend>
            <div className="team-group-buttons">
              {options.map(({ key, name, count }) => (
                <button
                  key={key}
                  type="button"
                  className="secondary"
                  aria-pressed={selectedGroup === key}
                  onClick={() => setGroup(key)}
                >
                  {name}
                  <span aria-hidden="true">{count}</span>
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <label className="field">
          <span>{tr("Search teams")}</span>
          <input
            type="search"
            placeholder={tr("Team, captain or published player")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      <p className="muted small" role="status">
        {filtered.length} / {teams.length} {tr(" teams")}
      </p>
      <div className="public-team-workspace stack">
        {filtered.map(({ team, position }) => (
          <TeamSection
            key={team.id}
            team={team}
            tiers={tiers}
            position={position}
            slug={slug}
            groupName={groupByTeam.get(team.id)?.name}
          />
        ))}
        {!filtered.length && (
          <p className="notice">{tr("No teams match this search.")}</p>
        )}
      </div>
    </>
  );
}
