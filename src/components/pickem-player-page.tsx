import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getAppTranslations } from "@/i18n/server";
import { localBrowserUser } from "@/lib/auth/user";
import { remoteMode } from "@/lib/data-source";
import { formatDate } from "@/lib/editions";
import { formatGroupDisplayName } from "@/lib/group-tone";
import { pickemRead, PickemError } from "@/lib/pickem";
import { pickemPage } from "@/lib/pickem-model";
import { pickemStatusText } from "@/lib/pickem-labels";
import type { PickemStatus } from "@/lib/pickem-types";
import { publicMatchHref } from "@/lib/public-url-aliases";
import {
  LeaderboardAvatar,
  PickemLeaderboardTable,
} from "./pickem-leaderboard-table";
import { PickemMatchCard } from "./pickem-match-card";
import { PickemOfficialScore } from "./pickem-official-score";
import styles from "./pickem.module.css";

type View = "matches" | "mine" | "leaderboard";
type Query = Record<string, string | string[] | undefined>;

const pageSize = 25;

function displayPage<T>(rows: T[], requestedCursor: number) {
  const cursor =
    requestedCursor < rows.length
      ? requestedCursor
      : Math.floor(Math.max(0, rows.length - 1) / pageSize) * pageSize;
  return { ...pickemPage(rows, cursor, pageSize), cursor };
}

