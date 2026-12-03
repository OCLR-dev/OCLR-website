"use client";
import { useAppTranslations } from "@/i18n/shared";
import { useSlideOverMotion } from "./use-slide-over-motion";
import type { EventPlayer } from "@/lib/event-preview";
import {
  directoryPlayersCsv,
  type DirectoryPlayer,
} from "@/lib/player-directory";
import Link from "./pending-link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  PlayerDirectoryTools,
  usePlayerDirectory,
} from "./player-directory-tools";
import { Avatar } from "./avatar";
import {
  PlayerMessageBoard,
  PlayerMessageObserver,
  type SignedMessage,
} from "./player-message-board";
import { EmojiReactions, PlayerReactions } from "./player-reactions";
import type { PlayerReactionSummary } from "@/lib/player-reaction-write-contract";
import styles from "./event-players.module.css";

const PAGE_SIZE = 40;

type MessagePreviewEntry = {
  loaded: boolean;
  rows: SignedMessage[];
};

export function EventPlayers({
  players,
  edition,
  remote = false,
  preview = false,
  signedIn = false,
  viewerId,
  otrRatings,
  showImportedRatings = false,
  reactionDirectory,
}: {
  remote?: boolean;
  players: (EventPlayer &
    Partial<
      Pick<DirectoryPlayer, "aliases" | "teams" | "roles" | "sip" | "etx">
    > & {
      etxProvisional?: boolean;
      etxOutdated?: boolean;
    })[];
  edition: string;
  preview?: boolean;
  signedIn?: boolean;
  viewerId?: number;
  otrRatings?: Promise<Record<number, number>>;
  showImportedRatings?: boolean;
  reactionDirectory?: Record<number, PlayerReactionSummary>;
}) {
  const tr = useAppTranslations();
  const drawerHeadingId = useId();
  const drawerId = `${drawerHeadingId}-drawer`;
  const [playerReactions, setPlayerReactions] = useState({
    source: reactionDirectory,
    saved: reactionDirectory,
  });
  if (playerReactions.source !== reactionDirectory) {
    setPlayerReactions({ source: reactionDirectory, saved: reactionDirectory });
  }
  const [ratingSnapshot, setRatingSnapshot] = useState<{
    source: typeof otrRatings;
    values: Record<number, number>;
  }>();
  const ratingValues =
    ratingSnapshot?.source === otrRatings ? ratingSnapshot?.values : undefined;
  const otrLoading = Boolean(otrRatings && !ratingValues);
  useEffect(() => {
    if (!otrRatings) return;
    let active = true;
    void otrRatings.then(
      (values) => {
        if (active) setRatingSnapshot({ source: otrRatings, values });
      },
      () => {
        if (active) setRatingSnapshot({ source: otrRatings, values: {} });
      },
    );
    return () => {
      active = false;
    };
  }, [otrRatings]);

  const [messageCache, setMessageCache] = useState<
    Record<number, MessagePreviewEntry>
  >({});
  const [drawerPlayerId, setDrawerPlayerId] = useState<number | null>(null);
  const drawerReturnFocusRef = useRef<HTMLElement | null>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);

  const handleMessagesLoaded = useCallback(
    (playerId: number, rows: SignedMessage[]) => {
      setMessageCache((current) => {
        const existing = current[playerId];
        if (existing?.loaded && existing.rows === rows) return current;
        return { ...current, [playerId]: { loaded: true, rows } };
      });
    },
    [],
  );

  const directoryPlayers = players.map((p) => ({
    ...p,
    otr: ratingValues?.[p.id],
    teams: p.teams ?? (p.team ? [{ id: p.team, name: p.team }] : []),
    roles: p.roles ?? ["player", ...(p.captain ? ["captain"] : [])],
  }));
  const directory = usePlayerDirectory(directoryPlayers, {
    otrLoading,
    teamFilters: false,
  });
  const { rows, view, setView } = directory;
  // Keep the first paint bounded for large directories; filters reset the window.
  const pageSize = preview ? Number.MAX_SAFE_INTEGER : PAGE_SIZE;
  const [limit, setLimit] = useState(pageSize);
  const filterKey = JSON.stringify(directory.state);
  const [windowFilter, setWindowFilter] = useState(filterKey);
  // Adjust during render, as React recommends for a reset caused by new props.
  if (windowFilter !== filterKey) {
    setWindowFilter(filterKey);
    setLimit(pageSize);
  }
  const visible = rows.slice(0, limit);
  const hasMore = !preview && rows.length > visible.length;
  const more = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = more.current;
    if (!hasMore || !target || typeof IntersectionObserver === "undefined")
      return;
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!active || !entries.some((entry) => entry.isIntersecting)) return;
        active = false;
        observer.disconnect();
        setLimit((current) =>
          Math.max(current, Math.min(limit + PAGE_SIZE, rows.length)),
        );
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(target);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [filterKey, hasMore, limit, rows.length]);

  const drawerPlayer =
    drawerPlayerId !== null
      ? (directoryPlayers.find((p) => p.id === drawerPlayerId) ?? null)
      : null;

  const [expandedBioPlayerId, setExpandedBioPlayerId] = useState<number | null>(
    null,
  );

  const dismissDrawer = useCallback(() => {
    setDrawerPlayerId(null);
    requestAnimationFrame(() => {
      drawerReturnFocusRef.current?.focus({ preventScroll: true });
      drawerReturnFocusRef.current = null;
    });
  }, []);

  const openPlayerId = drawerPlayer?.id;
  const closeDrawer = useSlideOverMotion(
    drawerId,
    openPlayerId !== undefined,
    dismissDrawer,
  );

  function openDrawer(playerId: number, triggerEl: HTMLElement | null) {
    drawerReturnFocusRef.current = triggerEl;
    setExpandedBioPlayerId(null);
    setDrawerPlayerId(playerId);
  }

  useEffect(() => {
    if (openPlayerId === undefined) return;
    drawerCloseRef.current?.focus({ preventScroll: true });
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeDrawer();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [openPlayerId, closeDrawer]);

  function exportPlayers() {
    const file = new Blob([directoryPlayersCsv(directoryPlayers)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `oclr-${edition}-players.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    // Let the browser read the URL before releasing it.
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  function toggleSort(asc: string, desc: string, preferDesc = true) {
    const current = directory.state.sort;
    if (preferDesc) {
      directory.update({ sort: current === desc ? asc : desc });
    } else {
      directory.update({ sort: current === asc ? desc : asc });
    }
  }

  function getMessagePreview(p: (typeof directoryPlayers)[number]) {
    if (preview) {
      const list = p.messages ?? [];
      return {
        loaded: true,
        count: list.length,
        latest: list[0],
      };
    }
    const cached = messageCache[p.id];
    if (!cached) {
      return { loaded: false, count: 0, latest: undefined };
    }
    return {
      loaded: cached.loaded,
      count: cached.rows.length,
      latest: cached.rows[0],
    };
  }

  const hasRatings = Boolean(otrRatings || showImportedRatings);
  const hasProvisionalLegend =
    showImportedRatings && visible.some((p) => p.etxProvisional);
  const hasOutdatedLegend =
    showImportedRatings && visible.some((p) => p.etxOutdated);

  const etxNoteLabel = (p: (typeof directoryPlayers)[number]) =>
    [
      p.etxProvisional && tr("Provisional rating"),
      p.etxOutdated && tr("Outdated rating"),
    ]
      .filter(Boolean)
      .join(" · ");

  const renderEtxNote = (p: (typeof directoryPlayers)[number]) => {
    const label = etxNoteLabel(p);
    if (!label) return null;
    const mark = `${p.etxProvisional ? "*" : ""}${p.etxOutdated ? "†" : ""}`;
    return (
      <span
        className={styles.metricFlag}
        tabIndex={0}
        title={label}
        aria-label={label}
        data-tooltip={label}
      >
        <span aria-hidden="true">{mark}</span>
        <span className="sr-only"> ({label})</span>
      </span>
    );
  };

  const renderPpValue = (pp: number | null | undefined) => {
    if (pp === null || pp === undefined) return "—";
    const parts = new Intl.NumberFormat(tr.locale, {
      maximumFractionDigits: 2,
    }).formatToParts(pp);
    const decimalIndex = parts.findIndex((part) => part.type === "decimal");
    if (decimalIndex === -1) {
      return parts.map((part) => part.value).join("");
    }
    const whole = parts
      .slice(0, decimalIndex)
      .map((part) => part.value)
      .join("");
    const frac = parts
      .slice(decimalIndex)
      .map((part) => part.value)
      .join("");
    return (
      <>
        {whole}
        <span className={styles.ppDec}>{frac}</span>
      </>
    );
  };

  const renderReactions = (p: (typeof directoryPlayers)[number]) =>
    preview ? (
      <EmojiReactions
        storageKey={`oclr-reactions:${edition}:${p.id}`}
        name={p.name}
      />
    ) : (
      !remote && (
        <PlayerReactions
          key={`${edition}:${viewerId ?? "guest"}`}
          edition={edition}
          playerId={p.id}
          name={p.name}
          signedIn={signedIn}
          reactions={playerReactions.saved?.[p.id] ?? []}
          onChange={(reactions) =>
            setPlayerReactions((current) =>
              current.source === reactionDirectory
                ? {
                    ...current,
                    saved: {
                      ...current.saved,
                      [p.id]: reactions,
                    },
                  }
                : current,
            )
          }
        />
      )
    );

  return (
    <section className={`event-players ${styles.root}`}>
      <PlayerDirectoryTools
        directory={directory}
        actions={
          <>
            <div
              className={styles.viewSwitch}
              role="group"
              aria-label={tr("Display mode")}
            >
              <button
                type="button"
                className={`secondary ${styles.viewBtn} ${view === "cards" ? styles.viewBtnActive : ""}`}
                aria-pressed={view === "cards"}
                onClick={() => setView("cards")}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <rect x="3" y="3" width="7" height="7" rx="1.5" />
                  <rect x="14" y="3" width="7" height="7" rx="1.5" />
                  <rect x="3" y="14" width="7" height="7" rx="1.5" />
                  <rect x="14" y="14" width="7" height="7" rx="1.5" />
                </svg>
                {tr("Cards")}
              </button>
              <button
                type="button"
                className={`secondary ${styles.viewBtn} ${view === "list" ? styles.viewBtnActive : ""}`}
                aria-pressed={view === "list"}
                onClick={() => setView("list")}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
                </svg>
                {tr("List")}
              </button>
            </div>
            {showImportedRatings && (
              <button
                type="button"
                className={`secondary ${styles.exportBtn}`}
                disabled={otrLoading}
                onClick={exportPlayers}
              >
                {tr("Export CSV")}
              </button>
            )}
          </>
        }
      />

      {view === "cards" ? (
        <div className={`event-player-group ${styles.grid}`}>
          <h2 className="sr-only">{tr("Players")}</h2>
          {visible.map((p) => {
            const bioText = p.bio?.trim() ?? "";
            const isLongBio = bioText.length > 56 || bioText.includes("\n");
            const msgPreview = getMessagePreview(p);
            const subColCount =
              (otrRatings ? 1 : 0) + (showImportedRatings ? 2 : 0);
            return (
              <article className={`event-player-row ${styles.card}`} key={p.id}>
                <div className={styles.cardMain}>
                  <div className={`event-player-identity ${styles.cardHead}`}>
                    {preview ? (
                      <div className="event-player-monogram" aria-hidden="true">
                        {p.name.slice(0, 2)}
                      </div>
                    ) : (
                      <Avatar key={p.id} osuId={p.id} username={p.name} />
                    )}
                    <div className={styles.headInfo}>
                      <div className={styles.nameRow}>
                        <h3>
                          <button
                            type="button"
                            className={styles.playerNameBtn}
                            onClick={(event) =>
                              openDrawer(p.id, event.currentTarget)
                            }
                            title={p.name}
                          >
                            {p.name}
                          </button>
                        </h3>
                        {p.href && (
                          <Link
                            className={styles.profileIconLink}
                            href={p.href}
                            prefetch={false}
                            aria-label={tr("OCLR profile")}
                            title={tr("OCLR profile")}
                          >
                            <span aria-hidden="true">↗</span>
                          </Link>
                        )}
                      </div>
                      {p.fetchedAt && (
                        <time className="sr-only" dateTime={p.fetchedAt}>
                          {p.fetchedAt}
                        </time>
                      )}
                      <div className={`event-player-bio ${styles.bioWrap}`}>
                        <h4 className="sr-only">{tr("Self introduction")}</h4>
                        {bioText ? (
                          isLongBio ? (
                            <div className={styles.bioInteractive}>
                              <p
                                className={`${styles.bioClamped} ${styles.bioClickable}`}
                                onClick={(event) =>
                                  openDrawer(p.id, event.currentTarget)
                                }
                              >
                                {bioText}
                              </p>
                              <button
                                type="button"
                                className={`secondary ${styles.bioToggle}`}
                                aria-label={`${tr("Show more")} · ${p.name}`}
                                onClick={(event) =>
                                  openDrawer(p.id, event.currentTarget)
                                }
                              >
                                {tr("Show more")} ›
                              </button>
                            </div>
                          ) : (
                            <p className={styles.bioClamped}>{bioText}</p>
                          )
                        ) : (
                          <p className={styles.bioEmpty}>
                            {tr("No self introduction yet.")}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  <dl className={styles.heroMetrics}>
                    <div
                      className={`${styles.heroCell} ${!p.rank ? styles.metricCellMuted : ""}`}
                    >
                      <dt>{tr("Global rank")}</dt>
                      <dd>
                        {p.rank ? `#${p.rank.toLocaleString(tr.locale)}` : "—"}
                      </dd>
                    </div>
                    <div
                      className={`${styles.heroCell} ${p.pp === null || p.pp === undefined ? styles.metricCellMuted : ""}`}
                    >
                      <dt>{"PP"}</dt>
                      <dd>{renderPpValue(p.pp)}</dd>
                    </div>
                  </dl>

                  {hasRatings && (
                    <dl
                      className={styles.subMetrics}
                      data-sub-cols={String(subColCount)}
                    >
                      {otrRatings && (
                        <div
                          className={`${styles.subCell} ${p.otr ? "" : styles.metricCellMuted}`}
                        >
                          <dt>{"o!TR"}</dt>
                          <dd>
                            {p.otr?.toLocaleString(tr.locale, {
                              maximumFractionDigits: 2,
                            }) ?? (otrLoading ? "…" : "—")}
                          </dd>
                        </div>
                      )}
                      {showImportedRatings && (
                        <>
                          <div
                            className={`${styles.subCell} ${p.sip === undefined ? styles.metricCellMuted : ""}`}
                          >
                            <dt>{"SIP"}</dt>
                            <dd>
                              {p.sip?.toLocaleString(tr.locale, {
                                maximumFractionDigits: 2,
                              }) ?? "—"}
                            </dd>
                          </div>
                          <div
                            className={`${styles.subCell} ${p.etx !== undefined ? styles.metricCellEtx : styles.metricCellMuted}`}
                          >
                            <dt>{"ETX"}</dt>
                            <dd>
                              <span>
                                {p.etx?.toLocaleString(tr.locale, {
                                  maximumFractionDigits: 2,
                                }) ?? "—"}
                              </span>
                              {renderEtxNote(p)}
                            </dd>
                          </div>
                        </>
                      )}
                    </dl>
                  )}
                </div>

                <div className={styles.cardTray}>
                  <PlayerMessageObserver
                    edition={edition}
                    playerId={p.id}
                    enabled={!preview}
                    alreadyLoaded={Boolean(messageCache[p.id]?.loaded)}
                    onLoaded={handleMessagesLoaded}
                    className={`event-player-messages ${styles.msgPreviewWrap}`}
                  >
                    <h4 className="sr-only">{tr("Message board")}</h4>
                    <button
                      type="button"
                      className={`secondary event-message-scroll ${styles.trayCommentRow}`}
                      aria-label={`${tr("Message board")} · ${p.name}`}
                      onClick={(event) => openDrawer(p.id, event.currentTarget)}
                    >
                      {msgPreview.latest ? (
                        <>
                          <span className={styles.trayCommentAvatar}>
                            {preview ||
                            !("authorId" in msgPreview.latest) ||
                            typeof msgPreview.latest.authorId !== "number" ? (
                              <span
                                className={styles.trayAvatarMono}
                                aria-hidden="true"
                              >
                                {msgPreview.latest.author.slice(0, 2)}
                              </span>
                            ) : (
                              <Avatar
                                osuId={msgPreview.latest.authorId}
                                username={msgPreview.latest.author}
                              />
                            )}
                          </span>
                          <span className={styles.trayCommentPreview}>
                            <strong>{msgPreview.latest.author}</strong>{" "}
                            {msgPreview.latest.text}
                          </span>
                          <span className={styles.trayCommentCount}>
                            {msgPreview.count} ›
                          </span>
                        </>
                      ) : msgPreview.loaded ? (
                        <>
                          <span
                            className={`${styles.trayCommentAvatar} ${styles.trayCommentAvatarEmpty}`}
                            aria-hidden="true"
                          >
                            <svg
                              width="13"
                              height="13"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                            </svg>
                          </span>
                          <span className={styles.trayCommentEmpty}>
                            {tr("No comments yet.")}
                          </span>
                          <span className={styles.trayCommentCount}>0 ›</span>
                        </>
                      ) : (
                        <>
                          <span
                            className={`${styles.trayCommentAvatar} ${styles.trayCommentAvatarEmpty}`}
                            aria-hidden="true"
                          />
                          <span className={styles.trayCommentEmpty}>
                            {tr("Loading…")}
                          </span>
                        </>
                      )}
                    </button>
                  </PlayerMessageObserver>

                  {(!remote || preview) && (
                    <div className={styles.trayReactions}>
                      {renderReactions(p)}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className={`event-player-group ${styles.tableWrap}`}>
          <h2 className="sr-only">{tr("Players")}</h2>
          <table className={styles.rosterTable}>
            <thead>
              <tr>
                <th>
                  <button
                    type="button"
                    className={`secondary ${styles.sortHeaderBtn}`}
                    onClick={() => toggleSort("name-asc", "name-desc", false)}
                  >
                    {tr("Players")}
                    {directory.state.sort === "name-asc"
                      ? " ↑"
                      : directory.state.sort === "name-desc"
                        ? " ↓"
                        : ""}
                  </button>
                </th>
                <th className={styles.numCol}>
                  <button
                    type="button"
                    className={`secondary ${styles.sortHeaderBtn}`}
                    onClick={() => toggleSort("rank-asc", "rank-desc", false)}
                  >
                    {tr("Global rank")}
                    {directory.state.sort === "rank-asc"
                      ? " ↑"
                      : directory.state.sort === "rank-desc"
                        ? " ↓"
                        : ""}
                  </button>
                </th>
                <th className={styles.numCol}>PP</th>
                {otrRatings && (
                  <th className={styles.numCol}>
                    <button
                      type="button"
                      className={`secondary ${styles.sortHeaderBtn}`}
                      onClick={() => toggleSort("otr-asc", "otr-desc", true)}
                    >
                      o!TR
                      {directory.state.sort === "otr-desc"
                        ? " ↓"
                        : directory.state.sort === "otr-asc"
                          ? " ↑"
                          : ""}
                    </button>
                  </th>
                )}
                {showImportedRatings && (
                  <>
                    <th className={styles.numCol}>
                      <button
                        type="button"
                        className={`secondary ${styles.sortHeaderBtn}`}
                        onClick={() => toggleSort("sip-asc", "sip-desc", true)}
                      >
                        {"SIP"}
                        {directory.state.sort === "sip-desc"
                          ? " ↓"
                          : directory.state.sort === "sip-asc"
                            ? " ↑"
                            : ""}
                      </button>
                    </th>
                    <th className={styles.numCol}>
                      <button
                        type="button"
                        className={`secondary ${styles.sortHeaderBtn}`}
                        onClick={() => toggleSort("etx-asc", "etx-desc", true)}
                      >
                        {"ETX"}
                        {directory.state.sort === "etx-desc"
                          ? " ↓"
                          : directory.state.sort === "etx-asc"
                            ? " ↑"
                            : ""}
                      </button>
                    </th>
                  </>
                )}
                {!remote && <th>{tr("Reactions")}</th>}
                <th className={styles.numCol}>{tr("Message board")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((p) => {
                const bioText = p.bio?.trim() ?? "";
                const msgPreview = getMessagePreview(p);
                return (
                  <tr
                    className={`event-player-row ${styles.listRowClickable}`}
                    key={p.id}
                    onClick={(event) => {
                      const target = event.target as HTMLElement | null;
                      if (
                        target?.closest(
                          "a, button, input, select, textarea, [popover], .player-reactions",
                        )
                      )
                        return;
                      if (window.getSelection()?.toString()) return;
                      openDrawer(p.id, event.currentTarget);
                    }}
                  >
                    <td>
                      <div
                        className={`event-player-identity ${styles.listPlayerCell}`}
                      >
                        {preview ? (
                          <div
                            className={`event-player-monogram ${styles.listMonogram}`}
                            aria-hidden="true"
                          >
                            {p.name.slice(0, 2)}
                          </div>
                        ) : (
                          <Avatar key={p.id} osuId={p.id} username={p.name} />
                        )}
                        <div className={styles.listPlayerText}>
                          <h3>
                            {p.href ? (
                              <a href={`https://osu.ppy.sh/users/${p.id}`}>
                                {p.name}
                              </a>
                            ) : (
                              p.name
                            )}
                          </h3>
                          {bioText && (
                            <div
                              className={`event-player-bio ${styles.listBioSnippet}`}
                              title={bioText}
                            >
                              {bioText}
                            </div>
                          )}
                          {p.fetchedAt && (
                            <time className="sr-only" dateTime={p.fetchedAt}>
                              {p.fetchedAt}
                            </time>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className={`${styles.numCol} ${styles.listStatStrong}`}>
                      {p.rank ? `#${p.rank.toLocaleString(tr.locale)}` : "—"}
                    </td>
                    <td className={styles.numCol}>
                      {p.pp?.toLocaleString(tr.locale) ?? "—"}
                    </td>
                    {otrRatings && (
                      <td
                        className={`${styles.numCol} ${p.otr ? styles.listStatAccent : styles.listStatMuted}`}
                      >
                        {p.otr?.toLocaleString(tr.locale, {
                          maximumFractionDigits: 2,
                        }) ?? (otrLoading ? "…" : "—")}
                      </td>
                    )}
                    {showImportedRatings && (
                      <>
                        <td
                          className={`${styles.numCol} ${p.sip ? styles.listStatStrong : styles.listStatMuted}`}
                        >
                          {p.sip?.toLocaleString(tr.locale, {
                            maximumFractionDigits: 2,
                          }) ?? "—"}
                        </td>
                        <td
                          className={`${styles.numCol} ${p.etx ? styles.listStatStrong : styles.listStatMuted}`}
                        >
                          {p.etx?.toLocaleString(tr.locale, {
                            maximumFractionDigits: 2,
                          }) ?? "—"}
                          {renderEtxNote(p)}
                        </td>
                      </>
                    )}
                    {!remote && (
                      <td>
                        <div className={styles.reactionsWrap}>
                          {renderReactions(p)}
                        </div>
                      </td>
                    )}
                    <td className={styles.numCol}>
                      <div className={styles.listActions}>
                        <PlayerMessageObserver
                          edition={edition}
                          playerId={p.id}
                          enabled={!preview}
                          alreadyLoaded={Boolean(messageCache[p.id]?.loaded)}
                          onLoaded={handleMessagesLoaded}
                        >
                          <button
                            type="button"
                            className={`secondary ${styles.msgTrigger}`}
                            aria-label={`${tr("Message board")} · ${p.name}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              openDrawer(p.id, event.currentTarget);
                            }}
                          >
                            <svg
                              width="13"
                              height="13"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                            </svg>
                            {msgPreview.loaded && (
                              <span className={styles.msgCount}>
                                {msgPreview.count}
                              </span>
                            )}
                          </button>
                        </PlayerMessageObserver>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {(hasProvisionalLegend || hasOutdatedLegend) && (
        <p className={styles.ratingLegend}>
          {[
            hasProvisionalLegend && `* ${tr("Provisional rating")}`,
            hasOutdatedLegend && `† ${tr("Outdated rating")}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}

      {hasMore && (
        <div className="event-player-more" ref={more}>
          <button
            type="button"
            onClick={() =>
              setLimit((current) => Math.min(current + PAGE_SIZE, rows.length))
            }
          >
            {tr("Show more players")}
          </button>
        </div>
      )}

      {drawerPlayer &&
        (() => {
          const bioText = drawerPlayer.bio?.trim() ?? "";
          const isLongBio =
            bioText.length > 140 || bioText.split("\n").length > 4;
          const drawerBioExpanded = expandedBioPlayerId === drawerPlayer.id;
          const bioSlot = bioText ? (
            <div
              className={`${styles.drawerBio} ${isLongBio && !drawerBioExpanded ? styles.drawerBioClamped : ""}`}
            >
              <h3 className={styles.drawerBioHeading}>
                {tr("Self introduction")}
              </h3>
              <p>{bioText}</p>
              {isLongBio && (
                <button
                  type="button"
                  className={styles.drawerBioToggle}
                  aria-expanded={drawerBioExpanded}
                  onClick={() =>
                    setExpandedBioPlayerId((current) =>
                      current === drawerPlayer.id ? null : drawerPlayer.id,
                    )
                  }
                >
                  {drawerBioExpanded
                    ? `${tr("Show less")} ▴`
                    : `${tr("Show more")} ▾`}
                </button>
              )}
            </div>
          ) : null;
          return (
            <>
              <div
                className={styles.drawerBackdrop}
                onClick={closeDrawer}
                aria-hidden="true"
              />
              <aside
                id={drawerId}
                className={styles.drawer}
                role="dialog"
                aria-modal="true"
                aria-labelledby={drawerHeadingId}
              >
                <div className={styles.drawerHeader}>
                  <div className={styles.drawerTopRow}>
                    <div className={styles.drawerIdentity}>
                      {preview ? (
                        <div
                          className="event-player-monogram"
                          aria-hidden="true"
                        >
                          {drawerPlayer.name.slice(0, 2)}
                        </div>
                      ) : (
                        <Avatar
                          key={drawerPlayer.id}
                          osuId={drawerPlayer.id}
                          username={drawerPlayer.name}
                        />
                      )}
                      <div className={styles.drawerNameStack}>
                        <h2 id={drawerHeadingId} className={styles.drawerTitle}>
                          {drawerPlayer.href ? (
                            <a
                              href={`https://osu.ppy.sh/users/${drawerPlayer.id}`}
                            >
                              {drawerPlayer.name}
                            </a>
                          ) : (
                            drawerPlayer.name
                          )}
                        </h2>
                        <span className={styles.drawerId}>
                          {`ID ${drawerPlayer.id}`}
                        </span>
                      </div>
                    </div>
                    <div className={styles.drawerHeaderActions}>
                      {drawerPlayer.href && (
                        <Link
                          className={styles.profileBtn}
                          href={drawerPlayer.href}
                          prefetch={false}
                          aria-label={tr("OCLR profile")}
                        >
                          {tr("OCLR profile")} ↗
                        </Link>
                      )}
                      <button
                        ref={drawerCloseRef}
                        type="button"
                        className={`secondary ${styles.drawerClose}`}
                        onClick={closeDrawer}
                        aria-label={tr("Close")}
                      >
                        ×
                      </button>
                    </div>
                  </div>

                  <div className={styles.drawerStatsGrid}>
                    <div className={styles.drawerStatCell}>
                      <span className={styles.drawerStatKey}>
                        {tr("Global rank")}
                      </span>
                      <span
                        className={`${styles.drawerStatVal} ${!drawerPlayer.rank ? styles.drawerStatMuted : ""}`}
                      >
                        {drawerPlayer.rank
                          ? `#${drawerPlayer.rank.toLocaleString(tr.locale)}`
                          : "—"}
                      </span>
                    </div>
                    <div className={styles.drawerStatCell}>
                      <span className={styles.drawerStatKey}>PP</span>
                      <span
                        className={`${styles.drawerStatVal} ${drawerPlayer.pp == null ? styles.drawerStatMuted : ""}`}
                      >
                        {drawerPlayer.pp?.toLocaleString(tr.locale) ?? "—"}
                      </span>
                    </div>
                    {otrRatings && (
                      <div className={styles.drawerStatCell}>
                        <span className={styles.drawerStatKey}>o!TR</span>
                        <span
                          className={`${styles.drawerStatVal} ${drawerPlayer.otr == null ? styles.drawerStatMuted : ""}`}
                        >
                          {drawerPlayer.otr?.toLocaleString(tr.locale, {
                            maximumFractionDigits: 2,
                          }) ?? (otrLoading ? "…" : "—")}
                        </span>
                      </div>
                    )}
                    {showImportedRatings && (
                      <>
                        <div className={styles.drawerStatCell}>
                          <span className={styles.drawerStatKey}>{"SIP"}</span>
                          <span
                            className={`${styles.drawerStatVal} ${drawerPlayer.sip != null ? styles.drawerStatAccent : styles.drawerStatMuted}`}
                          >
                            {drawerPlayer.sip?.toLocaleString(tr.locale, {
                              maximumFractionDigits: 2,
                            }) ?? "—"}
                          </span>
                        </div>
                        <div className={styles.drawerStatCell}>
                          <span className={styles.drawerStatKey}>{"ETX"}</span>
                          <span
                            className={`${styles.drawerStatVal} ${drawerPlayer.etx == null ? styles.drawerStatMuted : ""}`}
                            title={etxNoteLabel(drawerPlayer) || undefined}
                          >
                            {drawerPlayer.etx?.toLocaleString(tr.locale, {
                              maximumFractionDigits: 2,
                            }) ?? "—"}
                            {etxNoteLabel(drawerPlayer)
                              ? ` (${etxNoteLabel(drawerPlayer)})`
                              : ""}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div className={`event-player-messages ${styles.drawerBody}`}>
                  {preview ? (
                    <div className="event-drawer-board">
                      <div className="event-drawer-scroll">
                        {bioSlot}
                        <div className="event-thread-head">
                          <div className="event-thread-title">
                            <h3>{tr("Message board")}</h3>
                            <span className="event-thread-count">
                              {drawerPlayer.messages?.length ?? 0}
                            </span>
                          </div>
                        </div>
                        <div className="event-message-list">
                          {drawerPlayer.messages?.length ? (
                            drawerPlayer.messages.map((m, i) => (
                              <article
                                key={i}
                                className="event-message-entry is-threaded"
                              >
                                <div
                                  className="event-player-monogram"
                                  aria-hidden="true"
                                >
                                  {m.author.slice(0, 2)}
                                </div>
                                <div className="event-message-content">
                                  <div className="event-message-meta">
                                    <strong>{m.author}</strong>
                                  </div>
                                  <p>{m.text}</p>
                                </div>
                              </article>
                            ))
                          ) : (
                            <div className="event-empty-board">
                              <p>{tr("No comments yet.")}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <PlayerMessageBoard
                      key={`${edition}:${drawerPlayer.id}`}
                      edition={edition}
                      playerId={drawerPlayer.id}
                      name={drawerPlayer.name}
                      signedIn={signedIn && !remote}
                      viewerId={remote ? undefined : viewerId}
                      showAll
                      pinnedComposer
                      headerSlot={bioSlot}
                      initialMessages={messageCache[drawerPlayer.id]?.rows}
                      onMessagesChange={(nextRows) =>
                        handleMessagesLoaded(drawerPlayer.id, nextRows)
                      }
                    />
                  )}
                </div>
              </aside>
            </>
          );
        })()}
    </section>
  );
}
