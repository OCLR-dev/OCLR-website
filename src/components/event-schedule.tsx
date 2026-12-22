"use client";
import controls from "./compact-controls.module.css";
import "../app/tournaments/[edition]/event-pages.css";
import { selectFragment, useUrlFragment } from "./url-fragment";
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { BracketDisplay, BracketDisplayMatch } from "@/lib/bracket-model";
import { progressionColumns } from "@/lib/bracket-routing";
import type { PlayoffVersion } from "@/lib/playoff-format";
import { playoffPlacements } from "@/lib/playoff-placements";
import type { EventMatch } from "@/lib/event-preview";
import { compactDateTime } from "@/lib/edition-time";
import { buildGroupLookup, type GroupMembership } from "@/lib/group-tone";
import { slotModInfo } from "@/lib/mod-colors";
import type { PublicGroup } from "@/lib/public-competition";
import {
  orderScheduleMatches,
  type MatchTimeOrder,
} from "@/lib/schedule-summary";
import { BracketColumns } from "./bracket-columns";
import { GroupStandings } from "./public-matches";
import { PageHeading } from "./ui";
import {
  ArchivePoolStage,
  useArchivePoolStageFrames,
} from "./archive-pool-stage";
import competitionStyles from "./archive-competition.module.css";
import stageCards from "./player-participated-tournaments.module.css";
const EMPTY_ARTWORK: Record<string, string[]> = {};