export async function PickemPlayerPage({
  slug,
  view,
  query,
}: {
  slug: string;
  view: View;
  query: Query;
}) {
  if (remoteMode() || !process.env.DATABASE_URL) notFound();
  const [user, tr] = await Promise.all([
    localBrowserUser(),
    getAppTranslations(),
  ]);
  const requested = z.uuid().safeParse(query.round);
  const data = await pickemRead(
    slug,
    user,
    requested.success ? requested.data : undefined,
    true,
  ).catch((error: unknown) => {
    if (error instanceof PickemError && error.status === 404) notFound();
    throw error;
  });
  const round = data.selectedRound;
  const matchHref = (id: string) =>
    publicMatchHref(slug, data.matchReferences.referenceFor(id));
  const base = `/tournaments/${slug}/pickem`;
  const path = view === "matches" ? base : `${base}/${view}`;
  const signIn = `/auth/osu?pickem_return=${encodeURIComponent(path)}`;
  const status = user && typeof query.status === "string" ? query.status : "";
  const scope = query.scope === "round" && round ? "round" : "season";
  const parsedCursor = z.coerce
    .number()
    .int()
    .nonnegative()
    .max(100000)
    .safeParse(query.cursor);
  const requestedCursor = parsedCursor.success ? parsedCursor.data : 0;
  const inRound = data.cards.filter(
    (card) => !round || card.roundId === round.id,
  );
  const openCards = inRound.filter((card) => card.status === "open");
  const pickedOpen = openCards.filter((card) => card.mine).length;
  const groups: { title: string; states: PickemStatus[] }[] = [
    { title: tr("Open for picks"), states: ["open"] },
    { title: tr("Picks closed"), states: ["closed", "pending"] },
    { title: tr("Scored and void"), states: ["settled", "void"] },
  ];
  const tabs = [
    { view: "matches", href: base, name: tr("Round matches") },
    { view: "mine", href: `${base}/mine`, name: tr("My predictions") },
    {
      view: "leaderboard",
      href: `${base}/leaderboard`,
      name: tr("Leaderboard"),
    },
  ];
  const filterLinks = [
    { value: "", label: tr("All") },
    { value: "open", label: tr("Open for picks") },
    { value: "closed", label: tr("Picks closed") },
    { value: "settled", label: tr("Scored") },
  ];
  const matchesStatus = (card: (typeof inRound)[number], value: string) =>
    !value ||
    card.status === value ||
    (value === "closed" && card.status === "pending") ||
    (value === "settled" && card.status === "void");
  const roundGroups = data.groups ?? [];
  const showGroups =
    roundGroups.length >= 2 && inRound.some((card) => Boolean(card.group));
  const requestedGroup = typeof query.group === "string" ? query.group : "";
  const activeGroup =
    showGroups && roundGroups.some((g) => g.key === requestedGroup)
      ? requestedGroup
      : "";
  const withQuery = (
    changes: Record<string, string | number | undefined>,
    url = path,
  ) => {
    const values = new URLSearchParams();
    const entries = {
      round: round?.id,
      status: status || undefined,
      group: view === "matches" && activeGroup ? activeGroup : undefined,
      scope: view === "leaderboard" ? scope : undefined,
      ...changes,
    };
    for (const [key, value] of Object.entries(entries)) {
      if (value !== undefined && value !== "") values.set(key, String(value));
    }
    return values.size ? `${url}?${values}` : url;
  };
  const board = scope === "round" ? data.leaderboard : data.seasonLeaderboard;
  const myPlace = board.findIndex((row) => row.mine);
  const myBoardRow = myPlace >= 0 ? board[myPlace] : null;
  const myRoundRow = data.leaderboard.find((row) => row.mine) ?? null;
  const roundSettledCount = inRound.filter(
    (card) => card.status === "settled",
  ).length;
  const seasonSettledCount = data.cards.filter(
    (card) => card.status === "settled",
  ).length;
  const boardSettledCount =
    scope === "round" ? roundSettledCount : seasonSettledCount;
  const boardPage = displayPage(board, requestedCursor);
  const history = displayPage(
    inRound.filter((card) => card.mine),
    requestedCursor,
  );
  const inGroup = activeGroup
    ? inRound.filter((card) => card.group?.key === activeGroup)
    : inRound;
  const statusFiltered = inRound.filter((card) => matchesStatus(card, status));
  const groupCounts = new Map<string, number>();
  if (showGroups) {
    for (const card of statusFiltered) {
      if (card.group) {
        groupCounts.set(
          card.group.key,
          (groupCounts.get(card.group.key) ?? 0) + 1,
        );
      }
    }
  }
  const visibleCards = displayPage(
    activeGroup
      ? inGroup.filter((card) => matchesStatus(card, status))
      : statusFiltered,
    requestedCursor,
  );
  const relevantPage =
    view === "leaderboard"
      ? boardPage
      : view === "mine"
        ? history
        : visibleCards;
  const showRoundContext =
    (view !== "leaderboard" || scope === "round") && data.rounds.length > 0;

  return (
    <div className={styles.page}>
      <header className={styles.headerBlock}>
        <div className={styles.heading}>
          <h1>{tr("Match predictions")}</h1>
          {view !== "leaderboard" &&
            showRoundContext &&
            data.rounds.length === 1 &&
            round && <span className={styles.roundBadge}>{round.name}</span>}
        </div>
        <div className={styles.tabsBar}>
          <nav className={styles.tabs} aria-label={tr("Match predictions")}>
            {tabs.map((tab) => (
              <Link
                key={tab.view}
                href={withQuery(
                  { status: undefined, group: undefined, scope: undefined },
                  tab.href,
                )}
                aria-current={tab.view === view ? "page" : undefined}
              >
                {tab.name}
              </Link>
            ))}
          </nav>
          {showRoundContext && data.rounds.length > 1 && (
            <nav className={styles.rounds} aria-label={tr("Rounds")}>
              {data.rounds.map((item) => (
                <Link
                  key={item.id}
                  href={withQuery({ round: item.id, group: undefined })}
                  aria-current={item.id === round?.id ? "page" : undefined}
                >
                  {item.name}
                </Link>
              ))}
            </nav>
          )}
        </div>
      </header>
      {!user && (
        <div className={styles.login}>
          <p>{tr("Sign in to make predictions and see the leaderboard.")}</p>
          <a className="button" href={signIn}>
            {tr("Sign in with osu!")}
          </a>
        </div>
      )}
      {view === "matches" && (
        <div className={styles.layout}>
          <section
            className={styles.mainColumn}
            aria-label={tr("Round matches")}
          >
            {(user || showGroups) && (
              <div className={styles.toolbar}>
                {showGroups && (
                  <nav
                    className={styles.groupFilters}
                    aria-label={tr("Groups")}
                  >
                    <Link
                      href={withQuery({ group: undefined })}
                      aria-current={activeGroup === "" ? "page" : undefined}
                    >
                      <span>{tr("All groups")}</span>
                      <span className={styles.pillCount}>
                        {statusFiltered.length}
                      </span>
                    </Link>
                    {roundGroups.map((group) => (
                      <Link
                        key={group.key}
                        href={withQuery({
                          group:
                            activeGroup === group.key ? undefined : group.key,
                        })}
                        data-group-tone={group.tone}
                        aria-current={
                          activeGroup === group.key ? "page" : undefined
                        }
                      >
                        <span className="group-swatch" aria-hidden="true" />
                        <span>
                          {formatGroupDisplayName(group.name, (name) =>
                            tr("Group {name}", { name }),
                          )}
                        </span>
                        <span className={styles.pillCount}>
                          {groupCounts.get(group.key) ?? 0}
                        </span>
                      </Link>
                    ))}
                  </nav>
                )}
                {user && (
                  <nav className={styles.filters} aria-label={tr("Status")}>
                    {filterLinks.map((filter) => {
                      const count = inGroup.filter((card) =>
                        matchesStatus(card, filter.value),
                      ).length;
                      return (
                        <Link
                          key={filter.value}
                          href={withQuery({ status: filter.value })}
                          aria-current={
                            status === filter.value ? "page" : undefined
                          }
                          data-empty={
                            count === 0 && status !== filter.value
                              ? "true"
                              : undefined
                          }
                        >
                          <span>{filter.label}</span>
                          <span className={styles.pillCount}>{count}</span>
                        </Link>
                      );
                    })}
                  </nav>
                )}
              </div>
            )}
            {!visibleCards.rows.length && (
              <p className={styles.emptyPanel}>
                {tr("No matches match these filters.")}
              </p>
            )}
            {groups.map((group) => {
              const cards = visibleCards.rows.filter((card) =>
                group.states.includes(card.status),
              );
              return cards.length ? (
                <section className={styles.group} key={group.title}>
                  <div className={styles.groupHeading}>
                    <h2>{group.title}</h2>
                    <span className={styles.groupCount}>{cards.length}</span>
                  </div>
                  <div className={styles.cards}>
                    {cards.map((card) => (
                      <PickemMatchCard
                        key={card.windowId}
                        card={card}
                        slug={slug}
                        matchHref={matchHref(card.fixtureId)}
                        signedIn={Boolean(user)}
                        userId={user?.osuId ?? null}
                        serverNow={data.serverNow}
                      />
                    ))}
                  </div>
                </section>
              ) : null;
            })}
          </section>
          <aside className={styles.sidebar}>
            {user && (
              <>
                <section className={styles.aside}>
                  <div className={styles.asideHead}>
                    <h2>{tr("My progress")}</h2>
                    <span className={styles.progressRatio}>
                      {pickedOpen} / {openCards.length}
                    </span>
                  </div>
                  <p className={styles.progressCaption}>
                    {tr("{picked} of {total} open matches picked", {
                      picked: pickedOpen,
                      total: openCards.length,
                    })}
                  </p>
                  <progress
                    value={pickedOpen}
                    max={Math.max(1, openCards.length)}
                    aria-label={tr("My progress")}
                  />
                  <div className={styles.metrics}>
                    <div className={styles.metricTile}>
                      <strong>{data.myScore.points}</strong>
                      <span>{tr("Round points")}</span>
                    </div>
                    <div className={styles.metricTile}>
                      <strong>{data.seasonScore.points}</strong>
                      <span>{tr("Season points")}</span>
                    </div>
                  </div>
                  {openCards[0] && (
                    <p className={styles.deadlineNote}>
                      <span>{tr("Next deadline")}</span>
                      <time dateTime={openCards[0].closesAt}>
                        {formatDate(
                          openCards[0].closesAt,
                          openCards[0].timeZone,
                          tr.locale,
                        )}
                      </time>
                    </p>
                  )}
                </section>
                <section className={styles.aside}>
                  <div className={styles.asideHead}>
                    <div className={styles.asideTitleGroup}>
                      <div className={styles.asideTitleRow}>
                        <h2>{tr("Round leaderboard")}</h2>
                        {round && (
                          <span className={styles.asideRoundChip}>
                            {round.name}
                          </span>
                        )}
                      </div>
                      {data.leaderboard.length > 0 && (
                        <span className={styles.asideSub}>
                          {tr(
                            "{count, plural, one {# player scored} other {# players scored}}",
                            { count: data.leaderboard.length },
                          )}
                          {" · "}
                          {tr(
                            "{count, plural, one {# match settled} other {# matches settled}}",
                            { count: roundSettledCount },
                          )}
                        </span>
                      )}
                    </div>
                    <Link
                      className={styles.asideLink}
                      href={withQuery(
                        {
                          scope: "round",
                          status: undefined,
                          group: undefined,
                        },
                        `${base}/leaderboard`,
                      )}
                    >
                      {tr("View leaderboard")}
                    </Link>
                  </div>
                  <PickemLeaderboardTable
                    rows={data.leaderboard.slice(0, 5)}
                    tr={tr}
                    preview
                    pinnedMine={myRoundRow}
                  />
                </section>
              </>
            )}
            <Rules tr={tr} />
          </aside>
        </div>
      )}
      {view === "mine" && user && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2>{tr("My predictions")}</h2>
          </div>
          <div className={styles.metrics}>
            <div className={styles.metricTile}>
              <strong>{data.myScore.points}</strong>
              <span>{tr("Round points")}</span>
            </div>
            <div className={styles.metricTile}>
              <strong>{data.seasonScore.points}</strong>
              <span>{tr("Season points")}</span>
            </div>
          </div>
          {history.rows.length ? (
            <div className={styles.tableWrap}>
              <table className={`${styles.table} ${styles.historyTable}`}>
                <thead>
                  <tr>
                    <th scope="col">{tr("Match")}</th>
                    <th scope="col">{tr("Your prediction")}</th>
                    <th scope="col">{tr("Official result")}</th>
                    <th scope="col" className={styles.numericCell}>
                      {tr("Points")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {history.rows.map((card) => {
                    const key = card.mine!.outcomeKey;
                    const score = card.mine!.score;
                    return (
                      <tr
                        key={card.windowId}
                        data-group-tone={card.group?.tone}
                      >
                        <th scope="row">
                          <div className={styles.historyMatch}>
                            {card.group && (
                              <span
                                className="group-swatch"
                                aria-hidden="true"
                              />
                            )}
                            <Link href={matchHref(card.fixtureId)}>
                              {card.label}
                            </Link>
                            <span
                              className={styles.status}
                              data-status={card.status}
                            >
                              {pickemStatusText(tr, card.status)}
                            </span>
                          </div>
                        </th>
                        <td>
                          {key === "draw"
                            ? tr("Draw")
                            : card[key].name || tr("To be announced")}
                          {score && (
                            <span className={styles.scoreChip}>
                              {score.homeWins} : {score.awayWins}
                            </span>
                          )}
                        </td>
                        <td>
                          <PickemOfficialScore card={card} tr={tr} />
                        </td>
                        <td className={styles.numericCell}>
                          <span
                            className={styles.pointsPill}
                            data-positive={
                              card.points && card.points.points > 0
                                ? "true"
                                : undefined
                            }
                          >
                            {card.points?.points ?? "—"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.emptyNote}>
              {tr("You have not made a prediction yet.")}
            </p>
          )}
        </section>
      )}
      {view === "leaderboard" && user && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div className={styles.leaderboardHeaderBlock}>
              <div className={styles.leaderboardHeading}>
                <h2>
                  {scope === "round"
                    ? tr("Round leaderboard")
                    : tr("Season leaderboard")}
                </h2>
                {scope === "round" && round && (
                  <span className={styles.roundBadge}>{round.name}</span>
                )}
              </div>
              <div className={styles.leaderboardMeta}>
                <span>
                  {tr(
                    "{count, plural, one {# player scored} other {# players scored}}",
                    { count: board.length },
                  )}
                </span>
                <span className={styles.metaDot} aria-hidden="true" />
                <span>
                  {tr(
                    "{count, plural, one {# match settled} other {# matches settled}}",
                    { count: boardSettledCount },
                  )}
                </span>
                <span className={styles.ruleHint}>
                  {tr("Result +1 · Exact +1")}
                </span>
              </div>
            </div>
            <div className={styles.panelControls}>
              <nav className={styles.filters} aria-label={tr("Leaderboard")}>
                <Link
                  href={withQuery({ scope: "season" })}
                  aria-current={scope === "season" ? "page" : undefined}
                >
                  {tr("Season")}
                </Link>
                {round && (
                  <Link
                    href={withQuery({ scope: "round" })}
                    aria-current={scope === "round" ? "page" : undefined}
                  >
                    {tr("This round")}
                  </Link>
                )}
              </nav>
            </div>
          </div>
          {myBoardRow ? (
            <div className={styles.standingStrip}>
              <div className={styles.standingLeft}>
                <div className={styles.standingRankBox}>
                  <strong>#{myBoardRow.position}</strong>
                  <span>{myBoardRow.tied ? tr("Tied") : tr("Rank")}</span>
                </div>
                <LeaderboardAvatar
                  osuId={myBoardRow.osuId ?? user.osuId}
                  username={myBoardRow.username}
                  rank={
                    myBoardRow.position <= 3 ? myBoardRow.position : undefined
                  }
                  mine
                  size="lg"
                />
                <div className={styles.standingIdentity}>
                  <span className={styles.standingLabel}>
                    {scope === "round"
                      ? tr("Your round standing")
                      : tr("Your season standing")}
                  </span>
                  <strong className={styles.standingName}>
                    {myBoardRow.username}
                  </strong>
                </div>
              </div>
              <div className={styles.standingStats}>
                <div className={styles.standingStat}>
                  <span>{tr("Points")}</span>
                  <strong className={styles.standingPoints}>
                    {myBoardRow.points}
                  </strong>
                </div>
                <div className={styles.standingStat}>
                  <span>{tr("Correct predictions")}</span>
                  <strong>
                    {myBoardRow.correct}/{myBoardRow.settled} (
                    {myBoardRow.settled > 0
                      ? Math.round(
                          (myBoardRow.correct / myBoardRow.settled) * 100,
                        )
                      : 0}
                    %)
                  </strong>
                </div>
                <div className={styles.standingStat}>
                  <span>{tr("Exact scores")}</span>
                  <strong>{myBoardRow.exact}</strong>
                </div>
                <Link
                  className={styles.findRank}
                  href={`${withQuery({ cursor: Math.floor(myPlace / pageSize) * pageSize })}#my-rank`}
                >
                  {tr("Find my rank")}
                </Link>
              </div>
            </div>
          ) : (
            <div className={styles.standingStrip} data-unranked="true">
              <div className={styles.standingLeft}>
                <div className={styles.standingRankBox}>
                  <strong>—</strong>
                  <span>{tr("Unranked")}</span>
                </div>
                {user.username && (
                  <LeaderboardAvatar
                    osuId={user.osuId}
                    username={user.username}
                    size="lg"
                  />
                )}
                <div className={styles.standingIdentity}>
                  <span className={styles.standingLabel}>
                    {scope === "round"
                      ? tr("Your round standing")
                      : tr("Your season standing")}
                  </span>
                  <span className={styles.standingSub}>
                    {tr("Your predictions appear here once matches are settled.")}
                  </span>
                </div>
              </div>
              <Link className={styles.findRank} href={base}>
                {tr("Round matches")}
              </Link>
            </div>
          )}
          <PickemLeaderboardTable rows={boardPage.rows} tr={tr} />
        </section>
      )}
      {(relevantPage.cursor > 0 || relevantPage.nextCursor !== null) && (
        <nav className={styles.pagination} aria-label={tr("Pagination")}>
          {relevantPage.cursor > 0 && (
            <Link
              href={withQuery({
                cursor: Math.max(0, relevantPage.cursor - pageSize),
              })}
            >
              {tr("Previous")}
            </Link>
          )}
          {relevantPage.nextCursor !== null && (
            <Link href={withQuery({ cursor: relevantPage.nextCursor })}>
              {tr("Next")}
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
function Rules({ tr }: { tr: Awaited<ReturnType<typeof getAppTranslations>> }) {
  return (
    <section className={styles.aside}>
      <div className={styles.asideHead}>
        <h2>{tr("How to play")}</h2>
      </div>
      <ul className={styles.rulesList}>
        <li>{tr("You can change your prediction until the deadline.")}</li>
        <li>
          {tr(
            "Pick each match before its deadline. A correct result earns 1 point.",
          )}
        </li>
        <li>{tr("An exact score earns 1 extra point.")}</li>
        <li>
          {tr(
            "After the match ends, anyone can see your osu! name, pick and optional score.",
          )}
        </li>
        <li>
          {tr(
            "The leaderboard shows the osu! name and points of every player with a scored prediction.",
          )}
        </li>
      </ul>
    </section>
  );
}
