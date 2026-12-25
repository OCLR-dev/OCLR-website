"use client";

import { Fragment, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { ExplicitReadData } from "@/lib/explicit-read-contracts";
import { DiscordIcon } from "./discord-icon";
import { TeamAvatar } from "./team-avatar";
import { Avatar } from "./avatar";
import { TeamEditor } from "./team-editor";
import { TeamCoachManager } from "./team-coach-manager";
import { ConfirmMutation } from "./confirm-mutation";
import styles from "./team-workspace.module.css";

type Teams = ExplicitReadData<"staffTeams">;
type Group = { id: string; name: string; tone: number; teamIds: string[] };

function captainName(team: Teams["teams"][number]) {
  return (
    team.members.find((member) => member.osuId === team.captainId)?.username ??
    String(team.captainId)
  );
}

export function TeamDirectory({
  data,
  edition,
  groups,
  discordBindings,
}: {
  data: Teams;
  edition: string;
  groups: Group[];
  discordBindings?: Record<string, string> | null;
}) {
  const tr = useAppTranslations();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [compact, setCompact] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const byTeam = new Map<string, Group[]>();
  for (const group of groups) {
    for (const id of group.teamIds) {
      byTeam.set(id, [...(byTeam.get(id) ?? []), group]);
    }
  }
  const unassigned = data.teams.filter((team) => !byTeam.has(team.id)).length;
  const published = data.teams.filter((team) => team.identityPublished).length;
  const search = query.trim().toLocaleLowerCase();
  const activeFilter =
    filter === "unassigned" || groups.some((group) => group.id === filter)
      ? filter
      : "all";
  const filtered = data.teams.filter((team) => {
    const assigned = byTeam.get(team.id) ?? [];
    const matchesGroup =
      activeFilter === "all" ||
      (activeFilter === "unassigned"
        ? !assigned.length
        : assigned.some((group) => group.id === activeFilter));
    return (
      matchesGroup &&
      [team.name, captainName(team), String(team.captainId)].some((value) =>
        value.toLocaleLowerCase().includes(search),
      )
    );
  });
  const filters = [
    {
      id: "all",
      name: tr("All teams"),
      count: data.teams.length,
      tone: undefined,
    },
    ...groups.map((group) => ({
      ...group,
      count: data.teams.filter((team) => group.teamIds.includes(team.id))
        .length,
    })),
    ...(groups.length
      ? [
          {
            id: "unassigned",
            name: tr("Unassigned teams"),
            count: unassigned,
            tone: undefined,
          },
        ]
      : []),
  ];
  return (
    <section className={styles.directory} data-compact={compact}>
      <div className={styles.commandBar}>
        <div className={styles.commandLeft}>
          <input
            type="search"
            className={styles.searchInput}
            aria-label={tr("Search teams or captains")}
            placeholder={tr("Search teams or captains")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {groups.length > 0 && (
            <div
              className={styles.filters}
              role="group"
              aria-label={tr("Team groups")}
            >
              {filters.map((group) => (
                <button
                  key={group.id}
                  type="button"
                  aria-pressed={activeFilter === group.id}
                  data-group-tone={group.tone}
                  onClick={() => setFilter(group.id)}
                >
                  {group.tone !== undefined && (
                    <i className="group-swatch" aria-hidden="true" />
                  )}
                  {group.name}
                  <b>{group.count}</b>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={`secondary ${styles.compactBtn}`}
            aria-pressed={compact}
            onClick={() => setCompact(!compact)}
          >
            {tr("Compact view")}
          </button>
          {published < data.teams.length && (
            <ConfirmMutation
              className={styles.primaryBtn}
              loadingFeedback="button"
              label={tr("Publish all team identities")}
              confirmLabel={tr("Publish all team identities")}
              title={tr("Publish all team identities?")}
              description={tr(
                "Each team’s captain must already be public. Rosters require separate approval.",
              )}
              url={`/api/admin/tournaments/${edition}/teams`}
              payload={{
                command: { action: "publish_all_identities" },
                expectedVersion: data.version,
                confirmed: true,
              }}
            >
              <dl className="detail-list">
                <div>
                  <dt>{tr("Unpublished teams")}</dt>
                  <dd>
                    {tr("{count} teams", {
                      count: data.teams.length - published,
                    })}
                  </dd>
                </div>
              </dl>
            </ConfirmMutation>
          )}
        </div>
      </div>
      <table
        role="table"
        aria-label={tr("Team management")}
        className={styles.table}
      >
        <thead role="rowgroup">
          <tr role="row">
            {[
              tr("Team"),
              tr("Group"),
              tr("Captain"),
              tr("Roster"),
              tr("Actions"),
            ].map((label) => (
              <th role="columnheader" scope="col" key={label}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {filtered.map((t) => {
            const captain = captainName(t);
            const discordUid = discordBindings?.[t.captainId];
            const isOpen = expanded === t.id;
            const assigned = byTeam.get(t.id) ?? [];
            const ratio =
              t.capacity && t.capacity > 0
                ? Math.min(100, Math.round((t.members.length / t.capacity) * 100))
                : 100;
            const partial = Boolean(t.capacity && t.members.length < t.capacity);
            return (
              <Fragment key={t.id}>
                <tr
                  role="row"
                  className={styles.teamRow}
                  data-expanded={isOpen || undefined}
                >
                  <td role="cell" className={styles.identity}>
                    <div>
                      <TeamAvatar team={t} />
                      <div className={styles.identityMeta}>
                        <strong>{t.name}</strong>
                        <span
                          className={styles.pill}
                          data-tone={t.identityPublished ? "ok" : "warn"}
                        >
                          {t.identityPublished
                            ? tr("Published")
                            : tr("Unpublished")}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td role="cell" className={styles.groupCell}>
                    {assigned.length ? (
                      assigned.map((group) => (
                        <span
                          key={group.id}
                          className="team-directory-group"
                          data-group-tone={group.tone}
                        >
                          {group.name}
                        </span>
                      ))
                    ) : (
                      <span className="muted">{tr("Unassigned")}</span>
                    )}
                  </td>
                  <td role="cell" className={styles.person}>
                    <div className={styles.captainLinks}>
                      <a href={`https://osu.ppy.sh/users/${t.captainId}`}>
                        <Avatar osuId={t.captainId} username={captain} />
                        <span>{captain}</span>
                      </a>
                      {discordUid && (
                        <a
                          className={styles.discordLink}
                          href={`https://discord.com/users/${discordUid}`}
                          aria-label={`Discord · ${captain}`}
                          title={`Discord · ${captain}`}
                          rel="noreferrer"
                        >
                          <DiscordIcon />
                        </a>
                      )}
                    </div>
                  </td>
                  <td role="cell" className={styles.roster}>
                    <div className={styles.rosterCell}>
                      <strong>
                        {t.members.length}
                        {t.capacity ? ` / ${t.capacity}` : ""}
                      </strong>
                      {t.capacity ? (
                        <span
                          className={styles.rosterBar}
                          data-partial={partial || undefined}
                          aria-hidden="true"
                        >
                          <i style={{ width: `${ratio}%` }} />
                        </span>
                      ) : null}
                      <span
                        className={styles.pill}
                        data-tone={t.rosterPublished ? "ok" : undefined}
                      >
                        {t.rosterPublished
                          ? tr("Published roster")
                          : t.finalizedAt
                            ? tr("finalized")
                            : tr("not finalized")}
                      </span>
                    </div>
                  </td>
                  <td role="cell" className={styles.rowActions}>
                    <div className={styles.actions}>
                      <TeamEditor
                        key={data.version}
                        slug={edition}
                        version={data.version}
                        team={t}
                        captainDiscordUid={
                          discordBindings ? (discordUid ?? "") : undefined
                        }
                      />
                      <button
                        type="button"
                        className={`secondary ${styles.compactBtn}`}
                        aria-expanded={isOpen}
                        aria-controls={`team-details-${t.id}`}
                        onClick={() => setExpanded(isOpen ? null : t.id)}
                      >
                        {tr("Details")}{" "}
                        <span aria-hidden="true">{isOpen ? "▴" : "▾"}</span>
                      </button>
                    </div>
                  </td>
                </tr>
                <tr
                  role="row"
                  hidden={!isOpen}
                  id={`team-details-${t.id}`}
                  className={styles.detailRow}
                >
                  <td role="cell" colSpan={5}>
                    <div className={styles.drawerGrid}>
                      <section className={styles.drawerCard}>
                        <div className={styles.drawerCardHead}>
                          <h3>
                            {tr("Members")} ({t.members.length})
                          </h3>
                          <span
                            className={styles.pill}
                            data-tone={t.rosterPublished ? "ok" : undefined}
                          >
                            {t.rosterPublished
                              ? tr("Published roster")
                              : t.finalizedAt
                                ? tr("finalized")
                                : tr("not finalized")}
                          </span>
                        </div>
                        <ul className={styles.members}>
                          {t.members.map((member) => {
                            const isCaptain = member.osuId === t.captainId;
                            return (
                              <li
                                key={member.osuId}
                                className={styles.memberChip}
                                data-captain={isCaptain || undefined}
                              >
                                <Avatar
                                  osuId={member.osuId}
                                  username={member.username}
                                />
                                <a
                                  href={`https://osu.ppy.sh/users/${member.osuId}`}
                                >
                                  <span>{member.username}</span>
                                  <small>
                                    {isCaptain
                                      ? tr("Captain")
                                      : `#${member.osuId}`}
                                  </small>
                                </a>
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                      {data.coachesEnabled !== false && (
                        <div className={styles.drawerCard}>
                          <TeamCoachManager
                            slug={edition}
                            version={data.version}
                            teamId={t.id}
                            coaches={t.coaches}
                          />
                        </div>
                      )}
                      <div className={styles.drawerFooter}>
                        <span className={styles.drawerFooterLabel}>
                          {tr("Actions")}
                        </span>
                        <div className={styles.actions}>
                          <ConfirmMutation
                            className={
                              t.identityPublished
                                ? styles.dangerBtn
                                : styles.primaryBtn
                            }
                            destructive={t.identityPublished}
                            loadingFeedback="button"
                            label={
                              t.identityPublished
                                ? tr("Hide team identity")
                                : tr("Publish team identity")
                            }
                            confirmLabel={
                              t.identityPublished
                                ? tr("Hide team identity")
                                : tr("Publish team identity")
                            }
                            title={
                              t.identityPublished
                                ? tr("Hide team identity?")
                                : tr("Publish team identity?")
                            }
                            description={tr(
                              "Only publish identities approved by the organizers. Rosters remain hidden until finalized and approved separately.",
                            )}
                            url={`/api/admin/tournaments/${edition}/teams`}
                            payload={{
                              command: {
                                action: "publish",
                                teamId: t.id,
                                identityPublished: !t.identityPublished,
                                rosterPublished: false,
                              },
                              expectedVersion: data.version,
                              confirmed: true,
                            }}
                          >
                            <dl className="detail-list">
                              <div>
                                <dt>{tr("Team")}</dt>
                                <dd>{t.name}</dd>
                              </div>
                              <div>
                                <dt>{tr("Captain")}</dt>
                                <dd>{captainName(t)}</dd>
                              </div>
                            </dl>
                          </ConfirmMutation>
                          {t.finalizedAt && t.identityPublished && (
                            <ConfirmMutation
                              className={
                                t.rosterPublished
                                  ? styles.dangerBtn
                                  : styles.primaryBtn
                              }
                              destructive={t.rosterPublished}
                              loadingFeedback="button"
                              label={
                                t.rosterPublished
                                  ? tr("Hide roster")
                                  : tr("Publish finalized roster")
                              }
                              confirmLabel={
                                t.rosterPublished
                                  ? tr("Hide roster")
                                  : tr("Publish finalized roster")
                              }
                              title={
                                t.rosterPublished
                                  ? tr("Hide roster?")
                                  : tr("Publish finalized roster?")
                              }
                              description={tr(
                                "This releases the finalized players’ and coaches’ osu! IDs and display names. Verify organizer approval.",
                              )}
                              url={`/api/admin/tournaments/${edition}/teams`}
                              payload={{
                                command: {
                                  action: "publish",
                                  teamId: t.id,
                                  identityPublished: true,
                                  rosterPublished: !t.rosterPublished,
                                },
                                expectedVersion: data.version,
                                confirmed: true,
                              }}
                            >
                              <dl className="detail-list">
                                <div>
                                  <dt>{tr("Team")}</dt>
                                  <dd>{t.name}</dd>
                                </div>
                                <div>
                                  <dt>{tr("Members")}</dt>
                                  <dd>
                                    {tr("{count} members", {
                                      count:
                                        t.members.length + t.coaches.length,
                                    })}
                                  </dd>
                                </div>
                              </dl>
                            </ConfirmMutation>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {!filtered.length && (
        <p className={styles.empty} role="status">
          {data.teams.length ? tr("No matching teams.") : tr("No teams yet")}
        </p>
      )}
    </section>
  );
}