function parseBanSlots(value?: string) {
  return (value ?? "")
    .split(/\s*[·,、/|]\s*/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function BanSlotChips({ value }: { value: string }) {
  const slots = parseBanSlots(value);
  return (
    <span className="schedule-ban-chips">
      {slots.map((slot, index) => {
        const mod = slotModInfo(slot.split(/\s+/)[0]);
        return (
          <span
            key={`${slot}-${index}`}
            className="schedule-ban-chip"
            style={{ backgroundColor: mod.bg, color: mod.color }}
          >
            {slot}
          </span>
        );
      })}
    </span>
  );
}

export function EventSchedule({
  matches,
  groups = [],
  summaryGroups,
  edition,
  playoffs,
  phases,
  defaultPhase,
  heading = true,
  timeZone,
  reviewMode = false,
  initialStatus = "all",
  competition,
  liveBracket = false,
  showMatchTools = liveBracket,
  stageArtwork = EMPTY_ARTWORK,
}: {
  matches: EventMatch[];
  groups?: PublicGroup[];
  summaryGroups?: GroupMembership[];
  edition: string;
  playoffs?: PlayoffVersion;
  phases?: { id: string; label: string }[];
  defaultPhase?: string;
  heading?: boolean;
  timeZone?: string;
  reviewMode?: boolean;
  initialStatus?: "all" | "recorded" | "unconfirmed";
  competition?: ReactNode;
  liveBracket?: boolean;
  showMatchTools?: boolean;
  stageArtwork?: Record<string, string[]>;
}) {
  const tr = useAppTranslations();
  const stages = new Set(matches.map((match) => match.stage));
  const hasExhibition =
    stages.has("exhibition") || Boolean(stageArtwork.exhibition?.length);
  const artwork = useMemo(
    () =>
      Object.entries(stageArtwork).map(([id, sources]) => ({
        id,
        artwork: sources,
      })),
    [stageArtwork],
  );
  const frames = useArchivePoolStageFrames(artwork);
  const phaseOptions = phases ?? [
    {
      id: "group",
      label: liveBracket ? tr("GROUP STAGE") : tr("Group stage / Swiss"),
    },
    {
      id: "knockout",
      label: liveBracket ? tr("Knockout") : tr("Double elimination"),
    },
    ...(hasExhibition ? [{ id: "exhibition", label: tr("Exhibition") }] : []),
  ];
  function openingPhase() {
    if (phases) return phases[0]?.id ?? "";
    if (stages.has("exhibition") && stages.size === 1) return "exhibition";
    if (groups.length) return "group";
    return phaseOptions.find(({ id }) => stages.has(id))?.id ?? "group";
  }
  const fragment = useUrlFragment();
  const linkedMatch = matches.find(
    (match) =>
      fragment === `#match-${match.id}` || fragment === `#row-${match.id}`,
  );
  const phase =
    linkedMatch?.stage ??
    phaseOptions.find(
      (option) => fragment === `#${encodeURIComponent(option.id)}`,
    )?.id ??
    defaultPhase ??
    openingPhase();
  useEffect(() => {
    if (
      linkedMatch &&
      (fragment.startsWith("#match-") || fragment.startsWith("#row-"))
    )
      document
        .getElementById(fragment.slice(1))
        ?.scrollIntoView({
          block: fragment.startsWith("#row-") ? "center" : "nearest",
        });
  }, [fragment, linkedMatch]);
  const [status, setStatus] = useState<typeof initialStatus | "cancelled">(
    initialStatus,
  );
  const listed = showMatchTools
    ? matches
    : matches.filter(
        (m) => status === "all" || m.recorded === (status === "recorded"),
      );
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selectedGroup, setSelectedGroup] = useState("");
  const [summaryGroup, setSummaryGroup] = useState("");
  const [timeOrder, setTimeOrder] = useState<MatchTimeOrder>("default");
  const [tableExpanded, setTableExpanded] = useState(false);
  const tableRegionId = useId();
  const selected = listed.filter((m) => m.stage === phase);
  const showGroupDistinction = groups.length >= 2;
  const formatGroup = (name: string) => tr("Group {name}", { name });
  const groupLookup = buildGroupLookup(groups, formatGroup);
  const summaryLookup = summaryGroups
    ? buildGroupLookup(summaryGroups, formatGroup)
    : groupLookup;
  const activeSummaryGroup = summaryLookup.groups.some(
    ({ key }) => key === summaryGroup,
  )
    ? summaryGroup
    : "";
  function matchGroup(match: EventMatch) {
    if (!showGroupDistinction || match.stage !== "group") return null;
    return groupLookup.forTeams(
      match.sides?.[0]?.team?.id,
      match.sides?.[1]?.team?.id,
    );
  }
  const activeGroup =
    showGroupDistinction && groups.some((group) => group.key === selectedGroup)
      ? selectedGroup
      : "";
  const groupMatchCounts = new Map<string, number>();
  let groupedMatchCount = 0;
  if (phase === "group" && showGroupDistinction) {
    for (const match of selected) {
      const group = matchGroup(match);
      if (group) {
        groupedMatchCount += 1;
        groupMatchCounts.set(
          group.key,
          (groupMatchCounts.get(group.key) ?? 0) + 1,
        );
      }
    }
  }
  const displayed =
    phase === "group" && activeGroup
      ? selected.filter((match) => matchGroup(match)?.key === activeGroup)
      : selected;
  const groupTones = showGroupDistinction
    ? Object.fromEntries(groupLookup.groups.map((g) => [g.key, g.tone]))
    : undefined;
  const visibleStandingsGroups = activeGroup
    ? groups.filter((group) => group.key === activeGroup)
    : groups;
  const summaryColumnCount = 5;
  const labels = {
    mappool: tr("Mappool"),
    matchTime: tr("Match time"),
    matchResult: tr("Match result"),
    redTeam: tr("Red team"),
    score: tr("Score"),
    blueTeam: tr("Blue team"),
    banPick: tr("Ban / Pick"),
    firstPick: tr("First pick"),
    firstBan: tr("First ban"),
    redBans: tr("Red bans"),
    blueBans: tr("Blue bans"),
    staff: tr("Staff"),
    referee: tr("Referee"),
    streamer: tr("Streamer"),
    commentators: tr("Commentators"),
    mpLink: tr("MPLink"),
    recording: tr("Recording"),
  };
  function matchName(match: EventMatch) {
    return match.label || `${match.red} ${tr("vs")} ${match.blue}`;
  }
  const matchesById = new Map(matches.map((match) => [match.id, match]));
  function sideLabel(match: EventMatch, index: 0 | 1) {
    const side = match.sides?.[index];
    const source = side?.sourceId && matchesById.get(side.sourceId);
    if (!side?.team && side?.outcome && source) {
      const value0 = matchName(source);
      return side.outcome === "winner"
        ? tr("Winner of match {value0}", { value0 })
        : tr("Loser of match {value0}", { value0 });
    }
    return index === 0 ? match.red : match.blue;
  }
  const term = search.trim().toLocaleLowerCase();
  const filteredMatches = listed.filter((match) => {
    if (filter && match.round !== filter) return false;
    if (
      activeSummaryGroup &&
      !match.sides?.some((side) =>
        summaryLookup.hasTeam(activeSummaryGroup, side.team?.id),
      )
    )
      return false;
    if (!showMatchTools) return true;
    if (status === "recorded" && !match.recorded) return false;
    if (
      status === "unconfirmed" &&
      (match.recorded || match.status === "cancelled")
    )
      return false;
    if (status === "cancelled" && match.status !== "cancelled") return false;
    return (
      !term ||
      [
        match.label,
        match.round,
        sideLabel(match, 0),
        sideLabel(match, 1),
        match.mpId,
        match.mp,
        ...(match.mps ?? []),
      ].some((value) =>
        String(value ?? "")
          .toLocaleLowerCase()
          .includes(term),
      )
    );
  });
  const tableMatches = orderScheduleMatches(filteredMatches, timeOrder);
  const canExpandTable = tableMatches.length > 8;

  function matchRounds() {
    type Round = BracketDisplay["groups"][number]["rounds"][number];
    const roundsById = new Map<string, Round>();
    const matchIds = new Set(displayed.map((match) => match.id));
    for (const match of displayed) {
      const id = match.roundId ?? match.round;
      const round = roundsById.get(id) ?? {
        id,
        label: match.round,
        matches: [],
      };
      const slot = (
        index: 0 | 1,
        label: string,
      ): BracketDisplayMatch["slots"][number] => {
        const side = match.sides?.[index];
        const team = side?.team;
        const previewSource = index === 0 ? match.sourceRed : match.sourceBlue;
        const previewSourceId =
          previewSource && matchIds.has(previewSource) ? previewSource : null;
        return {
          teamId: team?.exhibition ? null : (team?.id ?? null),
          avatarKey: team?.avatarKey,
          label,
          sourceMatchId: side?.sourceId ?? previewSourceId,
          groupSeed: previewSourceId === null ? previewSource : undefined,
          kind: side?.outcome ?? (team ? "team" : "tba"),
        };
      };
      const group = matchGroup(match);
      const hasBothTeams = Boolean(
        match.sides?.[0]?.team && match.sides?.[1]?.team,
      );
      round.matches.push({
        id: match.id,
        label: matchName(match),
        status: match.score ? "completed" : "pending",
        statusLabel:
          match.status === "cancelled"
            ? tr("Cancelled")
            : match.status === "ended"
              ? tr("Ended")
              : !match.score && match.status === "in_progress"
                ? tr("In progress")
                : !match.score
                  ? hasBothTeams
                    ? tr("Pending")
                    : tr("Scheduled")
                  : undefined,
        statusTone:
          match.status === "cancelled"
            ? "cancelled"
            : match.status === "ended"
              ? "ended"
              : !match.score && match.status === "in_progress"
                ? "live"
                : match.score
                  ? "completed"
                  : hasBothTeams
                    ? "pending"
                    : "scheduled",
        slots: [slot(0, sideLabel(match, 0)), slot(1, sideLabel(match, 1))],
        scores: match.score ?? [null, null],
        winnerSlot: match.winner ?? null,
        note: match.record ?? null,
        detailsUrl:
          match.href ?? (!match.sides ? `#row-${match.id}` : undefined),
        scheduledTime:
          match.time !== "—" && match.status !== "cancelled"
            ? match.scheduledAt && match.timeZone
              ? compactDateTime(match.scheduledAt, match.timeZone)
              : match.time
            : undefined,
        scheduledAt:
          match.time !== "—" && match.status !== "cancelled"
            ? match.scheduledAt
            : undefined,
        scheduledTitle:
          match.time !== "—" && match.status !== "cancelled"
            ? match.time
            : undefined,
        groupKey: group?.key,
        groupLabel: group?.name,
        groupTone: group?.tone,
      });
      roundsById.set(id, round);
    }
    return (
      <BracketColumns
        key={`${phase}:${activeGroup}`}
        bracket={{
          editionSlug: edition,
          groups: [
            {
              id: phase,
              label:
                phaseOptions.find((option) => option.id === phase)?.label ??
                phase,
              layout: phase === "knockout" ? undefined : "grid",
              showAdvancement:
                phase === "knockout" &&
                displayed.some((match) =>
                  match.sides?.some((side) => side.outcome),
                ),
              rounds:
                phase === "knockout"
                  ? progressionColumns([...roundsById.values()])
                  : [...roundsById.values()],
            },
          ],
        }}
        hideGroupTabs
        placements={
          phase === "knockout" ? playoffPlacements(edition, playoffs) : undefined
        }
      />
    );
  }

  return (
    <div
      className={`event-schedule${liveBracket ? ` ${competitionStyles.competition}` : ""}`}
    >
      {heading && <PageHeading title={tr("Schedule")}>{timeZone}</PageHeading>}
      {reviewMode && (
        <label>
          {tr("Match status")}
          <select
            aria-label={tr("Match status")}
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
          >
            <option value="all">{tr("All matches")}</option>
            <option value="recorded">{tr("Recorded results")}</option>
            <option value="unconfirmed">{tr("Unconfirmed records")}</option>
          </select>
        </label>
      )}
      {competition ?? (
        <>
          <div
            className={
              liveBracket
                ? `${stageCards.row} ${competitionStyles.stages}`
                : "event-tabs"
            }
            role="group"
            aria-label={tr("Stage")}
            data-filtered={liveBracket || undefined}
          >
            {phaseOptions.map((option) =>
              liveBracket ? (
                <ArchivePoolStage
                  key={option.id}
                  name={option.label}
                  frame={frames.get(option.id)}
                  current={phase === option.id}
                  onSelect={() =>
                    selectFragment(`#${encodeURIComponent(option.id)}`)
                  }
                />
              ) : (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={phase === option.id}
                  onClick={() =>
                    selectFragment(`#${encodeURIComponent(option.id)}`)
                  }
                >
                  {option.label}
                </button>
              ),
            )}
          </div>
          {phase === "group" &&
            showGroupDistinction &&
            groupedMatchCount > 0 && (
              <div
                className="schedule-group-filter"
                role="group"
                aria-label={tr("Groups")}
              >
                <button
                  type="button"
                  aria-pressed={activeGroup === ""}
                  onClick={() => setSelectedGroup("")}
                >
                  <span>{tr("All groups")}</span>
                  <span className="schedule-group-count">
                    {selected.length}
                  </span>
                </button>
                {groupLookup.groups.map((group) => (
                  <button
                    key={group.key}
                    type="button"
                    data-group-tone={group.tone}
                    aria-pressed={activeGroup === group.key}
                    onClick={() =>
                      setSelectedGroup(
                        activeGroup === group.key ? "" : group.key,
                      )
                    }
                  >
                    <span className="group-swatch" aria-hidden="true" />
                    <span>{group.label}</span>
                    <span className="schedule-group-count">
                      {groupMatchCounts.get(group.key) ?? 0}
                    </span>
                  </button>
                ))}
              </div>
            )}
          {displayed.length ? (
            matchRounds()
          ) : (
            <p className="event-schedule-empty muted">
              {tr("No matches in this view.")}
            </p>
          )}
          {phase === "group" && (
            <GroupStandings
              groups={visibleStandingsGroups}
              slug={edition}
              groupTones={groupTones}
            />
          )}
        </>
      )}
      <section className="event-match-summary" id="match-information">
        <div className={`event-section-heading ${controls.fields}`}>
          <div className="event-match-summary-bar">
            <h2>{tr("Match information")}</h2>
            <span className="event-match-count">
              {tr("{count, plural, one {# match shown} other {# matches shown}}", {
                count: tableMatches.length,
              })}
            </span>
            {canExpandTable && (
              <button
                type="button"
                className="secondary event-table-expand"
                aria-controls={tableRegionId}
                aria-expanded={tableExpanded}
                onClick={() => setTableExpanded((open) => !open)}
              >
                {tableExpanded ? tr("Show less") : tr("Show more")}
              </button>
            )}
          </div>
          {showMatchTools && (
            <>
              <label>
                {tr("Search matches")}
                <input
                  type="search"
                  value={search}
                  placeholder={tr("Team, match or MP ID")}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <label>
                {tr("Match publication status")}
                <select
                  value={status}
                  onChange={(event) =>
                    setStatus(event.target.value as typeof status)
                  }
                >
                  <option value="all">{tr("All matches")}</option>
                  <option value="recorded">{tr("Published results")}</option>
                  <option value="unconfirmed">{tr("Awaiting result")}</option>
                  <option value="cancelled">{tr("Cancelled")}</option>
                </select>
              </label>
            </>
          )}
          <label>
            {tr("Rounds")}
            <select
              aria-label={tr("Rounds")}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="">{tr("All rounds")}</option>
              {[...new Set(matches.map((m) => m.round))].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          {summaryLookup.groups.length > 0 && (
            <label>
              {tr("Team group")}
              <select
                value={activeSummaryGroup}
                onChange={(event) => setSummaryGroup(event.target.value)}
              >
                <option value="">{tr("All groups")}</option>
                {summaryLookup.groups.map(({ key, label }) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {tr("Sort by")}
            <select
              value={timeOrder}
              onChange={(event) =>
                setTimeOrder(event.target.value as MatchTimeOrder)
              }
            >
              <option value="default">{tr("Default order")}</option>
              <option value="earliest">
                {tr("Match time, earliest first")}
              </option>
              <option value="latest">{tr("Match time, latest first")}</option>
            </select>
          </label>
        </div>
        <div
          className="event-table-scroll"
          id={tableRegionId}
          data-expanded={canExpandTable ? tableExpanded : undefined}
          tabIndex={0}
          role="region"
          aria-label={tr("Match information")}
        >
          <table className="event-table event-matches">
            <colgroup>
              <col className="schedule-col-meta" />
              <col className="schedule-col-matchup" />
              <col className="schedule-col-bp" />
              <col className="schedule-col-staff" />
              <col className="schedule-col-links" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">
                  {labels.mappool} · {labels.matchTime}
                </th>
                <th scope="col">
                  {labels.matchResult}
                  <span className="sr-only">
                    {" "}
                    ({labels.redTeam} / {labels.score} / {labels.blueTeam})
                  </span>
                </th>
                <th scope="col">{labels.banPick}</th>
                <th scope="col">{labels.staff}</th>
                <th scope="col">
                  {labels.mpLink} / {labels.recording}
                </th>
              </tr>
            </thead>
            <tbody>
              {!tableMatches.length ? (
                <tr className="event-matches-empty">
                  <td colSpan={summaryColumnCount}>
                    {tr("No matches in this view.")}
                  </td>
                </tr>
              ) : (
                tableMatches.map((m) => {
                  const group = matchGroup(m);
                  const mpUrls = m.mps ?? (m.mp ? [m.mp] : []);
                  const hasBp = Boolean(
                    m.firstPick || m.firstBan || m.redBan || m.blueBan,
                  );
                  const hasBans = Boolean(m.redBan || m.blueBan);
                  const hasOrder = Boolean(m.firstPick || m.firstBan);
                  const hasStaff = Boolean(
                    m.referee || m.streamer || m.commentators,
                  );
                  const hasLinks = mpUrls.length > 0 || Boolean(m.vod);
                  const scorePair = m.forfeit
                    ? null
                    : (m.reviewScore ?? m.score);
                  const scoreText = m.forfeit
                    ? m.winner === 0
                      ? `${tr("Winner")} : ${tr("Forfeit")}`
                      : `${tr("Forfeit")} : ${tr("Winner")}`
                    : scorePair
                      ? scorePair.join(" : ")
                      : "—";
                  const hasScore = Boolean(m.forfeit || scorePair);
                  return (
                    <tr
                      key={m.id}
                      id={`row-${m.id}`}
                      data-status={m.status}
                      data-forfeit={m.forfeit || undefined}
                      data-recorded={m.recorded}
                      data-group-tone={group?.tone}
                    >
                      <td className="schedule-cell-meta">
                        <div className="schedule-cell-round">
                          <strong>
                            {m.poolHref ? (
                              <a href={m.poolHref}>{m.pool}</a>
                            ) : (
                              m.pool
                            )}
                          </strong>
                          {m.round !== m.pool && (
                            <span className="schedule-round-label">
                              {m.round}
                            </span>
                          )}
                          {group && (
                            <span className="schedule-table-group">
                              <span
                                className="group-swatch"
                                aria-hidden="true"
                              />
                              {group.name}
                            </span>
                          )}
                        </div>
                        <div className="schedule-cell-time">
                          <time dateTime={m.scheduledAt}>{m.time}</time>
                          {m.status === "cancelled" && (
                            <small
                              className="schedule-status-badge"
                              data-tone="cancelled"
                            >
                              {tr("Cancelled")}
                            </small>
                          )}
                          {m.status === "in_progress" && (
                            <small
                              className="schedule-status-badge"
                              data-tone="live"
                            >
                              {tr("In progress")}
                            </small>
                          )}
                          {m.status === "ended" && (
                            <small
                              className="schedule-status-badge"
                              data-tone="ended"
                            >
                              {tr("Ended")}
                            </small>
                          )}
                        </div>
                        {m.roomOpenedAt && (
                          <small className="schedule-room-opened">
                            {tr("MP room opened")} · {m.roomOpenedAt}
                          </small>
                        )}
                      </td>
                      <td className="schedule-cell-matchup">
                        <div className="schedule-matchup">
                          <span
                            className="schedule-side"
                            data-side="red"
                            data-winner={m.winner === 0 || undefined}
                            data-loser={m.winner === 1 || undefined}
                          >
                            <span className="sr-only">{labels.redTeam}: </span>
                            {m.redHref ? (
                              <a href={m.redHref}>{sideLabel(m, 0)}</a>
                            ) : (
                              sideLabel(m, 0)
                            )}
                          </span>
                          <div className="schedule-matchup-center">
                            <span
                              className="event-score schedule-score"
                              data-scored={hasScore ? "true" : "false"}
                              data-live={
                                m.status === "in_progress" || undefined
                              }
                            >
                              <span className="sr-only">{labels.score}: </span>
                              {scorePair ? (
                                <span className="schedule-score-value">
                                  <span
                                    data-winner={m.winner === 0 || undefined}
                                    data-loser={m.winner === 1 || undefined}
                                  >
                                    {scorePair[0]}
                                  </span>
                                  <span
                                    className="schedule-score-sep"
                                    aria-hidden="true"
                                  >
                                    :
                                  </span>
                                  <span
                                    data-winner={m.winner === 1 || undefined}
                                    data-loser={m.winner === 0 || undefined}
                                  >
                                    {scorePair[1]}
                                  </span>
                                </span>
                              ) : (
                                scoreText
                              )}
                              {m.reviewScore && (
                                <small>{tr("Unconfirmed records")}</small>
                              )}
                            </span>
                            <div className="schedule-match-link">
                              <a href={m.href ?? `#match-${m.id}`}>
                                {matchName(m)}
                              </a>
                            </div>
                          </div>
                          <span
                            className="schedule-side"
                            data-side="blue"
                            data-winner={m.winner === 1 || undefined}
                            data-loser={m.winner === 0 || undefined}
                          >
                            <span className="sr-only">{labels.blueTeam}: </span>
                            {m.blueHref ? (
                              <a href={m.blueHref}>{sideLabel(m, 1)}</a>
                            ) : (
                              sideLabel(m, 1)
                            )}
                          </span>
                        </div>
                      </td>
                      <td className="schedule-cell-bp">
                        {hasBp ? (
                          <div className="schedule-bp-stack">
                            {hasBans && (
                              <dl className="schedule-ban-list">
                                {m.redBan && (
                                  <div
                                    className="schedule-meta-item"
                                    data-side="red"
                                  >
                                    <dt>{labels.redBans}</dt>
                                    <dd>
                                      <BanSlotChips value={m.redBan} />
                                    </dd>
                                  </div>
                                )}
                                {m.blueBan && (
                                  <div
                                    className="schedule-meta-item"
                                    data-side="blue"
                                  >
                                    <dt>{labels.blueBans}</dt>
                                    <dd>
                                      <BanSlotChips value={m.blueBan} />
                                    </dd>
                                  </div>
                                )}
                              </dl>
                            )}
                            {hasOrder && (
                              <dl className="schedule-order-list">
                                {m.firstPick && (
                                  <div
                                    className="schedule-meta-item"
                                    title={`${labels.firstPick}: ${m.firstPick}`}
                                  >
                                    <dt>{labels.firstPick}</dt>
                                    <dd>{m.firstPick}</dd>
                                  </div>
                                )}
                                {m.firstBan && (
                                  <div
                                    className="schedule-meta-item"
                                    title={`${labels.firstBan}: ${m.firstBan}`}
                                  >
                                    <dt>{labels.firstBan}</dt>
                                    <dd>{m.firstBan}</dd>
                                  </div>
                                )}
                              </dl>
                            )}
                          </div>
                        ) : (
                          <span className="schedule-empty-cell">—</span>
                        )}
                      </td>
                      <td className="schedule-cell-staff">
                        {hasStaff ? (
                          <dl className="schedule-staff-list">
                            {m.referee && (
                              <div
                                className="schedule-meta-item"
                                title={m.referee}
                              >
                                <dt>{labels.referee}</dt>
                                <dd>{m.referee}</dd>
                              </div>
                            )}
                            {m.streamer && (
                              <div
                                className="schedule-meta-item"
                                title={m.streamer}
                              >
                                <dt>{labels.streamer}</dt>
                                <dd>
                                  {m.streamerUrl ? (
                                    <a
                                      href={m.streamerUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      {m.streamer}
                                    </a>
                                  ) : (
                                    m.streamer
                                  )}
                                </dd>
                              </div>
                            )}
                            {m.commentators && (
                              <div
                                className="schedule-meta-item"
                                title={m.commentators}
                              >
                                <dt>{labels.commentators}</dt>
                                <dd>{m.commentators}</dd>
                              </div>
                            )}
                          </dl>
                        ) : (
                          <span className="schedule-empty-cell">—</span>
                        )}
                      </td>
                      <td className="schedule-cell-links">
                        {hasLinks ? (
                          <div className="schedule-links">
                            {mpUrls.map((url, index) => (
                              <a
                                key={url}
                                className="schedule-link-pill"
                                data-kind="mp"
                                href={url}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <svg
                                  className="schedule-link-icon"
                                  width="12"
                                  height="12"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                >
                                  <rect
                                    x="3"
                                    y="4"
                                    width="18"
                                    height="16"
                                    rx="2"
                                  />
                                  <path d="M8 10h8" />
                                  <path d="M8 14h5" />
                                </svg>
                                <span>
                                  {m.mps
                                    ? `MP ${index + 1}`
                                    : `${url.split("/").at(-1)} ↗`}
                                </span>
                              </a>
                            ))}
                            {m.vod && (
                              <a
                                className="schedule-link-pill"
                                data-kind="vod"
                                href={m.vod}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <svg
                                  className="schedule-link-icon"
                                  width="11"
                                  height="11"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2.2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                >
                                  <polygon points="6 4 20 12 6 20 6 4" />
                                </svg>
                                <span>{labels.recording} ↗</span>
                              </a>
                            )}
                          </div>
                        ) : (
                          <span className="schedule-empty-cell">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
