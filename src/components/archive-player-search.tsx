"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { useAppTranslations } from "@/i18n/shared";
import type { DirectoryPlayer } from "@/lib/player-directory";
import {
  PlayerDirectoryTools,
  usePlayerDirectory,
} from "./player-directory-tools";
import { PlayerCard } from "./player-card";
import { Avatar } from "./avatar";
import styles from "./archive-player-search.module.css";

const PAGE_SIZE = 40;

export type ArchiveDirectoryPlayer = DirectoryPlayer & {
  roleLabel?: string;
  roleCode?: string;
  profileHref: string;
  teamName?: string;
  teamHref?: string;
};

export function ArchivePlayerSearch({
  players,
  teamOrder,
  listOnly = false,
}: {
  players: ArchiveDirectoryPlayer[];
  teamOrder?: string[];
  listOnly?: boolean;
}) {
  const tr = useAppTranslations();
  const directory = usePlayerDirectory(players, {
    teamOrder,
    grouping: !listOnly,
    teamFilters: !listOnly,
  });
  const [limit, setLimit] = useState(PAGE_SIZE);
  const filterKey = JSON.stringify(directory.state);
  const [windowFilter, setWindowFilter] = useState(filterKey);
  // Adjust during render, as React recommends for a reset caused by new props.
  if (windowFilter !== filterKey) {
    setWindowFilter(filterKey);
    setLimit(PAGE_SIZE);
  }
  const rows =
    listOnly && directory.state.sort === "default"
      ? directory.rows.toSorted(
          (a, b) =>
            a.name.localeCompare(b.name, "en", { sensitivity: "base" }) ||
            a.id - b.id,
        )
      : directory.rows;
  const visible = rows.slice(0, limit);
  return (
    <div className="stack">
      <PlayerDirectoryTools
        directory={directory}
        grouping={!listOnly && directory.options.teams.length > 0}
      />
      {listOnly ? (
        <>
          <p className={styles.source}>
            {tr("SAVED SNAPSHOT")}
          </p>
          <div
            className={styles.tableScroll}
            role="region"
            aria-label={tr("Players")}
            tabIndex={0}
          >
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">{tr("Player")}</th>
                  <th scope="col">{tr("Global rank")}</th>
                  <th scope="col">PP</th>
                  <th scope="col">o!TR</th>
                  <th scope="col">{tr("SIP")}</th>
                  <th scope="col">{tr("ETX")}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((player) => (
                  <tr key={player.id}>
                    <th scope="row">
                      <Link
                        prefetch={false}
                        href={player.profileHref}
                        className={styles.identity}
                      >
                        <Avatar osuId={player.id} username={player.name} />
                        <span>
                          {player.name}
                          <small>{player.id}</small>
                        </span>
                      </Link>
                    </th>
                    <td>
                      {player.rank == null
                        ? "—"
                        : `#${player.rank.toLocaleString(tr.locale)}`}
                    </td>
                    {[player.pp, player.otr, player.sip, player.etx].map(
                      (value, index) => (
                        <td key={index}>
                          {value?.toLocaleString(tr.locale, {
                            maximumFractionDigits: 2,
                          }) ?? "—"}
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <ul className="archive-player-grid">
          {visible.map((player, index) => (
            <Fragment key={player.id}>
              {directory.state.group === "team" &&
                (index === 0 ||
                  rows[index - 1].teams[0]?.id !== player.teams[0]?.id) && (
                  <li className="directory-team-heading">
                    <h2>{player.teams[0]?.name ?? tr("Players")}</h2>
                  </li>
                )}
              <PlayerCard
                osuId={player.id}
                username={player.name}
                profileHref={player.profileHref}
                roleCode={player.roleCode}
                roleLabel={player.roleLabel}
                team={
                  player.teamName ? (
                    player.teamHref ? (
                      <Link href={player.teamHref}>{player.teamName}</Link>
                    ) : (
                      player.teamName
                    )
                  ) : undefined
                }
              />
            </Fragment>
          ))}
        </ul>
      )}
      {rows.length > visible.length && (
        <div className="event-player-more">
          <button
            type="button"
            onClick={() => setLimit((current) => current + PAGE_SIZE)}
          >
            {tr("Show more players")}
          </button>
        </div>
      )}
    </div>
  );
}
