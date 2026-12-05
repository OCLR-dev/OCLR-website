"use client";

import { Fragment, useState, type CSSProperties } from "react";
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

type SortColumn = "name" | "rank" | "otr" | "sip" | "etx";

function activeSortColumn(sort: string): SortColumn | null {
  if (sort === "name-asc" || sort === "name-desc") return "name";
  if (sort === "rank-asc" || sort === "rank-desc") return "rank";
  if (sort === "otr-asc" || sort === "otr-desc") return "otr";
  if (sort === "sip-asc" || sort === "sip-desc") return "sip";
  if (sort === "etx-asc" || sort === "etx-desc") return "etx";
  return null;
}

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
  const sortedCol = activeSortColumn(directory.state.sort);
  const sortAscending = directory.state.sort.endsWith("-asc");

  function toggleSort(column: SortColumn) {
    if (column === "name") {
      directory.update({
        sort: directory.state.sort === "name-asc" ? "name-desc" : "name-asc",
      });
      return;
    }
    if (column === "rank") {
      directory.update({
        sort: directory.state.sort === "rank-asc" ? "rank-desc" : "rank-asc",
      });
      return;
    }
    const desc = `${column}-desc`;
    const asc = `${column}-asc`;
    directory.update({
      sort: directory.state.sort === desc ? asc : desc,
    });
  }

  function sortHeader(
    column: SortColumn,
    label: string,
    numeric: boolean,
    enabled: boolean,
  ) {
    const isSorted = sortedCol === column;
    const ariaSort = isSorted
      ? sortAscending
        ? "ascending"
        : "descending"
      : "none";
    if (!enabled) {
      return <th scope="col">{label}</th>;
    }
    return (
      <th
        scope="col"
        aria-sort={ariaSort}
        data-sorted={isSorted ? "true" : undefined}
      >
        <button
          type="button"
          className={`${styles.sortButton}${numeric ? ` ${styles.sortButtonNumeric}` : ""}`}
          onClick={() => toggleSort(column)}
        >
          <span>{label}</span>
          <span className={styles.sortIndicator} aria-hidden="true">
            {isSorted ? (sortAscending ? "↑" : "↓") : "⇅"}
          </span>
        </button>
      </th>
    );
  }

  const globalRankLabel = tr("Global rank");
  const sipLabel = tr("SIP");
  const etxLabel = tr("ETX");
  const tableLabelVars = {
    "--col-label-1": JSON.stringify(globalRankLabel),
    "--col-label-2": JSON.stringify("PP"),
    "--col-label-3": JSON.stringify("o!TR"),
    "--col-label-4": JSON.stringify(sipLabel),
    "--col-label-5": JSON.stringify(etxLabel),
  } as CSSProperties;

  return (
    <div className={listOnly ? styles.directory : "stack"}>
      <PlayerDirectoryTools
        directory={directory}
        grouping={!listOnly && directory.options.teams.length > 0}
        hideStatus={listOnly}
      />
      {listOnly ? (
        rows.length > 0 && (
          <section className={styles.tableCard} aria-label={tr("Players")}>
            <div className={styles.metaStrip}>
              <div className={styles.metaLeft}>
                <span className={styles.sourcePill}>
                  <span className={styles.sourceDot} aria-hidden="true" />
                  {tr("SAVED SNAPSHOT")}
                </span>
                <p
                  className={styles.count}
                  role="status"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  {`${rows.length} / ${directory.total} ${tr("Players")}`}
                </p>
              </div>
              <span className={styles.sortHint}>
                {tr("Click a column header to sort")}
              </span>
            </div>
            <div
              className={styles.tableScroll}
              role="region"
              aria-label={tr("Players")}
              tabIndex={0}
            >
              <table
                className={styles.table}
                data-sort-col={sortedCol ?? undefined}
                style={tableLabelVars}
              >
                <colgroup>
                  <col className={styles.colPlayer} />
                  <col className={styles.colRank} />
                  <col className={styles.colPp} />
                  <col className={styles.colOtr} />
                  <col className={styles.colSip} />
                  <col className={styles.colEtx} />
                </colgroup>
                <thead>
                  <tr>
                    {sortHeader("name", tr("Player"), false, true)}
                    {sortHeader(
                      "rank",
                      globalRankLabel,
                      true,
                      directory.options.rank || sortedCol === "rank",
                    )}
                    <th scope="col">PP</th>
                    {sortHeader(
                      "otr",
                      "o!TR",
                      true,
                      directory.options.otr || sortedCol === "otr",
                    )}
                    {sortHeader(
                      "sip",
                      sipLabel,
                      true,
                      directory.options.sip || sortedCol === "sip",
                    )}
                    {sortHeader(
                      "etx",
                      etxLabel,
                      true,
                      directory.options.etx || sortedCol === "etx",
                    )}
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
                          <span className={styles.identityText}>
                            <span className={styles.identityNameRow}>
                              <span className={styles.identityName}>
                                {player.name}
                              </span>
                              <span
                                className={styles.profileArrow}
                                aria-hidden="true"
                              >
                                ↗
                              </span>
                            </span>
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
            {rows.length > visible.length && (
              <div className={styles.tableFooter}>
                <span className={styles.footerProgress}>
                  {tr("Showing {shown} of {total}", {
                    shown: visible.length,
                    total: rows.length,
                  })}
                </span>
                <button
                  type="button"
                  className={`secondary ${styles.loadMore}`}
                  onClick={() => setLimit((current) => current + PAGE_SIZE)}
                >
                  {tr("Show more players")}
                </button>
              </div>
            )}
          </section>
        )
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
      {!listOnly && rows.length > visible.length && (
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
